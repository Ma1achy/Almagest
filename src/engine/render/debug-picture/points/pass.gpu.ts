import { attempt } from '../../../../core/result';
import type { FlatFrame, Host } from '../../frame/hosts';
import type { Lease } from '../../gpu/lease.gpu';
import { renderPipeline, type Compiled } from '../../gpu/pipelines.gpu';
import type { SurfaceRange } from '../../matter/surface/patches';
import type { FrameLight } from '../light/index';
import { Starlight } from '../light/starlight';
import { NEAR_M, type FlatView } from '../view';
import { flat } from '../code';
import srgb from '../../shaders/srgb.wgsl?raw';
import points from './pass.wgsl?raw';
import { laterHost } from '../../frame/later';

export interface PointPass {
  readonly light: FrameLight;
  readonly view: FlatView;
  covered(ranges: readonly SurfaceRange[]): void;
}

export const pointCode = () => [flat, srgb, points].join('\n');

export async function openPoints({ device }: Lease): Promise<Host<FlatFrame>> {
  const opened = attempt(() => ({ module: device.createShaderModule({ label: 'Starlight', code: pointCode() }),
    format: navigator.gpu.getPreferredCanvasFormat() }),
    cause => ({ kind: 'pipeline', label: 'Starlight', message: 'Could not open starlight. ' + String(cause), cause } as const));
  if (!opened.ok) return new Points(device, opened);
  const { module, format } = opened.value;
  return new Points(device, await renderPipeline(device, 'Starlight', {
    label: 'Starlight', layout: 'auto', primitive: { topology: 'triangle-strip' },
    vertex: { module, entryPoint: 'pointVertex', constants: { nearM: NEAR_M } },
    fragment: { module, entryPoint: 'solidPixel', targets: [{ format }] },
    depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater-equal' },
  }));
}

export const pointsLater = (lease: Lease): Host<FlatFrame> => laterHost({
  name: 'point', needs: ['scene', 'points', 'views', 'pass', 'reading'], bareOnly: true, asks: ({ scene }) => scene.spectra.count > 0, open: () => openPoints(lease),
});

class Points implements Host<FlatFrame> {
  readonly name = 'point';
  readonly needs = ['scene', 'points', 'views', 'pass', 'reading'] as const;
  readonly reusable = true;
  readonly chipMs = null;
  private readonly sky = new Starlight();
  private buffer?: GPUBuffer;
  private ranges: SurfaceRange[] = [];
  drawnRows = 0;
  get bytes() { return this.buffer?.size ?? 0; }
  constructor(private readonly device: GPUDevice, private readonly pipe: Compiled<GPURenderPipeline>) {}

  private fault(frame: FlatFrame, message: string) {
    const faults = frame.reading?.faults;
    if (faults && !faults.includes(message)) faults.push(message);
    return false;
  }

  prepare(frame: FlatFrame) {
    this.drawnRows = 0;
    const { scene, points, surface } = frame, { device, pipe } = this;
    if (!scene.spectra.count) return false;
    if (!pipe.ok) return this.fault(frame, pipe.error.message);
    if (!points) return this.fault(frame, 'Point exposure not in yet');
    const { light, view } = points;
    const { ranges, data, count } = this.sky.collect(scene, view, light, surface?.exposure ?? light.exposure);
    this.ranges = ranges;
    if (!count) return true;
    if (data.byteLength > Math.min(device.limits.maxStorageBufferBindingSize, device.limits.maxBufferSize))
      return this.fault(frame, 'Reduce the number of star points to fit this device');
    const sent = attempt(() => {
      if (!this.buffer || this.buffer.size < data.byteLength) {
        const next = device.createBuffer({ label: 'Star points', size: data.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
        this.buffer?.destroy();
        this.buffer = next;
      }
      device.queue.writeBuffer(this.buffer, 0, data);
    }, cause => ({ kind: 'upload', cause } as const));
    if (!sent.ok) return this.fault(frame, 'Could not upload star points. ' + String(sent.error.cause));
    this.drawnRows = count;
    return true;
  }

  draw(frame: FlatFrame) {
    const { pass, views, points } = frame, { pipe } = this;
    if (!pipe.ok || !pass || !views || !points) return this.fault(frame, 'Point bindings not in yet');
    if (this.drawnRows) {
      const painted = attempt(() => {
        pass.setPipeline(pipe.value);
        pass.setBindGroup(0, this.device.createBindGroup({ layout: pipe.value.getBindGroupLayout(0), entries: [
          { binding: 0, resource: { buffer: views } }, { binding: 4, resource: { buffer: this.buffer! } },
        ] }));
        pass.draw(4, this.drawnRows);
      }, cause => ({ kind: 'draw', cause } as const));
      if (!painted.ok) return this.fault(frame, 'Could not draw star points. ' + String(painted.error.cause));
    }
    points.covered(this.ranges);
    return true;
  }

  destroy() { this.buffer?.destroy(); }
}
