import { attempt, succeeded, unhandled, type Result } from '../../../../core/result';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import type { AnswerFault, Take } from '../../../../universe/address/faces';
import type { FlatFrame, Host } from '../../frame/hosts';
import type { Lease } from '../../gpu/lease.gpu';
import { compiled, renderPipeline, type PipelineFault } from '../../gpu/pipelines.gpu';
import { NEAR_M } from '../../debug-picture/view';
import { deviceFault, type MatterFault } from './binding.gpu';
import { surfaceFault, surfaceFaces, type SurfaceFaces } from './answers';
import { SurfacePatches, type SurfaceRange } from './patches';
import { surfaceCode } from './shader';

export interface SurfacePass {
  readonly bands: Bands;
  readonly exposure: number;
  readonly vertices: GPUBuffer;
  wake(): void;
  covered(ranges: readonly SurfaceRange[]): void;
}
type Frame = FlatFrame & { surface?: SurfacePass };
type Pipelines = [GPURenderPipeline, GPURenderPipeline];
type Ready = Result<{ faces: SurfaceFaces; pipes: Pipelines }, AnswerFault | PipelineFault>;
// source: pass.wgsl SurfaceTriangle, two vec4s, Cause and Incident
const STRIDE = 24;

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

async function prepareSurface(device: GPUDevice, take: Take): Promise<Ready> {
  const faces = await surfaceFaces(take);
  if (!faces.ok) return faces;
  const made = attempt(() => ({ module: device.createShaderModule({ label: 'Surface', code: surfaceCode() }),
    format: navigator.gpu.getPreferredCanvasFormat() }), cause => ({ kind: 'pipeline', label: 'Surface', message: 'Could not open surface shader', cause } as const));
  if (!made.ok) return made;
  const { module, format } = made.value;
  const pipe = (entryPoint: string, debug: boolean) => renderPipeline(device, entryPoint, {
    label: entryPoint, layout: 'auto', primitive: { topology: 'triangle-list' },
    vertex: { module, entryPoint: 'surfaceVertex', constants: { nearM: NEAR_M } },
    fragment: { module, entryPoint, targets: [{ format: debug ? 'rgba32float' : format }] },
    depthStencil: { format: 'depth32float', depthWriteEnabled: !debug, depthCompare: debug ? 'equal' : 'greater-equal' },
  });
  const pipes = await compiled([pipe('surfacePixel', false), pipe('readSurface', true)]);
  return pipes.ok ? succeeded({ faces: faces.value, pipes: pipes.value }) : pipes;
}

export async function openSurface(lease: Lease, take: Take): Promise<Host<FlatFrame>> {
  return new SurfaceHost(lease.device, await prepareSurface(lease.device, take));
}

class SurfaceHost implements Host<Frame> {
  readonly name = 'surface';
  get needs() { return this.ready.ok ? ['scene', 'reading', 'material', 'bindMatter', 'views', 'pass'] as const : []; }
  readonly chipMs = null;
  private triangles?: GPUBuffer;
  private patches?: SurfacePatches;
  private ranges: SurfaceRange[] = [];
  drawnRows = 0;
  get bytes() { return this.triangles?.size ?? 0; }
  constructor(private readonly device: GPUDevice, private readonly ready: Ready) {}

  private tell(frame: Frame, error: AnswerFault | MatterFault | PipelineFault, address?: string) {
    const faults = frame.reading!.faults;
    const text = 'Surface ' + (address ? address + ' ' : '') + message(error);
    if (!faults.includes(text)) faults.push(text);
    return false;
  }

  prepare(frame: Frame) {
    this.drawnRows = 0;
    this.ranges.length = 0;
    const { surface, material, reading } = frame;
    if (!reading || !frame.scene.patches.count) return false;
    if (!this.ready.ok) return this.tell(frame, this.ready.error);
    if (!reading.made) return this.tell(frame, { kind: 'part-not-in-yet', what: 'surface triangle addresses' });
    if (!surface || !material) return this.tell(frame, { kind: 'part-not-in-yet', what: 'shared exposure and surface pass' });
    this.patches ??= new SurfacePatches(this.ready.value.faces, () => surface.wake());
    const patches = this.patches.collect(frame, surface.bands, (address, error) => this.tell(frame, error, address));
    if (!patches.length) return false;
    const count = patches.reduce((n, patch) => n + patch.points.length, 0);
    const bytes = count * STRIDE * 4, { device } = this;
    const limitBytes = Math.min(device.limits.maxBufferSize, device.limits.maxStorageBufferBindingSize);
    if (bytes > limitBytes) return this.tell(frame, { kind: 'matter-limit', bytes, limitBytes });
    const data = new Float32Array(count * STRIDE), words = new Uint32Array(data.buffer);
    let at = 0;
    for (const { first, count, points } of patches) {
      this.ranges.push({ first, count });
      for (const { pointM, recipe, normal, cause, placement, light } of points) {
        data.set([...pointM, 0, ...normal, placement?.index ?? -1, cause.edge, cause.own, cause.up, cause.age, ...light.sun, light.angularRadiusRad,
          ...light.directNmgy, light.shadow, ...light.skyNmgy, surface.exposure], at);
        words[at + 3] = material(recipe);
        at += STRIDE;
      }
    }
    const sent = attempt(() => {
      if (!this.triangles || this.triangles.size < bytes) {
        const next = device.createBuffer({ label: 'Surface triangles', size: bytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
        this.triangles?.destroy();
        this.triangles = next;
      }
      device.queue.writeBuffer(this.triangles, 0, data);
    }, deviceFault);
    if (!sent.ok) return this.tell(frame, sent.error);
    this.drawnRows = count;
    this.inspect = material.inspect;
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
          { binding: 4, resource: { buffer: this.triangles! } }, ...params ? [{ binding: 5, resource: { buffer: params } }] : [],
        ] }));
        let placed = 0;
        for (const { first, count } of this.ranges) {
          pass.draw(count, 1, first, first - placed);
          placed += count;
        }
      }, deviceFault);
    };
    const drawn = paint(pass);
    if (!drawn.ok) return this.tell(frame, drawn.error);
    surface.covered(this.ranges);
    this.inspect!(paint);
    return true;
  }

  destroy() { this.patches?.destroy(); this.triangles?.destroy(); }
}
