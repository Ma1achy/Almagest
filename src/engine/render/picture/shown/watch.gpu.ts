import { attemptAsync, failed, succeeded, type Result } from '../../../../core/result';
import type { FlightFrames } from '../../../../core/physics/frames/flight';
import { computePipeline } from '../../gpu/pipelines.gpu';
import { LightPlace, reprojectTransform, type CameraSnap } from '../reproject';
import { shownCode } from '../shader-code';
import { MAX_PIXELS_PER_DISPATCH, WORKGROUP_2D } from '../work-bounds';
import { BLOCK_WORDS, blocksOf, shownNumbers, spacingMs, TURN_WORDS, type ShownRecord, type ShownTurn } from './record.dev';

export interface ShownPicture { readonly screen: GPUBuffer; readonly before: GPUBuffer; readonly light: GPUBuffer; readonly widthPx: number; readonly heightPx: number; readonly passed: number; readonly eye: CameraSnap; readonly frames: FlightFrames }
export interface ShownFault { readonly kind: 'watch'; readonly message: string }

// source: OURS, some four minutes of sixty frames; the samples take 64 MB at most
const MOST_TURNS = 16_384, MOST_SAMPLES = 280, SAMPLE_BYTES = 1 << 26, NONE = 0xffffffff, UNIFORM_BYTES = 112;
const same = (a: CameraSnap, b: CameraSnap) => a.focalPx === b.focalPx && a.place.frame.id === b.place.frame.id && (['right', 'down', 'forward', 'eyeUnits'] as const).every(key => a[key].every((x, i) => x === b[key][i]));
const fault = (cause: unknown): ShownFault => ({ kind: 'watch', message: 'The shown picture could not be watched. ' + String(cause) });

export const shownWgsl = () => shownCode(shownNumbers);

export class ShownWatch {
  private readonly shown: readonly [GPUBuffer, GPUBuffer];
  private readonly turnBuf: GPUBuffer;
  private readonly sampleBuf: GPUBuffer;
  private readonly now: readonly GPUBuffer[];
  private readonly place = new LightPlace();
  private readonly turns: ShownTurn[] = [];
  private readonly most: number;
  private was?: CameraSnap;
  private taken = 0;
  private nextMs = 0;
  private wantsLast = false;
  private lost = 0;
  private constructor(private readonly device: GPUDevice, private readonly pipeline: GPUComputePipeline, private readonly clockMs: () => number, private readonly widthPx: number, private readonly heightPx: number) {
    const { STORAGE, UNIFORM, COPY_SRC, COPY_DST } = GPUBufferUsage, sampleBytes = 4 * BLOCK_WORDS * blocksOf(widthPx, heightPx);
    const make = (what: string, size: number, usage: GPUBufferUsageFlags) => device.createBuffer({ label: 'Shown picture ' + what, size, usage });
    this.most = Math.min(MOST_SAMPLES, Math.floor(SAMPLE_BYTES / sampleBytes));
    this.shown = [make('one', 8 * widthPx * heightPx, STORAGE), make('two', 8 * widthPx * heightPx, STORAGE)];
    this.turnBuf = make('turns', 4 * TURN_WORDS * MOST_TURNS, STORAGE | COPY_SRC);
    this.sampleBuf = make('samples', this.most * sampleBytes, STORAGE | COPY_SRC);
    this.now = this.slices().map(() => make('turn', UNIFORM_BYTES, UNIFORM | COPY_DST));
  }

  static async open(device: GPUDevice, clockMs: () => number, widthPx: number, heightPx: number): Promise<Result<ShownWatch, ShownFault>> {
    const label = 'Shown picture', pipe = await computePipeline(device, label, { label, layout: 'auto', compute: { module: device.createShaderModule({ label, code: shownWgsl() }), entryPoint: 'watchShown' } });
    return pipe.ok ? succeeded(new ShownWatch(device, pipe.value, clockMs, widthPx, heightPx)) : failed(fault(pipe.error.message));
  }

  private slices(): { rowStart: number; rowCount: number }[] {
    const rows = WORKGROUP_2D * Math.max(1, Math.floor(MAX_PIXELS_PER_DISPATCH / this.widthPx / WORKGROUP_2D));
    return Array.from({ length: Math.ceil(this.heightPx / rows) }, (_, i) => ({ rowStart: i * rows, rowCount: Math.min(rows, this.heightPx - i * rows) }));
  }

  get ended() { return this.wantsLast && !!this.turns.at(-1)?.last; }
  last() { this.wantsLast = true; }

  encode(encoder: GPUCommandEncoder, { screen, before, light, widthPx, heightPx, passed, eye, frames }: ShownPicture) {
    if (this.ended) return;
    if (widthPx !== this.widthPx || heightPx !== this.heightPx || this.turns.length >= MOST_TURNS) { this.lost++; return; }
    const { device, was } = this, turn = this.turns.length, atMs = this.clockMs(), cut = !was || this.place.isLeft(eye, frames);
    if (!was) this.place.isLeft(eye, frames);
    this.place.ask(eye);
    this.place.answered();
    this.was = eye;
    const stands = !!was && same(was, eye), last = this.wantsLast, takes = last || atMs >= this.nextMs && this.taken < this.most - 1;
    const sample = takes ? this.taken++ : undefined, way = reprojectTransform(was, eye, frames);
    if (takes) this.nextMs = atMs + spacingMs(atMs, this.most);
    this.turns.push({ atMs, stands, cut, last, ...sample !== undefined && { sample } });
    const pass = encoder.beginComputePass({ label: 'Shown picture' });
    pass.setPipeline(this.pipeline);
    for (const [i, { rowStart, rowCount }] of this.slices().entries()) {
      const words = new ArrayBuffer(UNIFORM_BYTES), floats = new Float32Array(words), whole = new Uint32Array(words);
      floats.set(way.prevRightFromCurr, 0);
      floats.set(way.prevDownFromCurr, 4);
      floats.set(way.prevForwardFromCurr, 8);
      floats.set(way.deltaEyePrevCamM, 12);
      floats.set([widthPx / 2, heightPx / 2, eye.focalPx, was?.focalPx ?? eye.focalPx], 16);
      whole.set([widthPx, heightPx, turn, sample ?? NONE], 20);
      floats[24] = passed;
      whole.set([Number(!cut), Number(stands), rowStart], 25);
      device.queue.writeBuffer(this.now[i]!, 0, words);
      pass.setBindGroup(0, device.createBindGroup({ layout: this.pipeline.getBindGroupLayout(0), entries: [this.now[i]!, screen, before, light, this.shown[turn % 2]!, this.shown[(turn + 1) % 2]!, this.turnBuf, this.sampleBuf].map((buffer, binding) => ({ binding, resource: { buffer } })) }));
      pass.dispatchWorkgroups(Math.ceil(widthPx / WORKGROUP_2D), Math.ceil(rowCount / WORKGROUP_2D));
    }
    pass.end();
  }

  async read(): Promise<Result<ShownRecord, ShownFault>> {
    const { device, widthPx, heightPx, turns, taken, lost } = this, blocks = blocksOf(widthPx, heightPx);
    if (!taken) return failed(fault('No light picture was drawn'));
    const back = async (from: GPUBuffer, size: number) => {
      const to = device.createBuffer({ label: 'Shown picture back', size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      const encoder = device.createCommandEncoder();
      encoder.copyBufferToBuffer(from, 0, to, 0, size);
      device.queue.submit([encoder.finish()]);
      const words = await attemptAsync(async () => { await to.mapAsync(GPUMapMode.READ); return new Uint32Array(to.getMappedRange()).slice(); }, fault);
      to.destroy();
      return words;
    };
    const changes = await back(this.turnBuf, 4 * TURN_WORDS * turns.length);
    if (!changes.ok) return changes;
    const samples = await back(this.sampleBuf, 4 * BLOCK_WORDS * blocks * taken);
    return samples.ok ? succeeded({ widthPx, heightPx, turns, changes: changes.value, samples: samples.value, lost }) : samples;
  }

  destroy() { for (const buffer of [...this.shown, ...this.now, this.turnBuf, this.sampleBuf]) buffer.destroy(); }
}
