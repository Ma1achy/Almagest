import { attempt, type Result } from '../../../core/result';
import srgb from '../shaders/srgb.wgsl?raw';
import flat from '../debug-picture/pass.wgsl?raw';
import fresnel from '../../../core/physics/light/fresnel.wgsl?raw';
import erf from '../../../core/math/integration/erf.wgsl?raw';
import mirror from './mirror.wgsl?raw';
import surfaceWgsl from './surface.wgsl?raw';
import waves from './waves.wgsl?raw';
import pass from './pass.wgsl?raw';
import type { FlatFrame, Host } from '../frame/hosts';
import type { Lease } from '../gpu/lease.gpu';
import { renderPipeline, type PipelineFault } from '../gpu/pipelines.gpu';
import { NEAR_M } from '../debug-picture/view';
import { uploadRows, type FlatRows } from '../debug-picture/rows.gpu';
import { resolveWgslModule } from '../gpu/wgsl-modules';

const SOURCES = {
  'core/math/integration/erf.wgsl': erf,
  'core/physics/light/fresnel.wgsl': fresnel,
  'engine/render/waters/mirror.wgsl': mirror,
  'engine/render/waters/surface.wgsl': surfaceWgsl,
  'engine/render/waters/pass.wgsl': pass,
  'engine/render/waters/waves.wgsl': waves,
};

export const waterCode = () => [flat, srgb, resolveWgslModule('engine/render/waters/pass.wgsl', SOURCES)].join('\n');

const deviceFault = (cause: unknown) => ({ kind: 'water-device', cause } as const);
type Ready = Result<GPURenderPipeline, PipelineFault>;

async function prepareWater(device: GPUDevice): Promise<Ready> {
  const made = attempt(() => ({ module: device.createShaderModule({ label: 'Water', code: waterCode() }),
    format: navigator.gpu.getPreferredCanvasFormat() }), cause => ({ kind: 'pipeline', label: 'Water', message: 'Could not open water shader', cause } as const));
  if (!made.ok) return made;
  const { module, format } = made.value;
  return renderPipeline(device, 'Water', {
    label: 'Water', layout: 'auto', primitive: { topology: 'triangle-list' },
    vertex: { module, entryPoint: 'waterVertex', constants: { nearM: NEAR_M } },
    fragment: { module, entryPoint: 'waterPixel', targets: [{ format,
      blend: { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } } }] },
    depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater-equal' },
  });
}

export async function openWaterPass(lease: Lease): Promise<Host<FlatFrame>> {
  return new WaterHost(lease.device, await prepareWater(lease.device));
}

class WaterHost implements Host<FlatFrame> {
  readonly name = 'water';
  readonly reusable = true;
  readonly chipMs = null;
  private rows?: GPUBuffer;
  private modes?: GPUBuffer;
  private exposure?: GPUBuffer;
  private readonly word = new Float32Array(4);
  drawnRows = 0;
  constructor(private readonly device: GPUDevice, private readonly ready: Ready) {}
  get needs() { return this.ready.ok ? ['scene', 'surface', 'views', 'pass'] as const : []; }
  get bytes() { return (this.rows?.size ?? 0) + (this.modes?.size ?? 0) + (this.exposure?.size ?? 0); }

  private tell(frame: FlatFrame, text: string) {
    const faults = frame.reading?.faults;
    if (faults && !faults.includes(text)) faults.push(text);
    return false;
  }

  prepare(frame: FlatFrame) {
    this.drawnRows = 0;
    const { water, waves } = frame.scene;
    if (!water.count) return false;
    if (!this.ready.ok) return this.tell(frame, 'Water ' + this.ready.error.message);
    const { device } = this;
    if (Math.max(water.bytes, waves.bytes) > Math.min(device.limits.maxBufferSize, device.limits.maxStorageBufferBindingSize))
      return this.tell(frame, 'Water draw fewer corners than ' + water.count + ' on this device');
    const sent = attempt(() => {
      const upload = (buffer: GPUBuffer | undefined, rows: FlatRows, label: string) => {
        const fresh = !buffer || rows.bytes > buffer.size;
        if (fresh) {
          buffer?.destroy();
          buffer = device.createBuffer({ label, size: rows.bytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
        }
        uploadRows(rows, device.queue, buffer!, fresh);
        return buffer!;
      };
      this.rows = upload(this.rows, water, 'Water corners');
      this.modes = upload(this.modes, waves, 'Water waves');
      this.exposure ??= device.createBuffer({ label: 'Water exposure', size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    }, deviceFault);
    if (!sent.ok) return this.tell(frame, 'Water device error. ' + String(sent.error.cause));
    this.drawnRows = water.count / 3;
    return true;
  }

  draw(frame: FlatFrame) {
    const { pass, views, surface } = frame;
    if (!this.ready.ok || !pass || !views || !this.drawnRows) return false;
    const pipeline = this.ready.value;
    const drawn = attempt(() => {
      // source: the exposure the ground of the same picture is shown at, so that both are one photograph
      this.word[0] = surface?.exposure ?? frame.points?.light.exposure ?? 0;
      this.device.queue.writeBuffer(this.exposure!, 0, this.word);
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, this.device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: views } }, { binding: 4, resource: { buffer: this.rows! } }, { binding: 5, resource: { buffer: this.exposure! } }, { binding: 6, resource: { buffer: this.modes! } },
      ] }));
      pass.draw(frame.scene.water.count);
    }, deviceFault);
    return drawn.ok || this.tell(frame, 'Water device error. ' + String(drawn.error.cause));
  }

  destroy() { this.rows?.destroy(); this.modes?.destroy(); this.exposure?.destroy(); }
}
