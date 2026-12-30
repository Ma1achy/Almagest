import type { SurfaceHitEncodeStep } from '../../picture/screen.gpu';
import type { Answer } from '../../../../universe/address/faces';
import { ThingHits } from '../../things/hits.gpu';
import { SurfacePages } from './pages.gpu';
import { ShadeBinding } from '../../things/shade-binding.gpu';
import { attempt, failed, succeeded, unhandled, type Result } from '../../../../core/result';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import type { AnswerFault, Take } from '../../../../universe/address/faces';
import type { FlatFrame, Host } from '../../frame/hosts';
import type { Lease } from '../../gpu/lease.gpu';
import { compiled, renderPipeline, type PipelineFault } from '../../gpu/pipelines.gpu';
import { NEAR_M, type FlatView } from '../../debug-picture/view';
import { deviceFault, type MatterFault } from './binding.gpu';
import { surfaceFault, surfaceFaces, type SurfaceFaces, type SurfacePoint } from './answers';
import { SurfacePatches, type SurfaceRange } from './patches';
import { packTriangles } from './triangles';
import { surfaceFarCode, surfaceHitCode, surfaceNearCode, surfaceReadCode, surfaceSkyCode, surfaceVertexCode, type SurfaceTarget } from './shader';
import { exposureForms } from '../../../simulate/matter/mixture';
import { FAMILIES } from '../../../simulate/matter/families/index';
import { sourcesOf } from '../../../simulate/matter/sections';
import type { MaterialRow } from '../../../../core/physics/matter/types';
import type { SurfaceRecipe } from '../../../simulate/matter/patterns';
import type { LitGround } from './sunlight';

export interface SurfacePass {
  readonly hits?: boolean;
  readonly bands: Bands;
  readonly view?: FlatView;
  readonly exposure: number;
  readonly vertices: GPUBuffer;
  meter?(irradianceNmgy: number): void;
  wake(): void;
  covered(ranges: readonly SurfaceRange[]): void;
}
type Frame = FlatFrame;
type Pipelines = [GPURenderPipeline, GPURenderPipeline, GPURenderPipeline];
type Ready = Result<{ faces: SurfaceFaces; pipes: Pipelines; vertex: GPUShaderModule; format: GPUTextureFormat; ground: string }, AnswerFault | PipelineFault>;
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

function addRecipeFamilies(row: MaterialRow | null | undefined, out: Set<string>) {
  if (!row) return;
  if (row.flags & exposureForms.columnar) out.add('columnar');
  const fam = FAMILIES[row.family];
  if (fam && (fam.id !== 'plain' || (row.own[0] ?? 0) > 0)) out.add(fam.id);
  for (const parent of sourcesOf(row as SurfaceRecipe)) addRecipeFamilies(parent, out);
}

function soilFamilies(groups: readonly LitGround[]): Set<string> {
  const out = new Set<string>();
  for (const { rows } of groups) for (const row of rows) addRecipeFamilies(row, out);
  return out;
}

function patchFamilies(patches: readonly (SurfaceRange & { points: SurfacePoint[] })[]): Set<string> {
  const out = new Set<string>();
  for (const patch of patches) for (const point of patch.points) {
    addRecipeFamilies(point.recipe, out);
    if (point.corners) {
      for (const row of point.corners.rows) addRecipeFamilies(row, out);
      addRecipeFamilies(point.corners.pebbles, out);
    }
  }
  return out;
}

function makePipeline(device: GPUDevice, vertex: GPUShaderModule, fragment: GPUShaderModule, entryPoint: string, format: GPUTextureFormat, debug: boolean) {
  return renderPipeline(device, entryPoint, {
    label: entryPoint, layout: 'auto', primitive: { topology: 'triangle-list' },
    vertex: { module: vertex, entryPoint: 'surfaceVertex', constants: { nearM: NEAR_M } },
    fragment: { module: fragment, entryPoint, targets: entryPoint === 'surfaceHit'
      ? [{ format: 'rgba32uint' }, { format: 'rgba32uint' }]
      : [{ format: debug ? 'rgba32float' : format,
      blend: debug ? undefined : { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } } }] },
    depthStencil: { format: 'depth32float', depthWriteEnabled: !debug, depthCompare: debug ? 'equal' : 'greater-equal' },
  });
}

async function prepareSurface(device: GPUDevice, take: Take, ground: string): Promise<Ready> {
  const faces = await surfaceFaces(take);
  if (!faces.ok) return faces;
  const made = attempt(() => ({
    vertex: device.createShaderModule({ label: 'Surface vertex', code: surfaceVertexCode() }),
    far: device.createShaderModule({ label: 'Surface far', code: surfaceFarCode(ground, 'both') }),
    read: device.createShaderModule({ label: 'Surface read', code: surfaceReadCode(ground) }),
    sky: device.createShaderModule({ label: 'Surface sky', code: surfaceSkyCode() }),
    format: navigator.gpu.getPreferredCanvasFormat(),
  }), cause => ({ kind: 'pipeline', label: 'Surface', message: 'Could not open surface shader', cause } as const));
  if (!made.ok) return made;
  const { vertex, far, read, sky, format } = made.value;
  const pipes = await compiled([
    makePipeline(device, vertex, far, 'surfacePixel', format, false),
    makePipeline(device, vertex, read, 'readSurface', format, true),
    makePipeline(device, vertex, sky, 'surfacePixel', format, false),
  ]);
  return pipes.ok ? succeeded({ faces: faces.value, pipes: pipes.value, vertex, format, ground }) : pipes;
}

export async function openSurface(lease: Lease, take: Take, ground: string): Promise<Host<FlatFrame>> {
  return new SurfaceHost(lease.device, await prepareSurface(lease.device, take, ground), await ThingHits.open(lease.device));
}

type CachedNear = 'pending' | GPURenderPipeline | PipelineFault;

class SurfaceHost implements Host<Frame> {
  readonly name = 'surface';
  get needs() { return this.ready.ok ? ['scene', 'reading', 'surface', 'material', 'bindMatter', 'views', 'pass'] as const : []; }
  readonly reusable = true;
  readonly chipMs = null;
  private triangles?: GPUBuffer;
  private paths?: GPUBuffer;
  private surrounding?: GPUBuffer;
  private patches?: SurfacePatches;
  private revision = 0;
  surfaceRevision = '';
  private ranges: SurfaceRange[] = [];
  private readonly reported = new Set<string>();
  private readonly nearPipes = new Map<string, CachedNear>();
  private soilNearKey?: string;
  private triNearKey?: string;
  waiting = false;
  drawnRows = 0;
  private readonly pages: SurfacePages;
  private readonly shade: ShadeBinding;
  get bytes() { return this.hits.bytes + this.pages.bytes + (this.triangles?.size ?? 0) + (this.paths?.size ?? 0) + (this.surrounding?.size ?? 0); }
  constructor(private readonly device: GPUDevice, private readonly ready: Ready, private readonly hits: ThingHits) { this.pages = new SurfacePages(device); this.shade = new ShadeBinding(device); }

  private tell(frame: Frame, error: AnswerFault | MatterFault | PipelineFault, address?: string) {
    const faults = frame.reading!.faults;
    const text = 'Surface ' + (address ? address + ' ' : '') + message(error);
    if (!faults.includes(text)) {
      faults.push(text);
      this.reported.add(text);
    }
    return false;
  }

  private hitPipe(wake: () => void): CachedNear {
    if (!this.ready.ok) return 'pending';
    const made = this.nearPipes.get('hits');
    if (made) return made;
    this.nearPipes.set('hits', 'pending');
    const { vertex, format, ground } = this.ready.value;
    const mod = attempt(() => this.device.createShaderModule({ label: 'Ground hits', code: surfaceHitCode(ground) }),
      cause => ({ kind: 'pipeline', label: 'Ground hits', message: 'Could not open ground hit shader', cause } as const));
    if (!mod.ok) { this.nearPipes.set('hits', mod.error); return mod.error; }
    void makePipeline(this.device, vertex, mod.value, 'surfaceHit', format, false).then(res => {
      this.nearPipes.set('hits', res.ok ? res.value : res.error);
      wake();
    });
    return 'pending';
  }

  private requestNear(target: Exclude<SurfaceTarget, 'both'>, families: ReadonlySet<string>, wake: () => void): string | undefined {
    if (!this.ready.ok || families.size === 0) return undefined;
    const key = target + ':' + [...families].sort().join(',');
    if (this.nearPipes.has(key)) return key;
    this.nearPipes.set(key, 'pending');
    const { vertex, format, ground } = this.ready.value;
    const mod = attempt(() => this.device.createShaderModule({ label: 'Surface near ' + key, code: surfaceNearCode(ground, families, target) }),
      cause => ({ kind: 'pipeline', label: 'Surface near ' + key, message: 'Could not open near surface shader', cause } as const));
    if (!mod.ok) {
      this.nearPipes.set(key, mod.error);
      return key;
    }
    void makePipeline(this.device, vertex, mod.value, 'surfacePixel', format, false).then(res => {
      this.nearPipes.set(key, res.ok ? res.value : res.error);
      wake();
    });
    return key;
  }

  prepare(frame: Frame) {
    this.waiting = false;
    this.drawnRows = 0;
    this.ranges.length = 0;
    this.soilNearKey = undefined;
    this.triNearKey = undefined;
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
    this.patches ??= new SurfacePatches(this.ready.value.faces, () => { this.revision++; surface.wake(); });
    this.surfaceRevision = [reading.selectionId, reading.eye.time, this.revision, frame.scene.soil.pass].join('/');
    const patches = this.patches.collect(frame, surface.bands, (address, error) => this.tell(frame, error, address));
    this.waiting = this.patches.waiting;
    if (!patches.length && !this.patches.soil.length) return false;
    const { device } = this;
    const limit = Math.min(device.limits.maxBufferSize, device.limits.maxStorageBufferBindingSize);
    const pages = this.pages.prepare(frame, this.patches.soil, limit);
    if (!pages.ok) return this.tell(frame, pages.error);
    this.drawnRows = pages.value;
    this.inspect = material.inspect;
    if (this.patches.soil.length > 0) {
      this.soilNearKey = this.requestNear('soil', soilFamilies(this.patches.soil), () => surface.wake());
    }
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
    const minCellM = reading.choices.reduce((best, choice) => Math.min(best, choice.distanceM / Math.max(reading.eye.focalPx, 1)), Infinity);
    if (minCellM < 0.25) {
      this.triNearKey = this.requestNear('triangles', patchFamilies(patches), () => surface.wake());
    }
    return true;
  }

  private inspect?: NonNullable<Frame['material']>['inspect'];
  encodeSurfaceHits(frame: Frame, step: SurfaceHitEncodeStep, preserve = false): Answer<void> {
    const { matterFor, surface, camera } = frame;
    if (!this.ready.ok || !surface || !matterFor || camera.width !== step.target.width || camera.height !== step.target.height)
      return failed({ kind: 'outside-law', law: 'ground hits', says: 'Bind surface matter and match the camera dimensions.' });
    if (!this.ranges.length && !this.patches?.soil.length) return succeeded(undefined);
    const pipeline = this.hitPipe(() => surface.wake());
    if (pipeline === 'pending') { this.waiting = true; return failed({ kind: 'part-not-in-yet', what: 'the ground in the light picture, whose shader is being compiled' }); }
    if ('kind' in pipeline) return failed({ kind: 'outside-law', law: 'ground hits', says: pipeline.message });
    const sent = this.hits.encode(step, preserve, surface.bands, pass =>
      Number(this.draw({ ...frame, pass, bindMatter: matterFor(pass) }, pipeline)), 'ground');
    return sent;
  }

  draw(frame: Frame, hit?: GPURenderPipeline) {
    const { pass, views, surface, bindMatter } = frame;
    if (!this.ready.ok || !surface || !pass || !views || !bindMatter) return this.tell(frame, { kind: 'part-not-in-yet', what: 'surface bindings' });
    const { pipes } = this.ready.value;
    const readyPipe = (key: string | undefined) => {
      const entry = key ? this.nearPipes.get(key) : undefined;
      if (!entry || entry === 'pending') return undefined;
      if ('kind' in entry) {
        this.tell(frame, entry);
        return undefined;
      }
      return entry;
    };
    const bindGroup = (pipeline: GPURenderPipeline, soilOnly: boolean, params?: GPUBuffer) => this.device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: views } }, { binding: 1, resource: { buffer: surface.vertices } },
        ...soilOnly ? [] : [
          { binding: 4, resource: { buffer: this.triangles ?? this.pages.buffer } },
          { binding: 6, resource: { buffer: this.paths ?? this.pages.buffer } },
        ],
        { binding: 7, resource: { buffer: this.surrounding ?? this.pages.buffer } },
        ...this.pages.bindings,
        ...hit ? [this.pages.reliefBinding] : [],
        ...params ? [{ binding: 5, resource: { buffer: params } }] : [],
      ],
    });
    const paint = (pass: GPURenderPassEncoder, params?: GPUBuffer, bind = bindMatter): Result<void, MatterFault> => {
      if (params) {
        const pipeline = pipes[1];
        const bound = bind(pipeline, 1, surface.bands);
        if (!bound.ok) return bound;
        return attempt(() => {
          pass.setPipeline(pipeline);
          pass.setBindGroup(0, bindGroup(pipeline, false, params));
          this.shade.bind(pass, pipeline, 2, frame.standing);
          this.pages.draw(pass, true);
          let placed = 0;
          for (const { first, count } of this.ranges) {
            pass.draw(count, 1, first, first - placed);
            placed += count;
          }
        }, deviceFault);
      }
      const farPipe = pipes[0];
      const soilPipe = hit ?? readyPipe(this.soilNearKey);
      const triPipe = hit ?? readyPipe(this.triNearKey);
      const use = (pipeline: GPURenderPipeline, soilOnly: boolean) => {
        const bound = bind(pipeline, 1, surface.bands);
        if (!bound.ok) return bound;
        return attempt(() => {
          pass.setPipeline(pipeline);
          pass.setBindGroup(0, bindGroup(pipeline, soilOnly));
          this.shade.bind(pass, pipeline, 2, frame.standing);
        }, deviceFault);
      };
      if (this.patches!.soil.length > 0) {
        const skyNeeded = this.patches!.soil.some(({ sky }) => sky.angles > 0);
        if (!hit && skyNeeded) {
          const skyPipe = pipes[2];
          const drawn = attempt(() => {
            pass.setPipeline(skyPipe);
            pass.setBindGroup(0, bindGroup(skyPipe, true));
            this.pages.drawSky(pass);
          }, deviceFault);
          if (!drawn.ok) return drawn;
        }
        const ok = use(soilPipe ?? farPipe, !hit && !!soilPipe);
        if (!ok.ok) return ok;
        const drawn = attempt(() => this.pages.drawSoil(pass), deviceFault);
        if (!drawn.ok) return drawn;
      }
      if (this.ranges.length > 0) {
        const ok = use(triPipe ?? farPipe, false);
        if (!ok.ok) return ok;
        const drawn = attempt(() => {
          let placed = 0;
          for (const { first, count } of this.ranges) {
            pass.draw(count, 1, first, first - placed);
            placed += count;
          }
        }, deviceFault);
        if (!drawn.ok) return drawn;
      }
      return succeeded(undefined);
    };
    const drawn = paint(pass);
    if (!drawn.ok) return this.tell(frame, drawn.error);
    surface.covered(this.patches!.covered);
    if (!hit) this.inspect!(paint);
    return true;
  }

  destroy() {
    this.hits.destroy();
    this.pages.destroy();
    this.shade.destroy();
    this.patches?.destroy();
    this.triangles?.destroy();
    this.paths?.destroy();
    this.surrounding?.destroy();
    this.nearPipes.clear();
  }
}
