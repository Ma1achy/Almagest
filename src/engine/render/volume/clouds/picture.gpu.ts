import { attempt } from '../../../../core/result';
import type { FlatFrame, Host } from '../../frame/hosts';
import type { Lease } from '../../gpu/lease.gpu';
import { renderPipeline, type Compiled } from '../../gpu/pipelines.gpu';
import { NEAR_M } from '../../debug-picture/view';
import { VT_INTERIOR } from '../../../../universe/web/lattice';
import flat from '../../debug-picture/pass.wgsl?raw';
import srgb from '../../shaders/srgb.wgsl?raw';
import march from './march.wgsl?raw';
import { cloudTiles } from './tiles';

export const cloudCode = () => [flat, srgb, march].join('\n');

export async function openClouds({ device }: Lease): Promise<Host<FlatFrame>> {
  const opened = attempt(() => ({ module: device.createShaderModule({ label: 'Clouds', code: cloudCode() }),
    format: navigator.gpu.getPreferredCanvasFormat() }),
    cause => ({ kind: 'pipeline', label: 'Clouds', message: 'Could not open cloud shader. ' + String(cause), cause } as const));
  if (!opened.ok) return new Clouds(device, opened);
  const { module, format } = opened.value;
  const blend: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' };
  return new Clouds(device, await renderPipeline(device, 'Clouds', {
    label: 'Clouds', layout: 'auto', primitive: { topology: 'triangle-strip' },
    vertex: { module, entryPoint: 'cloudVertex' },
    fragment: { module, entryPoint: 'cloudPixel', constants: { nearM: NEAR_M }, targets: [{ format, blend: { color: blend, alpha: blend } }] },
    depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'greater-equal' },
  }));
}

class Clouds implements Host<FlatFrame> {
  readonly name = 'volume';
  readonly needs = ['scene', 'points', 'surface', 'views', 'pass', 'reading'] as const;
  readonly reusable = true;
  readonly chipMs = null;
  private readonly buffers: GPUBuffer[] = [];
  drawnRows = 0;
  constructor(private readonly device: GPUDevice, private readonly pipe: Compiled<GPURenderPipeline>) {}
  get bytes() { return this.buffers.reduce((sum, buffer) => sum + buffer.size, 0); }

  private fault(frame: FlatFrame, says: string) {
    const faults = frame.reading?.faults;
    if (faults && !faults.includes(says)) faults.push(says);
    return false;
  }

  prepare(frame: FlatFrame) {
    this.drawnRows = 0;
    const { scene, points, camera, surface } = frame;
    if (!scene.spaces.some(space => 'cloudBricks' in space)) return false;
    if (!this.pipe.ok) return this.fault(frame, this.pipe.error.message);
    if (!points) return this.fault(frame, 'Cloud exposure not in yet.');
    const { device } = this;
    const limit = Math.min(device.limits.maxBufferSize, device.limits.maxStorageBufferBindingSize);
    const tiles = cloudTiles(scene.spaces, points.view, camera.width, camera.height, surface?.exposure ?? points.light.exposure, VT_INTERIOR, limit);
    if (!tiles.ok) return this.fault(frame, tiles.error.says);
    if (!tiles.value.count) return false;
    const sent = attempt(() => {
      for (const [i, data] of tiles.value.data.entries()) {
        let buffer = this.buffers[i];
        if (!buffer || buffer.size < data.byteLength) {
          const next = device.createBuffer({ label: 'Cloud bricks', size: data.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
          buffer?.destroy();
          this.buffers[i] = buffer = next;
        }
        device.queue.writeBuffer(buffer, 0, data);
      }
    }, cause => ({ kind: 'upload', cause } as const));
    if (!sent.ok) return this.fault(frame, 'Could not upload cloud bricks. ' + String(sent.error.cause));
    this.drawnRows = tiles.value.count;
    return true;
  }

  draw(frame: FlatFrame) {
    const { pass, views } = frame, { pipe, device } = this;
    if (!pipe.ok || !pass || !views) return this.fault(frame, 'Cloud bindings not in yet.');
    const painted = attempt(() => {
      pass.setPipeline(pipe.value);
      pass.setBindGroup(0, device.createBindGroup({ layout: pipe.value.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: views } },
        ...this.buffers.map((buffer, i) => ({ binding: 4 + i, resource: { buffer } })),
      ] }));
      pass.draw(4, this.drawnRows);
    }, cause => ({ kind: 'draw', cause } as const));
    if (!painted.ok) return this.fault(frame, 'Could not draw cloud bricks. ' + String(painted.error.cause));
    return true;
  }

  destroy() { for (const buffer of this.buffers) buffer.destroy(); }
}
