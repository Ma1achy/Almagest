import { failed, succeeded } from '../../../../core/result';
import { spawn } from '../../../../core/workers/spawn';
import type { Answer } from '../../../../universe/address/faces';
import bokeh from '../shaders/bokeh.wgsl?raw';
import halve from '../shaders/bokeh-halve.wgsl?raw';
import levels from '../shaders/bokeh-levels.wgsl?raw';
import { checkLight, defocusLayout, exposureMap, sensorParams, type ExposureMap, type LensJob } from './defocus';
import { packBrightSourcesBuffer, pointLayout } from './gpu-pack';
import { Pipelines, type Made } from './passes.gpu';

export const bokehCode = (body = bokeh) => `${defocusLayout}${pointLayout.wgsl()}\n${body}\n${levels}`;
export const halveCode = () => bokehCode(halve);
const LEVELS = 6;
const VEC4_BYTES = 16;
export const levelsBytes = (stride: number, height: number): number =>
  VEC4_BYTES * Array.from({ length: LEVELS }, (_, k) => Math.ceil(stride / 2 ** k) * Math.ceil(height / 2 ** k)).reduce((sum, count) => sum + count, 0);

export interface RearLayer {
  readonly projectedRgbDepthM: (stride: number) => Answer<GPUBuffer>;
}

interface Ready {
  answer: Answer<ExposureMap>;
  coarse: boolean;
}

function geometryKey({ lens, settings, sources }: LensJob) {
  const positions = sources.map(s => [s.xPx, s.yPx, s.depthM]);
  return JSON.stringify([lens, { ...settings, nearestDepthM: undefined }, positions],
    (_, value) => typeof value === 'number' && !Number.isFinite(value) ? String(value) : value);
}

export class DefocusPass {
  private readonly made: Made;
  private readonly halved: Made;
  private levels?: GPUBuffer;
  private readonly buffers: GPUBuffer[] = [];
  private worker?: Worker;
  private key = '';
  private running?: string;
  private waiting?: LensJob;
  private prepared?: Answer<ExposureMap>;
  private uploaded?: ExposureMap;
  private workerFailure?: string;
  private embedded = false;

  constructor(private readonly device: GPUDevice, pipelines = new Pipelines(device)) {
    const module = device.createShaderModule({ label: 'camera bokeh', code: bokehCode() });
    this.made = pipelines.of('camera bokeh', { layout: 'auto', compute: { module, entryPoint: 'bokeh' } });
    const halving = device.createShaderModule({ label: 'camera bokeh levels', code: halveCode() });
    this.halved = pipelines.of('camera bokeh levels', { layout: 'auto', compute: { module: halving, entryPoint: 'bokeh_levels' } });
  }

  get bytes() {
    return this.buffers.reduce((sum, buffer) => sum + buffer.size, this.levels?.size ?? 0);
  }

  destroy() {
    this.worker?.terminate();
    this.worker = undefined;
    for (const buffer of this.buffers) buffer.destroy();
    this.buffers.length = 0;
    this.levels?.destroy();
    this.levels = undefined;
    this.key = '';
    this.running = this.waiting = this.prepared = this.uploaded = this.workerFailure = undefined;
  }

  private prepare(job: LensJob): Answer<ExposureMap> {
    const light = checkLight(job);
    if (!light.ok) return light;
    if (this.workerFailure) return failed({ kind: 'not-loaded', face: 'lens maps', why: this.workerFailure });
    const key = geometryKey(job);
    if (key !== this.key) {
      this.key = key;
      this.waiting = undefined;
      this.embedded = false;
      this.prepared = exposureMap({ ...job, sources: [] }, true);
      if (!this.prepared.ok) return this.prepared;
      this.waiting = key === this.running ? undefined : job;
    }
    if (!this.running && this.waiting) {
      if (!this.worker) {
        this.worker = spawn('lens maps', () => new Worker(new URL('./exposure.worker.ts', import.meta.url),
          { type: 'module' }), why => { this.workerFailure = why; });
        this.worker.onmessage = ({ data }: MessageEvent<Ready>) => {
          if (this.running === this.key) {
            this.prepared = data.answer;
            this.embedded = true;
          }
          if (!data.coarse || !data.answer.ok) this.running = undefined;
        };
      }
      this.worker.postMessage(this.waiting);
      this.running = key;
      this.waiting = undefined;
    }
    return this.prepared!;
  }

  private write(slot: number, data: Float32Array<ArrayBuffer>, changed: boolean) {
    let buffer = this.buffers[slot];
    if (!buffer || buffer.size < data.byteLength) {
      buffer?.destroy();
      buffer = this.device.createBuffer({
        label: 'camera bokeh', size: data.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      });
      this.buffers[slot] = buffer;
      changed = true;
    }
    if (changed) this.device.queue.writeBuffer(buffer, 0, data);
    return buffer;
  }

  encode(encoder: GPUCommandEncoder, input: GPUBuffer, depths: GPUBuffer, output: GPUBuffer,
    job: LensJob, behind?: RearLayer): Answer<void> {
    const prepared = this.prepare(job);
    if (!prepared.ok) return prepared;
    const map = prepared.value;
    const { settings, sources } = job;
    const rear = behind?.projectedRgbDepthM(settings.stride);
    if (rear && !rear.ok) return rear;
    const params = sensorParams(map, settings, !!rear, this.embedded && sources.length > 0, sources.length);
    const points = packBrightSourcesBuffer(sources, map.splats.debits);
    const { maxBufferSize, maxStorageBufferBindingSize } = this.device.limits;
    const levelled = levelsBytes(settings.stride, settings.height), bytes = Math.max(levelled, map.lines.byteLength, map.splats.data.byteLength, points.byteLength);
    const limit = Math.min(maxBufferSize, maxStorageBufferBindingSize);
    if (bytes > limit) {
      return failed({ kind: 'not-loaded', face: 'lens maps', why: `Need ${bytes} bytes in one binding, device allows ${limit}.` });
    }
    if (rear && rear.value.size < settings.stride * settings.height * 4 * Float32Array.BYTES_PER_ELEMENT) {
      return failed({ kind: 'outside-law', law: 'rear light', says: 'Supply one RGB and depth sample per pixel including row padding.' });
    }
    if ((this.levels?.size ?? 0) !== levelled) {
      this.levels?.destroy();
      this.levels = this.device.createBuffer({ label: 'camera bokeh levels', size: levelled, usage: GPUBufferUsage.STORAGE });
    }
    const bindings = [
      this.write(0, params, true),
      this.write(1, map.lines, map !== this.uploaded),
      this.write(2, map.splats.data, map !== this.uploaded),
      this.write(3, points, true),
      this.levels!, depths, rear ? rear.value : input, output,
    ];
    this.uploaded = map;
    const group = this.device.createBindGroup({
      layout: this.made.pipeline!.getBindGroupLayout(0),
      entries: bindings.map((buffer, binding) => ({ binding, resource: { buffer } })),
    });
    const across = Math.ceil(settings.width / 8), down = Math.ceil(settings.height / 8), [sensor, , bins, lights] = bindings;
    const levels = encoder.beginComputePass({ label: 'camera bokeh levels' });
    levels.setPipeline(this.halved.pipeline!);
    levels.setBindGroup(0, this.device.createBindGroup({
      layout: this.halved.pipeline!.getBindGroupLayout(0),
      entries: [sensor!, bins!, lights!, input, depths, this.levels!].map((buffer, binding) => ({ binding, resource: { buffer } })),
    }));
    levels.dispatchWorkgroups(across, down);
    levels.end();
    const pass = encoder.beginComputePass({ label: 'camera bokeh' });
    pass.setPipeline(this.made.pipeline!);
    pass.setBindGroup(0, group);
    pass.dispatchWorkgroups(across, down);
    pass.end();
    return succeeded(undefined);
  }
}
