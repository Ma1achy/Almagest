import { SurfacePages } from './pages.gpu';
import { ShadeBinding } from '../../things/shade-binding.gpu';
import { attempt, succeeded, unhandled, type Result } from '../../../../core/result';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import type { AnswerFault, Take } from '../../../../universe/address/faces';
import type { FlatFrame, Host } from '../../frame/hosts';
import type { Lease } from '../../gpu/lease.gpu';
import { compiled, renderPipeline, type PipelineFault } from '../../gpu/pipelines.gpu';
import { NEAR_M, type FlatView } from '../../debug-picture/view';
import { deviceFault, type MatterFault } from './binding.gpu';
import { surfaceFault, surfaceFaces, type SurfaceFaces } from './answers';
import { SurfacePatches, type SurfaceRange } from './patches';
import { packTriangles } from './triangles';
import { surfaceCode } from './shader';

export interface SurfacePass {
  readonly bands: Bands;
  readonly view?: FlatView;
  readonly exposure: number;
  readonly vertices: GPUBuffer;
  meter?(irradianceNmgy: number): void;
  wake(): void;
  covered(ranges: readonly SurfaceRange[]): void;
}
type Frame = FlatFrame;
type Pipelines = [GPURenderPipeline, GPURenderPipeline];
type Ready = Result<{ faces: SurfaceFaces; pipes: Pipelines }, AnswerFault | PipelineFault>;
function message(error: AnswerFault | MatterFault | PipelineFault): string {
  switch (error.kind) {
    case 'matter-limit': return 'Fit ' + error.bytes + ' bytes of matter in ' + error.limitBytes;
    case 'matter-bands': return 'Use the same bands throughout the picture';
    case 'matter-device': return 'Surface device error. ' + String(error.cause);
    case 'pipeline': return error.message;
    case 'circle': case 'not-in-yet': case 'not-loaded': case 'nothing-there': case 'off': case 'outside-law': case 'part-not-in-yet':
      return surfaceFault(error);
    default: return unhandled(error);
  }
}

async function prepareSurface(device: GPUDevice, take: Take, ground: string): Promise<Ready> {
  const faces = await surfaceFaces(take);
  if (!faces.ok) return faces;
  const made = attempt(() => ({ module: device.createShaderModule({ label: 'Surface', code: surfaceCode(ground) }),
    format: navigator.gpu.getPreferredCanvasFormat() }), cause => ({ kind: 'pipeline', label: 'Surface', message: 'Could not open surface shader', cause } as const));
  if (!made.ok) return made;
  const { module, format } = made.value;
  const pipe = (entryPoint: string, debug: boolean) => renderPipeline(device, entryPoint, {
    label: entryPoint, layout: 'auto', primitive: { topology: 'triangle-list' },
    vertex: { module, entryPoint: 'surfaceVertex', constants: { nearM: NEAR_M } },
    fragment: { module, entryPoint, targets: [{ format: debug ? 'rgba32float' : format,
      blend: debug ? undefined : { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } } }] },
    depthStencil: { format: 'depth32float', depthWriteEnabled: !debug, depthCompare: debug ? 'equal' : 'greater-equal' },
  });
  const pipes = await compiled([pipe('surfacePixel', false), pipe('readSurface', true)]);
  return pipes.ok ? succeeded({ faces: faces.value, pipes: pipes.value }) : pipes;
}

export async function openSurface(lease: Lease, take: Take, ground: string): Promise<Host<FlatFrame>> {
  return new SurfaceHost(lease.device, await prepareSurface(lease.device, take, ground));
}

class SurfaceHost implements Host<Frame> {
  readonly name = 'surface';
  get needs() { return this.ready.ok ? ['scene', 'reading', 'surface', 'material', 'bindMatter', 'views', 'pass'] as const : []; }
  readonly reusable = true;
  readonly chipMs = null;
  private triangles?: GPUBuffer;
  private paths?: GPUBuffer;
  private surrounding?: GPUBuffer;
  private patches?: SurfacePatches;
  private ranges: SurfaceRange[] = [];
  private readonly reported = new Set<string>();
  waiting = false;
  drawnRows = 0;
  private readonly pages: SurfacePages;
  private readonly shade: ShadeBinding;
  get bytes() { return this.pages.bytes + (this.triangles?.size ?? 0) + (this.paths?.size ?? 0) + (this.surrounding?.size ?? 0); }
  constructor(private readonly device: GPUDevice, private readonly ready: Ready) { this.pages = new SurfacePages(device); this.shade = new ShadeBinding(device); }

  private tell(frame: Frame, error: AnswerFault | MatterFault | PipelineFault, address?: string) {
    const faults = frame.reading!.faults;
    const text = 'Surface ' + (address ? address + ' ' : '') + message(error);
    if (!faults.includes(text)) {
      faults.push(text);
      this.reported.add(text);
    }
    return false;
  }

  prepare(frame: Frame) {
    this.waiting = false;
    this.drawnRows = 0;
    this.ranges.length = 0;
    const { surface, material, reading } = frame;
    if (reading) for (const text of this.reported) {
      const i = reading.faults.indexOf(text);
      if (i >= 0) reading.faults.splice(i, 1);
    }
    this.reported.clear();
    if (!reading || !frame.scene.patches.count) return false;
    if (!this.ready.ok) return this.tell(frame, this.ready.error);
    if (!reading.made) return this.tell(frame, { kind: 'part-not-in-yet', what: 'surface triangle addresses' });
    if (!surface || !material) return this.tell(frame, { kind: 'part-not-in-yet', what: 'shared exposure and surface pass' });
    this.patches ??= new SurfacePatches(this.ready.value.faces, () => surface.wake());
    const patches = this.patches.collect(frame, surface.bands, (address, error) => this.tell(frame, error, address));
    this.waiting = this.patches.waiting;
    if (!patches.length && !this.patches.soil.length) return false;
    const { device } = this;
    const limit = Math.min(device.limits.maxBufferSize, device.limits.maxStorageBufferBindingSize);
    const pages = this.pages.prepare(frame, this.patches.soil, limit);
    if (!pages.ok) return this.tell(frame, pages.error);
    this.drawnRows = pages.value;
    this.inspect = material.inspect;
    if (!patches.length) return true;
    const packed = packTriangles(patches, surface, material, limit);
    if (!packed.ok) return this.tell(frame, packed.error);
    const { triangles, paths, surrounding, count, ranges } = packed.value;
    const upload = (buffer: GPUBuffer | undefined, data: Float32Array<ArrayBuffer>, label: string) => {
      if (!buffer || buffer.size < data.byteLength) {
        const next = device.createBuffer({ label, size: data.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
        buffer?.destroy();
        buffer = next;
      }
      device.queue.writeBuffer(buffer, 0, data);
      return buffer;
    };
    const sent = attempt(() => {
      this.triangles = upload(this.triangles, triangles, 'Surface triangles');
      this.paths = upload(this.paths, paths, 'Surface paths');
      this.surrounding = upload(this.surrounding, surrounding, 'Ground neighbours');
    }, deviceFault);
    if (!sent.ok) return this.tell(frame, sent.error);
    this.ranges = ranges;
    this.drawnRows += count;
    return true;
  }

  private inspect?: NonNullable<Frame['material']>['inspect'];
  draw(frame: Frame) {
    const { pass, views, surface, bindMatter } = frame;
    if (!this.ready.ok || !surface || !pass || !views || !bindMatter) return this.tell(frame, { kind: 'part-not-in-yet', what: 'surface bindings' });
    const { pipes } = this.ready.value;
    const paint = (pass: GPURenderPassEncoder, params?: GPUBuffer, bind = bindMatter): Result<void, MatterFault> => {
      const pipeline = pipes[params ? 1 : 0];
      const bound = bind(pipeline, 1, surface.bands);
      if (!bound.ok) return bound;
      return attempt(() => {
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, this.device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [
          { binding: 0, resource: { buffer: views } }, { binding: 1, resource: { buffer: surface.vertices } },
          { binding: 4, resource: { buffer: this.triangles ?? this.pages.buffer } }, { binding: 6, resource: { buffer: this.paths ?? this.pages.buffer } },
          { binding: 7, resource: { buffer: this.surrounding ?? this.pages.buffer } },
          ...this.pages.bindings,
          ...params ? [{ binding: 5, resource: { buffer: params } }] : [],
        ] }));
        this.shade.bind(pass, pipeline, 2, frame.standing);
        this.pages.draw(pass, !!params);
        let placed = 0;
        for (const { first, count } of this.ranges) {
          pass.draw(count, 1, first, first - placed);
          placed += count;
        }
      }, deviceFault);
    };
    const drawn = paint(pass);
    if (!drawn.ok) return this.tell(frame, drawn.error);
    surface.covered(this.patches!.covered);
    this.inspect!(paint);
    return true;
  }

  destroy() { this.pages.destroy(); this.shade.destroy(); this.patches?.destroy(); this.triangles?.destroy(); this.paths?.destroy(); this.surrounding?.destroy(); }
}
