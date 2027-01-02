import type { Seconds } from '../../../../core/units';
import { failed, succeeded } from '../../../../core/result';
import type { BandObservation } from '../../../../makers/cosmos/galaxy/spectrum/observation-key';
import { heard } from '../../../../core/workers/spawn';
import type { Answer } from '../../../../universe/address/faces';
import { SR_PER_ARCSEC2 } from '../../../simulate/light/lens/units';
import { compiled, computePipeline } from '../../gpu/pipelines.gpu';
import { drawsByProcessor } from '../../gpu/processor';
import type { GpuCameraChain, GpuCameraStep, GpuRadianceTarget, GpuScreenTarget } from '../../picture/screen.gpu';
import { planRowDispatches, WORKGROUP_2D } from '../../picture/work-bounds';
import { cameraViewKey } from '../flight/state';
import { WHOLE_GALAXY_LOOK } from '../default-look';
import { cameraIn } from '../flight/view-axes';
import { lookFor, type LookId } from '../graph/looks';
import type { Aim, Arrivals } from '../meter/arrivals';
import { Follow } from '../meter/follow';
import { StateWatch } from '../meter/watch.gpu';
import { subjectOf } from '../meter/subject';
import { worldSeen } from '../meter/world-seen';
import { gatherCode, meterCode, pyramidCode, toneCode } from './code';
import { lookedAt, lookNumbers, type LookAsked, meterCells, meterNumbers, METER_STATE_WORDS, METER_WORDS, viewNumbers } from './numbers';
import { Pyramid } from './pyramid.gpu';

const METER_GROUP = 16;
const ROW_BYTES = 256;
const FLUX_BYTES = 16;

interface Pipes { readonly gather: GPUComputePipeline; readonly bins: GPUComputePipeline; readonly adapt: GPUComputePipeline; readonly first: GPUComputePipeline; readonly down: GPUComputePipeline; readonly up: GPUComputePipeline; readonly tone: GPUComputePipeline }
type Rows = readonly { readonly rowStart: number; readonly rowCount: number }[];

interface Sized {
  readonly key: string;
  readonly rows: Rows;
  readonly buffers: { readonly gather: GPUBuffer; readonly view: GPUBuffer; readonly meter: GPUBuffer; readonly look: GPUBuffer; readonly flux: GPUBuffer; readonly bins: GPUBuffer; readonly state: GPUBuffer; readonly screen: GPUBuffer };
  readonly pyramid: Pyramid;
  readonly metered: { readonly bins: GPUBindGroup; readonly adapt: GPUBindGroup };
  readonly tonedOver: (before: GPUBuffer) => readonly GPUBindGroup[];
  toned: readonly GPUBindGroup[];
  before?: GPUBuffer;
  drawn?: true;
  lookHeld?: string;
  gathered?: { readonly from: GPUBuffer; readonly groups: readonly GPUBindGroup[] };
}

export interface Aimed extends Aim { readonly viewerS: Seconds }

export const LOOK_COMPUTE_PIPELINES = 7;

export class LookChain implements GpuCameraChain<Sized, Sized, Sized> {
  private pipes?: Pipes;
  private opening = false;
  private sized?: Sized;
  asked?: LookAsked;
  private readonly follow: Follow;
  private runs = 0;
  private white?: number;
  private watch?: StateWatch;

  constructor(private readonly device: GPUDevice, private readonly wake: () => void, private readonly stir: () => void, private readonly arrivals: Arrivals) {
    this.follow = new Follow(drawsByProcessor(device.adapterInfo) ? Infinity : undefined);
  }

  see(obs: BandObservation | undefined, look: LookId | undefined): void { this.asked = look && lookedAt(obs, look); }
  aim({ camera, frames, galaxy, bodies, viewerS }: Aimed, chosen: boolean): void {
    const { asked } = this, frame = frames.known.find(({ id }) => id === galaxy);
    this.follow.at(viewerS, cameraViewKey(camera));
    if (!asked) return;
    const within = frame && cameraIn(camera, frames, frame);
    asked.subject = within && subjectOf(within, [], 1);
    asked.seen = asked.look === WHOLE_GALAXY_LOOK ? undefined : worldSeen(bodies, chosen ? { ...asked.obs, lookChosen: true } : asked.obs, camera, frames, lookFor(asked.obs));
  }

  takes({ channels }: GpuRadianceTarget): boolean {
    if (!this.asked || !channels.bands.filters) return false;
    if (!this.pipes) heard(this.open(), 'The look could not be opened');
    return !!this.pipes;
  }
  get reading() { return { whiteNmgyArcsec2: this.white, expectedNmgyArcsec2: this.arrivals.expectedWhite, following: this.follow.following }; }
  get waiting() { return this.opening || !!this.asked && this.follow.lags; }
  get turn() { return Number(!!this.pipes) + this.runs; }

  async open(): Promise<void> {
    if (this.opening || this.pipes) return;
    this.opening = true;
    const { device } = this, module = (label: string, code: string) => device.createShaderModule({ label, code });
    const [gather, meter, pyramid, tone] = [module('Gather light', gatherCode()), module('Look meter', meterCode()), module('Look pyramid', pyramidCode()), module('Look tone', toneCode())];
    const pipe = (label: string, of: GPUShaderModule, entryPoint: string) => computePipeline(device, label, { label, layout: 'auto', compute: { module: of, entryPoint } });
    const made = await compiled([pipe('Gather light', gather, 'gatherLight'), pipe('Look meter bins', meter, 'build_lum_histogram'), pipe('Look meter reading', meter, 'adapt_auto_exposure'),
      pipe('Look first', pyramid, 'first'), pipe('Look down', pyramid, 'down'), pipe('Look up', pyramid, 'up'), pipe('Look tone', tone, 'developLook')]);
    this.opening = false;
    if (made.ok) {
      const [gatherPipe, bins, adapt, first, down, up, tonePipe] = made.value;
      this.pipes = { gather: gatherPipe, bins, adapt, first, down, up, tone: tonePipe };
    }
    this.wake();
  }

  optics(scene: GpuRadianceTarget, { encoder }: GpuCameraStep): Answer<Sized> {
    const { width, height, focalPx, channels, buffer } = scene, { asked, pipes, device } = this;
    if (!asked || !pipes) return failed({ kind: 'part-not-in-yet', what: 'The look of the picture' });
    const key = [asked.look, asked.obs.displayGainMult, width, height].join();
    this.watch?.collect();
    const awaited = this.arrivals.awaited(scene, { obs: asked.obs, subject: asked.subject, world: asked.seen });
    const share = this.follow.share([scene.viewKey, awaited.white, awaited.ground, ...asked.seen ? [asked.seen.meter, asked.seen.share, asked.seen.ground] : []].join());
    if (this.sized?.key !== key) this.change(this.size(key, asked, pipes, width, height));
    const before = this.follow.pictureBefore;
    if (this.sized!.before && !before) this.endEase(this.sized!);
    const { rows, buffers, ...sized } = this.sized!, pixelSr = 1 / focalPx ** 2, gather = new Uint32Array(rows.length * ROW_BYTES / 4), floats = new Float32Array(gather.buffer);
    rows.forEach(({ rowStart }, i) => {
      const at = i * ROW_BYTES / 4;
      gather.set([width, height, rowStart], at);
      floats[at + 3] = focalPx;
      floats.set(channels.wm2PerNmgy.map(unit => pixelSr / unit), at + 4);
      device.queue.writeBuffer(buffers.view, i * 2 * ROW_BYTES, viewNumbers(width, height, pixelSr / SR_PER_ARCSEC2, rowStart, this.sized!.before ? before : 0));
    });
    device.queue.writeBuffer(buffers.gather, 0, gather);
    device.queue.writeBuffer(buffers.meter, 0, meterNumbers(asked.obs, width, height, { subject: asked.subject, seen: asked.seen, share, awaited }));
    const words = lookNumbers(asked.look, height, asked.seen), held = words.join();
    if (this.sized!.lookHeld !== held) { this.sized!.lookHeld = held; device.queue.writeBuffer(buffers.look, 0, words); }
    if (sized.gathered?.from !== buffer) this.sized!.gathered = { from: buffer, groups: rows.map((_, i) => device.createBindGroup({ layout: pipes.gather.getBindGroupLayout(0), entries: [
      { binding: 0, resource: { buffer: buffers.gather, offset: i * ROW_BYTES, size: 32 } }, { binding: 1, resource: { buffer } }, { binding: 2, resource: { buffer: buffers.flux } }] })) };
    this.byRows(encoder, 'Gather light', pipes.gather, this.sized!.gathered!.groups, rows, width);
    return succeeded(this.sized!);
  }

  sensor(sized: Sized, { encoder }: GpuCameraStep): Answer<Sized> {
    const [, , width, height] = sized.key.split(',').map(Number) as [number, number, number, number], { pipes } = this, pass = encoder.beginComputePass({ label: 'Look meter' });
    pass.setPipeline(pipes!.bins);
    pass.setBindGroup(0, sized.metered.bins);
    pass.dispatchWorkgroups(Math.ceil(meterCells(width) / METER_GROUP), Math.ceil(meterCells(height) / METER_GROUP));
    pass.setPipeline(pipes!.adapt);
    pass.setBindGroup(0, sized.metered.adapt);
    pass.dispatchWorkgroups(1);
    pass.end();
    return succeeded(sized);
  }

  film(sized: Sized, { encoder }: GpuCameraStep): Answer<Sized> {
    sized.pyramid.encode(encoder);
    return succeeded(sized);
  }

  look(sized: Sized, { encoder, meter }: GpuCameraStep): Answer<GpuScreenTarget> {
    const [, , width, height] = sized.key.split(',').map(Number) as [number, number, number, number];
    this.byRows(encoder, 'Look tone', this.pipes!.tone, sized.toned, sized.rows, width);
    sized.drawn = true;
    if (this.follow.following) {
      this.watch ??= new StateWatch(this.device, (run, state) => { this.white = state[6]; this.follow.told(run, state); }, () => { this.follow.unread(); });
      this.watch.copy(encoder, sized.buffers.state, this.follow.run);
      this.follow.runsAgain();
      this.runs++;
      this.stir();
    }
    return succeeded({ width, height, buffer: sized.buffers.screen, meter });
  }

  get state(): GPUBuffer | undefined { return this.sized?.buffers.state; }
  get bytes(): number {
    if (!this.sized) return 0;
    const { buffers, pyramid: { blur, sum: spread } } = this.sized;
    return Object.values(buffers).reduce((sum, { size }) => sum + size, (this.sized.before?.size ?? 0) + (this.watch?.bytes ?? 0)) + [...blur, ...spread].reduce((sum, { width, height }) => sum + 8 * width * height, 0);
  }

  private byRows(encoder: GPUCommandEncoder, label: string, pipe: GPUComputePipeline, groups: readonly GPUBindGroup[], rows: Rows, width: number): void {
    const pass = encoder.beginComputePass({ label });
    pass.setPipeline(pipe);
    rows.forEach(({ rowCount }, i) => {
      pass.setBindGroup(0, groups[i]!);
      pass.dispatchWorkgroups(Math.ceil(width / WORKGROUP_2D), Math.ceil(rowCount / WORKGROUP_2D));
    });
    pass.end();
  }

  private size(key: string, { look, obs }: LookAsked, pipes: Pipes, width: number, height: number): Sized {
    const { device } = this, rows = planRowDispatches(width, height), pixels = width * height;
    const buffer = (label: string, size: number, usage: GPUBufferUsageFlags) => device.createBuffer({ label, size, usage: usage | GPUBufferUsage.COPY_DST });
    const { UNIFORM, STORAGE, COPY_SRC } = GPUBufferUsage, meterBytes = meterNumbers(obs, width, height).byteLength, lookBytes = lookNumbers(look, height).byteLength;
    const buffers = {
      gather: buffer('Gather rows', rows.length * ROW_BYTES, UNIFORM), view: buffer('Look view', rows.length * 2 * ROW_BYTES, UNIFORM),
      meter: buffer('Look meter numbers', meterBytes, UNIFORM), look: buffer('Look numbers', lookBytes, UNIFORM),
      flux: buffer('Look light', pixels * FLUX_BYTES, STORAGE), bins: buffer('Look meter bins', 4 * METER_WORDS, STORAGE),
      state: buffer('Look meter state', 4 * METER_STATE_WORDS, STORAGE | COPY_SRC), screen: buffer('Look screen', 4 * (1 + pixels), STORAGE | COPY_SRC),
    };
    const viewBytes = viewNumbers(width, height, 1).byteLength;
    const pyramid = new Pyramid(device, pipes, { view: buffers.view, flux: buffers.flux, meter: buffers.state, look: buffers.look }, look, width, height);
    const group = (pipe: GPUComputePipeline, held: Readonly<Record<number, GPUBindingResource>>) =>
      device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: Object.entries(held).map(([binding, resource]) => ({ binding: Number(binding), resource })) });
    const tonedOver = (before: GPUBuffer) => rows.map((_, i) => group(pipes.tone, { 0: { buffer: buffers.view, offset: i * 2 * ROW_BYTES, size: viewBytes }, 1: { buffer: buffers.flux }, 2: { buffer: buffers.state }, 3: { buffer: buffers.look },
      4: pyramid.sum[0]!.createView(), 5: pyramid.blur[0]!.createView(), 6: pyramid.sampler, 7: { buffer: buffers.screen }, 8: { buffer: before } }));
    return {
      key, rows, buffers, pyramid, tonedOver, toned: tonedOver(buffers.state),
      metered: {
        bins: group(pipes.bins, { 0: { buffer: buffers.view, offset: 0, size: viewBytes }, 1: { buffer: buffers.meter }, 2: { buffer: buffers.flux }, 3: { buffer: buffers.bins } }),
        adapt: group(pipes.adapt, { 1: { buffer: buffers.meter }, 3: { buffer: buffers.bins }, 4: { buffer: buffers.state } }),
      },
    };
  }

  private change(next: Sized): void {
    const last = this.sized, screen = last?.drawn && last.buffers.screen.size === next.buffers.screen.size ? last.buffers.screen : undefined;
    this.release(screen);
    this.sized = next;
    if (!screen) return;
    next.before = screen;
    next.toned = next.tonedOver(screen);
    this.follow.changePicture();
  }

  private endEase(sized: Sized): void {
    sized.before?.destroy();
    sized.before = undefined;
    sized.toned = sized.tonedOver(sized.buffers.state);
  }

  private release(kept?: GPUBuffer): void {
    if (!this.sized) return;
    for (const held of Object.values(this.sized.buffers)) if (held !== kept) held.destroy();
    this.sized.before?.destroy();
    this.sized.pyramid.destroy();
    this.sized = undefined;
  }
  destroy(): void {
    this.release();
    this.watch?.destroy();
    this.watch = undefined;
  }
}
