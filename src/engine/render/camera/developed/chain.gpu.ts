import { failed, succeeded } from '../../../../core/result';
import type { FlightFrames } from '../../../../core/physics/frames/flight';
import type { BandObservation } from '../../../../makers/cosmos/galaxy/spectrum/observation-key';
import { heard } from '../../../../core/workers/spawn';
import type { Answer } from '../../../../universe/address/faces';
import { SR_PER_ARCSEC2 } from '../../../simulate/light/lens/units';
import { compiled, computePipeline } from '../../gpu/pipelines.gpu';
import type { GpuCameraChain, GpuCameraStep, GpuRadianceTarget, GpuScreenTarget } from '../../picture/screen.gpu';
import { planRowDispatches, WORKGROUP_2D } from '../../picture/work-bounds';
import type { CameraState } from '../flight/state';
import { cameraIn } from '../flight/view-axes';
import type { LookId } from '../graph/looks';
import { subjectOf } from '../meter/subject';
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
  readonly toned: readonly GPUBindGroup[];
  gathered?: { readonly from: GPUBuffer; readonly groups: readonly GPUBindGroup[] };
}

export const LOOK_COMPUTE_PIPELINES = 7;

export class LookChain implements GpuCameraChain<Sized, Sized, Sized> {
  private pipes?: Pipes;
  private opening = false;
  private sized?: Sized;
  asked?: LookAsked;

  constructor(private readonly device: GPUDevice, private readonly wake: () => void) {}

  see(obs: BandObservation | undefined, look: LookId | undefined): void { this.asked = look && lookedAt(obs, look); }
  aim(camera: CameraState, frames: FlightFrames, galaxy: string): void {
    const frame = frames.known.find(({ id }) => id === galaxy);
    if (this.asked) this.asked.subject = frame && subjectOf(cameraIn(camera, frames, frame), [], 1);
  }

  takes({ solid, channels }: GpuRadianceTarget): boolean {
    if (!this.asked || solid || !channels.bands.filters) return false;
    if (!this.pipes) heard(this.open(), 'The look could not be opened');
    return !!this.pipes;
  }
  get waiting() { return this.opening; }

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
    if (this.sized?.key !== key) { this.release(); this.sized = this.size(key, asked, pipes, width, height); }
    const { rows, buffers, ...sized } = this.sized!, pixelSr = 1 / focalPx ** 2, gather = new Uint32Array(rows.length * ROW_BYTES / 4), floats = new Float32Array(gather.buffer);
    rows.forEach(({ rowStart }, i) => {
      const at = i * ROW_BYTES / 4;
      gather.set([width, height, rowStart], at);
      floats[at + 3] = focalPx;
      floats.set(channels.wm2PerNmgy.map(unit => pixelSr / unit), at + 4);
      device.queue.writeBuffer(buffers.view, i * 2 * ROW_BYTES, viewNumbers(width, height, pixelSr / SR_PER_ARCSEC2, rowStart));
    });
    device.queue.writeBuffer(buffers.gather, 0, gather);
    device.queue.writeBuffer(buffers.meter, 0, meterNumbers(asked.obs, width, height, asked.subject));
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
    return succeeded({ width, height, buffer: sized.buffers.screen, meter });
  }

  get state(): GPUBuffer | undefined { return this.sized?.buffers.state; }
  get bytes(): number {
    if (!this.sized) return 0;
    const { buffers, pyramid: { blur } } = this.sized;
    return Object.values(buffers).reduce((sum, { size }) => sum + size, 0) + 2 * blur.width * blur.height * 8 * 4 / 3;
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
    const { UNIFORM, STORAGE, COPY_SRC } = GPUBufferUsage, meterBytes = meterNumbers(obs, width, height).byteLength, lookWords = lookNumbers(look, height);
    const buffers = {
      gather: buffer('Gather rows', rows.length * ROW_BYTES, UNIFORM), view: buffer('Look view', rows.length * 2 * ROW_BYTES, UNIFORM),
      meter: buffer('Look meter numbers', meterBytes, UNIFORM), look: buffer('Look numbers', lookWords.byteLength, UNIFORM),
      flux: buffer('Look light', pixels * FLUX_BYTES, STORAGE), bins: buffer('Look meter bins', 4 * METER_WORDS, STORAGE),
      state: buffer('Look meter state', 4 * METER_STATE_WORDS, STORAGE | COPY_SRC), screen: buffer('Look screen', 4 * (1 + pixels), STORAGE),
    };
    device.queue.writeBuffer(buffers.look, 0, lookWords);
    const viewBytes = viewNumbers(width, height, 1).byteLength;
    const pyramid = new Pyramid(device, pipes, { view: buffers.view, flux: buffers.flux, meter: buffers.state, look: buffers.look }, look, width, height);
    const group = (pipe: GPUComputePipeline, held: Readonly<Record<number, GPUBindingResource>>) =>
      device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: Object.entries(held).map(([binding, resource]) => ({ binding: Number(binding), resource })) });
    return {
      key, rows, buffers, pyramid,
      metered: {
        bins: group(pipes.bins, { 0: { buffer: buffers.view, offset: 0, size: viewBytes }, 1: { buffer: buffers.meter }, 2: { buffer: buffers.flux }, 3: { buffer: buffers.bins } }),
        adapt: group(pipes.adapt, { 1: { buffer: buffers.meter }, 3: { buffer: buffers.bins }, 4: { buffer: buffers.state } }),
      },
      toned: rows.map((_, i) => group(pipes.tone, { 0: { buffer: buffers.view, offset: i * 2 * ROW_BYTES, size: viewBytes }, 1: { buffer: buffers.flux }, 2: { buffer: buffers.state }, 3: { buffer: buffers.look },
        4: pyramid.sum.createView({ mipLevelCount: 1 }), 5: pyramid.blur.createView({ mipLevelCount: 1 }), 6: pyramid.sampler, 7: { buffer: buffers.screen } })),
    };
  }

  private release(): void {
    if (!this.sized) return;
    for (const held of Object.values(this.sized.buffers)) held.destroy();
    this.sized.pyramid.destroy();
    this.sized = undefined;
  }
  destroy(): void { this.release(); }
}
