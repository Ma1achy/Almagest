import { heard } from '../../../../core/workers/spawn';
import { groundDraws, programName, type GroundDraws } from '../../ground/draws';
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
import { surfaceFarCode, surfaceGeometryCode, surfaceHitCode, surfaceNearCode, surfaceReadCode, surfaceSkyCode, surfaceVertexCode, type SurfaceTarget } from './shader';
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
type Pipelines = [GPURenderPipeline, GPURenderPipeline, GPURenderPipeline, GPURenderPipeline];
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

function makePipeline(device: GPUDevice, vertex: GPUShaderModule, fragment: GPUShaderModule, entryPoint: string, format: GPUTextureFormat, debug: boolean, label = entryPoint) {
  return renderPipeline(device, label, {
    label, layout: 'auto', primitive: { topology: 'triangle-list' },
    vertex: { module: vertex, entryPoint: 'surfaceVertex', constants: { nearM: NEAR_M } },
    fragment: { module: fragment, entryPoint, targets: entryPoint === 'surfaceHit' || entryPoint === 'groundGeometry'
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
    coarse: device.createShaderModule({ label: 'Ground far', code: surfaceHitCode(ground) }),
    far: device.createShaderModule({ label: 'Surface far', code: surfaceFarCode(ground, 'both') }),
    read: device.createShaderModule({ label: 'Surface read', code: surfaceReadCode(ground) }),
    sky: device.createShaderModule({ label: 'Surface sky', code: surfaceSkyCode() }),
    format: navigator.gpu.getPreferredCanvasFormat(),
  }), cause => ({ kind: 'pipeline', label: 'Surface', message: 'Could not open surface shader', cause } as const));
  if (!made.ok) return made;
  const { vertex, coarse, far, read, sky, format } = made.value;
  const pipes = await compiled([
    makePipeline(device, vertex, far, 'surfacePixel', format, false),
    makePipeline(device, vertex, read, 'readSurface', format, true),
    makePipeline(device, vertex, sky, 'surfacePixel', format, false),
    makePipeline(device, vertex, coarse, 'surfaceHit', format, false, 'Ground far'),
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
  private draws?: GroundDraws<GPURenderPipeline>;
  private soilNearKey?: string;
  private triNearKey?: string;
  waiting = false;
  drawnRows = 0;
  private readonly pages: SurfacePages;
  private readonly shade: ShadeBinding;
  get bytes() { return this.hits.bytes + this.pages.bytes + (this.triangles?.size ?? 0) + (this.paths?.size ?? 0) + (this.surrounding?.size ?? 0); }
  constructor(private readonly device: GPUDevice, private readonly ready: Ready, private readonly hits: ThingHits) { this.pages = new SurfacePages(device); this.shade = new ShadeBinding(device); }

  private tell(frame: Frame, error: AnswerFault | MatterFault | PipelineFault, address?: string) {
    this.report(frame, 'Surface ' + (address ? address + ' ' : '') + message(error));
    return false;
  }

  private report(frame: Frame, text: string) {
    const faults = frame.reading!.faults;
    if (!faults.includes(text)) {
      faults.push(text);
      this.reported.add(text);
    }
  }

  private request(key: string, entry: string, code: (ground: string) => string, wake: () => void): CachedNear {
    const cached = this.nearPipes.get(key);
    if (cached) return cached;
    if (!this.ready.ok) return 'pending';
    const { vertex, format, ground } = this.ready.value;
    const mod = attempt(() => this.device.createShaderModule({ label: key, code: code(ground) }),
      cause => ({ kind: 'pipeline', label: key, message: 'Could not open ' + key + '. ' + String(cause), cause } as const));
    if (!mod.ok) { this.nearPipes.set(key, mod.error); return mod.error; }
    this.nearPipes.set(key, 'pending');
    heard(makePipeline(this.device, vertex, mod.value, entry, format, false, key).then(res => {
      this.nearPipes.set(key, res.ok ? res.value : res.error);
      this.revision++;
      wake();
    }), 'Compiling ' + key);
    return 'pending';
  }

  private requestNear(target: Exclude<SurfaceTarget, 'both'>, families: ReadonlySet<string>, wake: () => void) {
    if (!families.size) return undefined;
    const key = 'Surface near ' + target + ':' + [...families].sort().join(',');
    this.request(key, 'surfacePixel', ground => surfaceNearCode(ground, families, target), wake);
    return key;
  }

  prepare(frame: Frame) {
    this.waiting = false;
    this.drawnRows = 0;
    this.ranges.length = 0;
    this.draws = undefined;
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
    if (surface.hits) {
      const triangles = new Set(patches.flatMap(patch => patch.points.map(point => FAMILIES[point.recipe.family]!.id)));
      this.draws = groundDraws(frame.scene.soil, this.patches.soil, triangles, program => {
        const { stage, family } = program, key = programName(program);
        const pipe = stage === 'soil' || stage === 'triangles'
          ? this.request(key, 'surfaceHit', ground => surfaceHitCode(ground, family, stage), () => surface.wake())
          : this.request(key, 'groundGeometry', ground => surfaceGeometryCode(ground, stage, family), () => surface.wake());
        if (pipe === 'pending') {
          this.waiting = true;
          this.report(frame, key + ' is compiling. Drawing far triangles.');
        } else if ('kind' in pipe) this.tell(frame, pipe);
        else return pipe;
      }, error => this.tell(frame, error));
    } else if (this.patches.soil.length > 0) {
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
    if (!surface.hits && minCellM < 0.25) {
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
    if (!this.draws) return failed({ kind: 'part-not-in-yet', what: 'ground hit draws' });
    const draw = (pass: GPURenderPassEncoder, contacts: GPUTextureView[] | 'geometry') =>
      Number(this.draw({ ...frame, pass, bindMatter: matterFor(pass) }, contacts));
    return this.hits.encode(step, preserve, surface.bands, draw, 'ground',
      this.draws.geometry.size ? pass => draw(pass, 'geometry') : undefined);
  }

  draw(frame: Frame, hit?: GPUTextureView[] | 'geometry') {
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
        ...hit === 'geometry' ? [this.pages.reliefBinding] : hit && soilOnly
          ? hit.map((resource, i) => ({ binding: 11 + i, resource })) : [],
        ...params ? [{ binding: 5, resource: { buffer: params } }] : [],
      ],
    });
    const paint = (pass: GPURenderPassEncoder, params?: GPUBuffer, bind = bindMatter): Result<void, MatterFault> => {
      const triangles = () => {
        let placed = 0;
        for (const { first, count } of this.ranges) {
          pass.draw(count, 1, first, first - placed);
          placed += count;
        }
      };
      if (params) {
        const pipeline = pipes[1];
        const bound = bind(pipeline, 1, surface.bands);
        if (!bound.ok) return bound;
        return attempt(() => {
          pass.setPipeline(pipeline);
          pass.setBindGroup(0, bindGroup(pipeline, false, params));
          if (hit !== 'geometry') this.shade.bind(pass, pipeline, 2, frame.standing);
          this.pages.draw(pass, true);
          triangles();
        }, deviceFault);
      }
      const farPipe = hit ? pipes[3] : pipes[0];
      const use = (pipeline: GPURenderPipeline, soilOnly: boolean) => {
        const bound = bind(pipeline, 1, surface.bands);
        if (!bound.ok) return bound;
        return attempt(() => {
          pass.setPipeline(pipeline);
          pass.setBindGroup(0, bindGroup(pipeline, soilOnly));
          if (hit !== 'geometry') this.shade.bind(pass, pipeline, 2, frame.standing);
        }, deviceFault);
      };
      if (hit) {
        const { geometry, shading, far } = this.draws!;
        for (const [pipe, runs] of hit === 'geometry' ? geometry : shading) {
          const bound = use(pipe, true);
          if (!bound.ok) return bound;
          const drawn = attempt(() => this.pages.drawSoil(pass, runs), deviceFault);
          if (!drawn.ok) return drawn;
        }
        if (hit === 'geometry') return succeeded(undefined);
        if (far.length) {
          const bound = use(farPipe, false);
          if (!bound.ok) return bound;
          const drawn = attempt(() => this.pages.drawSoil(pass, far), deviceFault);
          if (!drawn.ok) return drawn;
        }
      } else if (this.patches!.soil.length > 0) {
        if (this.patches!.soil.some(({ sky }) => sky.angles > 0)) {
          const skyPipe = pipes[2];
          const drawn = attempt(() => {
            pass.setPipeline(skyPipe);
            pass.setBindGroup(0, bindGroup(skyPipe, true));
            this.pages.drawSky(pass);
          }, deviceFault);
          if (!drawn.ok) return drawn;
        }
        const soilPipe = readyPipe(this.soilNearKey);
        const bound = use(soilPipe ?? farPipe, !!soilPipe);
        if (!bound.ok) return bound;
        const drawn = attempt(() => this.pages.drawSoil(pass), deviceFault);
        if (!drawn.ok) return drawn;
      }
      if (this.ranges.length > 0) {
        const programs = hit ? this.draws!.triangles : [readyPipe(this.triNearKey) ?? farPipe];
        for (const pipe of programs.length ? programs : [farPipe]) {
          const bound = use(pipe, false);
          if (!bound.ok) return bound;
          const drawn = attempt(triangles, deviceFault);
          if (!drawn.ok) return drawn;
        }
      }
      return succeeded(undefined);
    };
    const drawn = paint(pass);
    if (!drawn.ok) return this.tell(frame, drawn.error);
    if (hit !== 'geometry') surface.covered(this.patches!.covered);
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
