import { attempt } from '../../../../core/result';
import { VT_INTERIOR } from '../../../../universe/web/lattice';
import { NEAR_M } from '../../debug-picture/view';
import type { FlatFrame, Host } from '../../frame/hosts';
import type { Lease } from '../../gpu/lease.gpu';
import { computePipeline, renderPipeline, type Compiled } from '../../gpu/pipelines.gpu';
import { volumeCode, volumeSweepCode } from './shader';
import { volumeTiles, type VolumeSweepJob } from './tiles';

export async function openVolume(
  { device }: Lease,
  mediumWgsl: string,
  label = 'Volume',
  skyGiverWgsl?: string,
): Promise<Host<FlatFrame>> {
  const opened = attempt(() => ({
    module: device.createShaderModule({ label, code: volumeCode(mediumWgsl, skyGiverWgsl) }),
    sweepModule: device.createShaderModule({ label: `${label} sweep`, code: volumeSweepCode(mediumWgsl, skyGiverWgsl) }),
    format: navigator.gpu.getPreferredCanvasFormat(),
  }), cause => ({ kind: 'pipeline', label, message: `Could not open ${label} shader. ${String(cause)}`, cause } as const));
  if (!opened.ok) return new VolumeHost(device, opened, opened, label);
  const { module, sweepModule, format } = opened.value;
  const blend: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' };
  const [pipe, sweepPipe] = await Promise.all([
    renderPipeline(device, label, {
      label, layout: 'auto', primitive: { topology: 'triangle-strip' },
      vertex: { module, entryPoint: 'volumeVertex' },
      fragment: {
        module, entryPoint: 'volumePixel', constants: { nearM: NEAR_M },
        targets: [{ format, blend: { color: blend, alpha: blend } }],
      },
      depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'greater-equal' },
    }),
    computePipeline(device, `${label} sweep`, {
      label: `${label} sweep`, layout: 'auto',
      compute: { module: sweepModule, entryPoint: 'sweepLightPlane' },
    }),
  ]);
  return new VolumeHost(device, pipe, sweepPipe, label);
}

class VolumeHost implements Host<FlatFrame> {
  readonly name = 'volume';
  readonly needs = ['scene', 'points', 'surface', 'views', 'pass', 'reading'] as const;
  readonly reusable = true;
  readonly chipMs = null;
  private readonly buffers: GPUBuffer[] = [];
  private readonly extraBuffers: GPUBuffer[] = [];
  private airBuffer?: GPUBuffer;
  private sweepUniform?: GPUBuffer;
  drawnRows = 0;

  constructor(
    private readonly device: GPUDevice,
    private readonly pipe: Compiled<GPURenderPipeline>,
    private readonly sweepPipe: Compiled<GPUComputePipeline>,
    private readonly label: string,
  ) {}

  get bytes() {
    let total = (this.sweepUniform?.size ?? 0) + (this.airBuffer?.size ?? 0);
    for (const buffer of this.buffers) total += buffer.size;
    for (const buffer of this.extraBuffers) total += buffer.size;
    return total;
  }

  private fault(frame: FlatFrame, says: string) {
    const faults = frame.reading?.faults;
    if (faults && !faults.includes(says)) faults.push(says);
    return false;
  }

  private upload(list: GPUBuffer[], index: number, data: Float32Array<ArrayBuffer>, label: string) {
    let buffer = list[index];
    if (!buffer || buffer.size < data.byteLength) {
      const next = this.device.createBuffer({
        label, size: Math.max(16, data.byteLength),
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      });
      buffer?.destroy();
      list[index] = buffer = next;
    }
    this.device.queue.writeBuffer(buffer, 0, data);
  }

  private runSweep(jobs: readonly VolumeSweepJob[]) {
    if (!this.sweepPipe.ok || !jobs.length) return;
    const { device } = this;
    this.sweepUniform ??= device.createBuffer({
      label: `${this.label} sweep uniform`, size: 16,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    const layout = this.sweepPipe.value.getBindGroupLayout(0);
    const entries: GPUBindGroupEntry[] = [
      { binding: 5, resource: { buffer: this.buffers[1]! } },
      { binding: 6, resource: { buffer: this.buffers[2]! } },
      { binding: 7, resource: { buffer: this.buffers[3]! } },
      ...this.extraBuffers.map((buffer, i) => ({ binding: 9 + i, resource: { buffer } })),
      { binding: 14, resource: { buffer: this.sweepUniform } },
      { binding: 15, resource: { buffer: this.buffers[4]! } },
    ];
    const group = device.createBindGroup({ layout, entries });
    const params = new Uint32Array(4);
    for (const job of jobs) {
      const wx = Math.ceil(job.nx / 8), wy = Math.ceil(job.ny / 8);
      for (let direction = 0; direction < 2; direction++) {
        for (let k = 0; k < job.nz; k++) {
          const iz = direction === 0 ? job.nz - 1 - k : k;
          params.set([job.boundIndex, job.gridIndex, iz, direction]);
          device.queue.writeBuffer(this.sweepUniform, 0, params);
          const encoder = device.createCommandEncoder();
          const pass = encoder.beginComputePass();
          pass.setPipeline(this.sweepPipe.value);
          pass.setBindGroup(0, group);
          pass.dispatchWorkgroups(wx, wy, 1);
          pass.end();
          device.queue.submit([encoder.finish()]);
        }
      }
    }
  }

  prepare(frame: FlatFrame) {
    this.drawnRows = 0;
    const { scene, points, camera, surface } = frame;
    if (!scene.spaces.some(space => 'volumes' in space)) return false;
    if (!this.pipe.ok) return this.fault(frame, this.pipe.error.message);
    if (!points) return this.fault(frame, 'Volume exposure not in yet.');
    const limit = Math.min(this.device.limits.maxBufferSize, this.device.limits.maxStorageBufferBindingSize);
    const tiled = volumeTiles(scene.spaces, points.view, camera.width, camera.height,
      surface?.exposure ?? points.light.exposure, VT_INTERIOR, limit);
    if (!tiled.ok) return this.fault(frame, tiled.error.says);
    if (!tiled.value.count) return false;
    const sent = attempt(() => {
      for (const [i, data] of tiled.value.data.entries()) this.upload(this.buffers, i, data, `${this.label} march`);
      for (const [i, data] of tiled.value.extras.entries()) this.upload(this.extraBuffers, i, data, `${this.label} records`);
      const airHolder = this.airBuffer ? [this.airBuffer] : [];
      this.upload(airHolder, 0, tiled.value.airData, `${this.label} air`);
      this.airBuffer = airHolder[0];
      this.runSweep(tiled.value.sweeps);
    }, cause => ({ kind: 'upload', cause } as const));
    if (!sent.ok) return this.fault(frame, `Could not upload ${this.label} records. ${String(sent.error.cause)}`);
    this.drawnRows = tiled.value.count;
    return true;
  }

  draw(frame: FlatFrame) {
    const { pass, views } = frame, { pipe, device } = this;
    if (!pipe.ok || !pass || !views) return this.fault(frame, 'Volume bindings not in yet.');
    const painted = attempt(() => {
      const entries: GPUBindGroupEntry[] = [
        { binding: 0, resource: { buffer: views } },
        ...this.buffers.map((buffer, i) => ({ binding: 4 + i, resource: { buffer } })),
        ...this.extraBuffers.map((buffer, i) => ({ binding: 9 + i, resource: { buffer } })),
        ...(this.airBuffer ? [{ binding: 16, resource: { buffer: this.airBuffer } }] : []),
      ];
      pass.setPipeline(pipe.value);
      pass.setBindGroup(0, device.createBindGroup({ layout: pipe.value.getBindGroupLayout(0), entries }));
      pass.draw(4, this.drawnRows);
    }, cause => ({ kind: 'draw', cause } as const));
    if (!painted.ok) return this.fault(frame, `Could not draw ${this.label}. ${String(painted.error.cause)}`);
    return true;
  }

  destroy() {
    this.sweepUniform?.destroy();
    this.airBuffer?.destroy();
    for (const buffer of this.buffers) buffer.destroy();
    for (const buffer of this.extraBuffers) buffer.destroy();
  }
}
