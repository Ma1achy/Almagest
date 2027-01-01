import { pageBoxes, pagesIn, runsIn, unboundedIn, walksIn } from '../../ground/strip-pages';
import type { PageRun } from '../../ground/draws';
import { cutToPass, GROUND_PIXELS_PER_PASS, PAGES_PER_PASS, type Strip, WALKS_PER_PASS } from '../../things/hits/strips';
import { heard } from '../../../../core/workers/spawn';
import { groundDraws, programName, type GroundDraws } from '../../ground/draws';
import type { SurfaceHitEncodeStep } from '../../picture/screen.gpu';
import type { Answer } from '../../../../universe/address/faces';
import { ThingHits } from '../../things/hits/pass.gpu';
import { GroundSky } from '../../ground/sky.gpu';
import { UnshadedGround } from '../../ground/unshaded/count.gpu';
import { SurfacePages } from './pages.gpu';
import { ShadeBinding } from '../../things/shade/binding.gpu';
import { attempt, failed, succeeded, unhandled, type Result } from '../../../../core/result';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import type { AnswerFault, Take, UniverseAsked } from '../../../../universe/address/faces';
import type { FlatFrame, Host, HostState } from '../../frame/hosts';
import type { Lease } from '../../gpu/lease.gpu';
import { renderPipeline, type PipelineFault } from '../../gpu/pipelines.gpu';
import { NEAR_M, type FlatView } from '../../debug-picture/view';
import { deviceFault, type MatterFault } from './binding.gpu';
import { surfaceFault, surfaceFaces, type SurfaceFaces, type SurfacePoint } from './answers';
import { SurfacePatches, type SurfaceRange } from './patches';
import { packTriangles, type PackedTriangles } from './triangles';
import { surfaceFarCode, surfaceGeometryCode, surfaceHitCode, surfaceNearCode, surfacePlainCode, surfaceReadCode, surfaceSkyCode, surfaceVertexCode, type SurfaceTarget } from './shader';
import { exposureForms } from '../../../simulate/matter/mixture';
import { FAMILIES } from '../../../simulate/matter/families/index';
import { sourcesOf } from '../../../simulate/matter/sections';
import type { MaterialRow } from '../../../../core/physics/matter/types';
import type { SurfaceRecipe } from '../../../simulate/matter/patterns';
import type { LitGround } from './sunlight';
import { PAINTED, lawCode, lawFor, lawText, seesLaws } from '../../ground/law';
import { bandsKey } from '../../picture/bands';
import { RELIEF_AT, SOIL_WORDS, TILE_AT } from './soil';
import type { LightPart } from './light-parts';
import type { GroundReadings, GroundStand, GroundWords } from '../../views/ground/readings.gpu';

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
type Ready = Result<{ faces: SurfaceFaces; vertex: GPUShaderModule; format: GPUTextureFormat; ground: string }, AnswerFault | PipelineFault>;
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

function makePipeline(device: GPUDevice, vertex: GPUShaderModule, fragment: GPUShaderModule, entryPoint: string, format: GPUTextureFormat, debug: boolean, label = entryPoint, raised = false) {
  return renderPipeline(device, label, {
    label, layout: 'auto', primitive: { topology: 'triangle-list' },
    vertex: { module: vertex, entryPoint: 'surfaceVertex', constants: { nearM: NEAR_M, raised: Number(raised) } },
    fragment: { module: fragment, entryPoint, targets: entryPoint === 'surfaceHit' || entryPoint === 'groundGeometry'
      ? [{ format: 'rgba32uint' }, { format: 'rgba32uint' }]
      : [{ format: debug ? 'rgba32float' : format,
      blend: debug ? undefined : { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } } }] },
    depthStencil: { format: 'depth32float', depthWriteEnabled: !debug, depthCompare: debug ? 'equal' : 'greater-equal' },
  });
}

async function prepareSurface(device: GPUDevice, take: Take, ground: string, universe?: UniverseAsked): Promise<Ready> {
  const faces = await surfaceFaces(take, universe);
  if (!faces.ok) return faces;
  const vertex = attempt(() => device.createShaderModule({ label: 'Surface vertex', code: surfaceVertexCode() }),
    cause => ({ kind: 'pipeline', label: 'Surface', message: 'Could not open surface shader', cause } as const));
  return vertex.ok ? succeeded({ faces: faces.value, vertex: vertex.value, format: navigator.gpu.getPreferredCanvasFormat(), ground }) : vertex;
}

const WHOLE = {
  far: { key: 'Surface far', entry: 'surfacePixel', code: surfaceFarCode },
  read: { key: 'Surface read', entry: 'readSurface', code: (ground: string, target: SurfaceTarget) => surfaceReadCode(ground, undefined, target) },
  coarse: { key: 'Ground far', entry: 'surfaceHit', code: (ground: string, target: SurfaceTarget, part?: LightPart) => surfaceHitCode(ground, undefined, target, undefined, part) },
} as const;

export async function openSurface(lease: Lease, take: Take, ground: string, universe?: UniverseAsked): Promise<Host<FlatFrame>> {
  return new SurfaceHost(lease.device, await prepareSurface(lease.device, take, ground, universe), await ThingHits.open(lease.device));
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
  private uploaded?: PackedTriangles;
  private patches?: SurfacePatches;
  private revision = 0;
  surfaceRevision = '';
  private ranges: SurfaceRange[] = [];
  private readonly reported = new Set<string>();
  private readonly nearPipes = new Map<string, CachedNear>();
  private draws?: GroundDraws<GPURenderPipeline>;
  private soilNearKey?: string;
  private triNearKey?: string;
  private pagesWait = false;
  private programsWait = false;
  get waiting(): boolean { return this.pagesWait || this.programsWait; }
  private skyComes = false;
  private handedOver = false;
  drawnRows = 0;
  private laid = { groundPages: 0, groundPagesUnbounded: 0, groundStripPagesUncut: 0, groundStripPages: 0, groundPieces: 0, groundPasses: 0 };
  get counts() { return this.laid; }
  private readonly pages: SurfacePages;
  private readonly sky: GroundSky;
  private readonly shade: ShadeBinding;
  private readings?: GroundReadings;
  private wake?: () => void;
  get bytes() { return this.counted.bytes + this.hits.bytes + this.sky.bytes + this.pages.bytes + (this.triangles?.size ?? 0) + (this.paths?.size ?? 0) + (this.surrounding?.size ?? 0); }
  constructor(private readonly device: GPUDevice, private readonly ready: Ready, private readonly hits: ThingHits) { this.pages = new SurfacePages(device); this.sky = new GroundSky(device); this.shade = new ShadeBinding(device); this.counted = new UnshadedGround(device); }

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

  private request(key: string, entry: string, code: (ground: string) => string, wake: () => void, raised = false): CachedNear {
    const cached = this.nearPipes.get(key);
    if (cached) {
      if (cached === 'pending') this.programsWait = true;
      return cached;
    }
    if (!this.ready.ok) return 'pending';
    // source: OURS, the browser reads a shader's text before it does anything else, 30 to 100 ms for the ground's, so a frame hands over one
    if (this.handedOver) { this.programsWait = true; return 'pending'; }
    this.handedOver = true;
    const { vertex, format, ground } = this.ready.value;
    const mod = attempt(() => this.device.createShaderModule({ label: key, code: code(ground) }),
      cause => ({ kind: 'pipeline', label: key, message: 'Could not open ' + key + '. ' + String(cause), cause } as const));
    if (!mod.ok) {
      this.nearPipes.set(key, mod.error);
      wake();
      return mod.error;
    }
    this.programsWait = true;
    this.nearPipes.set(key, 'pending');
    heard(makePipeline(this.device, vertex, mod.value, entry, format, entry === 'readSurface', key, raised).then(res => {
      this.nearPipes.set(key, res.ok ? res.value : res.error);
      this.revision++;
      wake();
    }), 'Compiling ' + key);
    return 'pending';
  }

  private whole(frame: Frame, name: keyof typeof WHOLE, target: SurfaceTarget) {
    const { key, entry, code } = WHOLE[name], part = name === 'coarse' ? this.part : undefined, label = key + ' ' + target + (part ? ', ' + part : '');
    const pipe = this.built(frame, label, entry, ground => code(ground, target, part)), refused = this.nearPipes.get(label);
    // source: OURS, the far program stands in for every other, so where the device refuses it the ground is drawn by the plainest law and the fault stays told
    return pipe ?? (name === 'coarse' && target === 'soil' && typeof refused === 'object' && 'kind' in refused ? this.built(frame, 'Ground plain soil', entry, surfacePlainCode) : undefined);
  }

  private built(frame: Frame, key: string, entry: string, code: (ground: string) => string): GPURenderPipeline | undefined {
    const pipe = this.request(key, entry, code, () => frame.surface!.wake());
    if (pipe === 'pending') { this.programsWait = true; return undefined; }
    if ('kind' in pipe) { this.tell(frame, pipe); return undefined; }
    return pipe;
  }

  private requestNear(target: SurfaceTarget, families: ReadonlySet<string>, wake: () => void) {
    if (!families.size) return undefined;
    const key = 'Surface near ' + target + ':' + [...families].sort().join(',');
    this.request(key, 'surfacePixel', ground => surfaceNearCode(ground, families, target), wake);
    return key;
  }

  state(): HostState {
    const { patches } = this;
    return { laid: [...patches?.soil.map(({ batch }) => batch.address) ?? [], ...patches?.lit ?? []], coming: [...patches?.coming ?? []], refused: [...this.reported],
      shaders: Object.fromEntries(Array.from(this.nearPipes, ([key, pipe]) => [key, pipe === 'pending' ? 'coming' : 'kind' in pipe ? { why: pipe.message } : 'ready'])),
      counts: { rows: this.drawnRows, batches: patches?.soil.length ?? 0 } };
  }

  prepare(frame: Frame) {
    this.pagesWait = this.programsWait = false;
    this.handedOver = false;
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
    this.wake = surface.wake;
    this.patches ??= new SurfacePatches(this.ready.value.faces, () => { this.revision++; surface.wake(); });
    const patches = this.patches.collect(frame, surface.bands, (address, error) => this.tell(frame, error, address));
    this.pagesWait = this.patches.waiting;
    if (!patches.length && !this.patches.soil.length) return false;
    const { device } = this;
    const limit = Math.min(device.limits.maxBufferSize, device.limits.maxStorageBufferBindingSize);
    const pages = this.pages.prepare(frame, this.patches.soil, limit);
    if (!pages.ok) return this.tell(frame, pages.error);
    this.drawnRows = pages.value;
    const { pixels, x, y } = this.counted.last;
    if (this.counted.fault) this.report(frame, 'Surface ' + this.counted.fault);
    if (pixels) this.report(frame, `Surface ${pixels} pixels name a page of the ground that gave them no light, the last at ${x} ${y}`);
    this.surfaceRevision = [patches.length ? reading.selectionId : '', this.revision, this.pages.revision, frame.scene.soil.count].join('/');
    this.inspect = material.inspect;
    if (surface.hits) {
      if (this.patches.soil.length) this.whole(frame, 'coarse', 'soil');
      if (patches.length) this.whole(frame, 'coarse', 'triangles');
      const triangles = new Set(patches.flatMap(patch => patch.points.map(point => FAMILIES[point.recipe.family]!.id)));
      this.draws = groundDraws(frame.scene.soil, this.patches.soil, triangles, program => {
        const { stage, family } = program, { part } = this, shades = stage === 'law' || stage === 'soil' || stage === 'triangles' || stage === 'distant soil';
        const key = programName(program) + (part && shades ? ', ' + part : '');
        if (stage === 'law') {
          const law = seesLaws(surface.bands) ? lawFor(program.law) : undefined;
          if (!law) return undefined;
          const text = lawText(law.id, () => surface.wake());
          const pipe = text && this.request((law.id === PAINTED ? 'Ground painted' + (part ? ', ' + part : '') : key) + ' ' + bandsKey(surface.bands), 'surfaceHit',
            ground => surfaceHitCode(ground, undefined, 'soil', lawCode(text, law, surface.bands), part), () => surface.wake(), true);
          if (!pipe || pipe === 'pending') { this.programsWait = true; return 'coming'; }
          if ('kind' in pipe) { this.tell(frame, pipe); return undefined; }
          return pipe;
        }
        const pipe = stage === 'soil' || stage === 'triangles'
          ? this.request(key, 'surfaceHit', ground => surfaceHitCode(ground, family, stage, undefined, part), () => surface.wake(), stage === 'soil')
          : stage === 'distant soil' ? this.request(key, 'surfaceHit', ground => surfaceHitCode(ground, undefined, 'soil', undefined, part), () => surface.wake(), true)
          : this.request(key, 'groundGeometry', ground => surfaceGeometryCode(ground, stage, family), () => surface.wake(), stage !== 'flat');
        if (pipe === 'pending') this.programsWait = true;
        else if ('kind' in pipe) this.tell(frame, pipe);
        else return pipe;
      }, error => this.tell(frame, error));
    } else if (this.patches.soil.length > 0) {
      this.soilNearKey = this.requestNear('soil', soilFamilies(this.patches.soil), () => surface.wake());
    }
    if (!patches.length) return true;
    const packed = packTriangles(patches, surface, material, limit);
    if (!packed.ok) return this.tell(frame, packed.error);
    const { triangles, paths, surrounding, count, ranges } = packed.value;
    const upload = (buffer: GPUBuffer | undefined, data: Float32Array<ArrayBuffer>, previous: Float32Array | undefined, label: string) => {
      const words = new Uint32Array(data.buffer);
      const last = previous && new Uint32Array(previous.buffer);
      if (buffer && last?.length === words.length && words.every((word, i) => word === last[i])) return buffer;
      if (!buffer || buffer.size < data.byteLength) {
        const next = device.createBuffer({ label, size: data.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
        buffer?.destroy();
        buffer = next;
      }
      device.queue.writeBuffer(buffer, 0, data);
      return buffer;
    };
    const previous = this.uploaded;
    this.uploaded = undefined;
    const sent = attempt(() => {
      this.triangles = upload(this.triangles, triangles, previous?.triangles, 'Surface triangles');
      this.paths = upload(this.paths, paths, previous?.paths, 'Surface paths');
      this.surrounding = upload(this.surrounding, surrounding, previous?.surrounding, 'Ground neighbours');
    }, deviceFault);
    if (!sent.ok) return this.tell(frame, sent.error);
    this.uploaded = packed.value;
    this.ranges = ranges;
    this.drawnRows += count;
    const minCellM = reading.choices.reduce((best, choice) => Math.min(best, choice.distanceM / Math.max(reading.eye.focalPx, 1)), Infinity);
    if (!surface.hits && minCellM < 0.25) {
      this.triNearKey = this.requestNear('triangles', patchFamilies(patches), () => surface.wake());
    }
    return true;
  }

  private part?: LightPart;
  showPart(part?: LightPart) {
    if (part === this.part) return;
    this.part = part;
    this.revision++;
    this.wake?.();
  }
  async openGround() {
    const { GroundReadings } = await import('../../views/ground/readings.gpu');
    return (this.readings ??= new GroundReadings(this.device)).open();
  }
  async readGround(): Promise<Answer<GroundWords>> {
    return this.readings?.ask(() => { this.revision++; this.wake?.(); }) ?? failed({ kind: 'part-not-in-yet', what: 'the reader of the ground' });
  }
  groundSeen?: { readonly identity: GPUTextureView; readonly sky: GPUTextureView };
  private readonly counted: UnshadedGround;
  get unshaded() { return { ...this.counted.last, behind: this.counted.behind }; }
  submitted() { this.readings?.submitted(); this.counted.submitted(() => this.wake?.()); }
  hitsAside() { this.readings?.setAside(); }

  private standNow({ scene: { soil, relief }, surface }: Frame): GroundStand | undefined {
    const lit = this.patches?.soil[0], view = surface?.view;
    if (!lit || !view) return undefined;
    const { floats, stride } = view.rows, at = lit.batch.frame * stride, metres = floats[at + 15]!, axis = (k: number): [number, number, number] => [floats[at + k]!, floats[at + k + 1]!, floats[at + k + 2]!];
    const [x, y, z] = view.eye(lit.batch.frame), sunM = lit.sky.lamps[0]?.disc.positionM;
    const tiles = Array.from({ length: soil.count }, (_, slot) => { const [face, level, i, j] = soil.words.subarray(slot * SOIL_WORDS + TILE_AT, slot * SOIL_WORDS + TILE_AT + 4); return { face: face!, level: level!, i: i!, j: j!, relief: soil.words[slot * SOIL_WORDS + RELIEF_AT] !== 0 }; });
    return { tiles, rows: { soil, relief }, eyeM: [x * metres, y * metres, z * metres], axes: [axis(8), axis(12), axis(16)], focalPx: floats[at + 11]!, ...sunM && { sunM: [sunM[0]!, sunM[1]!, sunM[2]!] } };
  }

  private inspect?: NonNullable<Frame['material']>['inspect'];
  holdsHits({ scene }: Frame): boolean { return scene.patches.count > 0; }

  private get lacks(): readonly string[] {
    const sky = this.skyComes ? ['the light of the sky on it, whose program is on its way'] : [];
    const programs = [...this.nearPipes].flatMap(([key, pipe]) => pipe === 'pending' ? [`program ${key}`] : []);
    return [...sky, ...this.pagesWait && this.patches?.unopened ? ['answers about its pages'] : [], ...!this.programsWait ? [] : programs.length ? programs : ['a program that is not begun yet']];
  }

  encodeSurfaceHits(frame: Frame, step: SurfaceHitEncodeStep, preserve = false): Answer<readonly string[]> {
    this.skyComes = false;
    const sent = this.encodeGround(frame, step, preserve);
    if (this.readings?.wanted) this.readings.tell(failed({ kind: 'part-not-in-yet', what: 'ground under this eye' }));
    return sent.ok ? succeeded(this.lacks) : sent;
  }

  private encodeGround(frame: Frame, step: SurfaceHitEncodeStep, preserve: boolean): Answer<void> {
    const { matterFor, surface, camera } = frame;
    if (!this.ready.ok || !surface || !matterFor || camera.width !== step.target.width || camera.height !== step.target.height)
      return failed({ kind: 'outside-law', law: 'ground hits', says: 'Bind surface matter and match the camera dimensions.' });
    if (!this.ranges.length && !this.patches?.soil.length) return succeeded(undefined);
    if (!this.draws) return failed({ kind: 'part-not-in-yet', what: 'ground hit draws' });
    const { shading, far, triangles } = this.draws;
    const soil = !!shading.size || !!far.length && !!this.whole(frame, 'coarse', 'soil');
    const other = !!this.ranges.length && (!!triangles.length || !!this.whole(frame, 'coarse', 'triangles'));
    if (!soil && !other) return succeeded(undefined);
    const seen = frame.points && pageBoxes(frame.scene.soil, frame.points.view, [step.target.width, step.target.height]);
    const draw = (pass: GPURenderPassEncoder, contacts: GPUTextureView[] | 'geometry', part: number, strip: Strip) =>
      Number(this.draw({ ...frame, pass, bindMatter: matterFor(pass) }, contacts, part, seen && (runs => runsIn(runs, seen, strip))));
    const geometries = [...this.draws.geometry.values()], shades = [...shading.values(), ...far.length ? [far] : []];
    const batches = frame.reading?.soil?.batches ?? [], pages = batches.reduce((sum, batch) => sum + batch.pages, 0);
    const laid = { groundPages: pages, groundPagesUnbounded: seen ? unboundedIn(batches, seen) : pages, groundStripPagesUncut: 0, groundStripPages: 0, groundPieces: 0, groundPasses: 0 };
    const parts = { geometry: this.draws.geometry.size, hits: shading.size + Number(far.length > 0) + (this.ranges.length ? Math.max(1, triangles.length) : 0),
      ...seen && { strips: (kind: 'geometry' | 'hits', part: number, whole: readonly Strip[]) => {
        const runs = kind === 'geometry' ? geometries[part]! : shades[part];
        if (!runs) return whole.map(strip => ({ ...strip, share: 1 }));
        const pieces = whole.flatMap(strip => cutToPass(strip, one => {
          const walks = walksIn(runs, seen, one);
          return Math.max(pagesIn(runs, seen, one) / PAGES_PER_PASS, kind === 'geometry' ? walks / WALKS_PER_PASS : Math.min(one.wide * one.rowCount, 2 * walks) / GROUND_PIXELS_PER_PASS);
        }));
        laid.groundPieces += pieces.length;
        laid.groundStripPagesUncut += whole.length * runs.reduce((sum, { pages }) => sum + pages, 0);
        laid.groundStripPages += pieces.reduce((sum, piece) => sum + pagesIn(runs, seen, piece), 0);
        return pieces;
      } } };
    const seenBy: GPUTextureView[] = [];
    const sent = this.hits.encode(step, preserve, surface.bands, draw, 'ground',
      this.draws.geometry.size ? (pass, part, strip) => draw(pass, 'geometry', part, strip) : undefined,
      (encoder, contacts) => {
        const { width, height } = step.target, seen = this.sky.view(width, height);
        const opened = this.sky.open(() => { this.revision++; surface.wake(); });
        this.skyComes = opened.ok && !opened.value;
        if (!opened.ok) this.tell(frame, opened.error);
        else if (opened.value) this.sky.encode(encoder, [{ binding: 0, resource: { buffer: frame.views! } }, { binding: 1, resource: { buffer: surface.vertices } },
          ...this.pages.bindings, this.pages.reliefBinding], [...contacts, seen], width, height);
        seenBy.push(...contacts, seen);
        return seen;
      }, undefined, parts);
    this.laid = { ...laid, groundPasses: this.hits.passes };
    const [, identity, sky] = seenBy;
    if (sent.ok && identity && sky) this.groundSeen = { identity, sky };
    if (sent.ok && seenBy[1] && !step.target.kind) this.counted.encode(step.encoder, seenBy[1], step.target.buffer, step.target.width, step.target.height);
    if (sent.ok && this.readings?.wanted && seenBy.length) {
      const stand = this.standNow(frame);
      if (stand) this.readings.encode(step.encoder, [{ binding: 0, resource: { buffer: frame.views! } }, { binding: 1, resource: { buffer: surface.vertices } }, ...this.pages.bindings, this.pages.reliefBinding], seenBy, step.target.buffer, step.target.width, step.target.height, stand);
    }
    return sent;
  }

  draw(frame: Frame, hit?: GPUTextureView[] | 'geometry', part?: number, touching: (runs: readonly PageRun[]) => readonly PageRun[] = runs => runs) {
    const { pass, views, surface, bindMatter } = frame;
    if (!this.ready.ok || !surface || !pass || !views || !bindMatter) return this.tell(frame, { kind: 'part-not-in-yet', what: 'surface bindings' });
    const readyPipe = (key: string | undefined) => {
      const entry = key ? this.nearPipes.get(key) : undefined;
      if (!entry || entry === 'pending') return undefined;
      if ('kind' in entry) {
        this.tell(frame, entry);
        return undefined;
      }
      return entry;
    };
    const bindGroup = (pipeline: GPURenderPipeline, soilOnly: boolean, params?: GPUBuffer, deferred = false) => this.device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: views } }, { binding: 1, resource: { buffer: surface.vertices } },
        ...soilOnly ? [] : [
          { binding: 4, resource: { buffer: this.triangles ?? this.pages.buffer } },
          { binding: 6, resource: { buffer: this.paths ?? this.pages.buffer } },
        ],
        { binding: 7, resource: { buffer: this.surrounding ?? this.pages.buffer } },
        ...this.pages.bindings,
        ...hit && deferred ? [this.pages.reliefBinding] : [],
        ...hit && hit !== 'geometry' && deferred ? hit.map((resource, i) => ({ binding: 11 + i, resource })) : [],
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
        for (const target of ['soil', 'triangles'] as const) {
          const soil = target === 'soil';
          if (!(soil ? this.patches!.soil : this.ranges).length) continue;
          const pipeline = this.whole(frame, 'read', target);
          if (!pipeline) continue;
          const bound = bind(pipeline, 1, surface.bands);
          if (!bound.ok) return bound;
          const drawn = attempt(() => {
            pass.setPipeline(pipeline);
            pass.setBindGroup(0, bindGroup(pipeline, soil, params));
            this.shade.bind(pass, pipeline, 2, frame.standing);
            if (soil) this.pages.draw(pass, true);
            else triangles();
          }, deviceFault);
          if (!drawn.ok) return drawn;
        }
        return succeeded(undefined);
      }
      const farPipe = (target: SurfaceTarget) => this.whole(frame, hit ? 'coarse' : 'far', target);
      const use = (pipeline: GPURenderPipeline, soilOnly: boolean, deferred = false) => {
        const bound = this.draws?.bare.has(pipeline) ? succeeded(undefined) : bind(pipeline, 1, surface.bands);
        if (!bound.ok) return bound;
        return attempt(() => {
          pass.setPipeline(pipeline);
          pass.setBindGroup(0, bindGroup(pipeline, soilOnly, undefined, deferred));
          if (hit !== 'geometry') this.shade.bind(pass, pipeline, 2, frame.standing);
        }, deviceFault);
      };
      let next = 0;
      const asked = () => part === undefined || next++ === part;
      if (hit) {
        const { geometry, shading, far } = this.draws!;
        for (const [pipe, runs] of hit === 'geometry' ? geometry : shading) {
          if (!asked()) continue;
          const bound = use(pipe, true, pipe !== this.draws!.laid);
          if (!bound.ok) return bound;
          const drawn = attempt(() => this.pages.drawSoil(pass, touching(runs)), deviceFault);
          if (!drawn.ok) return drawn;
        }
        if (hit === 'geometry') return succeeded(undefined);
        const pipe = far.length && asked() ? farPipe('soil') : undefined;
        if (pipe) {
          const bound = use(pipe, true, true);
          if (!bound.ok) return bound;
          const drawn = attempt(() => this.pages.drawSoil(pass, touching(far)), deviceFault);
          if (!drawn.ok) return drawn;
        }
      } else if (this.patches!.soil.length > 0) {
        if (this.patches!.soil.some(({ sky }) => sky.angles > 0)) {
          const skyPipe = this.built(frame, 'Surface sky', 'surfacePixel', surfaceSkyCode);
          if (skyPipe) { const drawn = attempt(() => {
            pass.setPipeline(skyPipe);
            pass.setBindGroup(0, bindGroup(skyPipe, true));
            this.pages.drawSky(pass);
          }, deviceFault);
          if (!drawn.ok) return drawn; }
        }
        const pipe = readyPipe(this.soilNearKey) ?? farPipe('soil');
        if (pipe) {
          const bound = use(pipe, true);
          if (!bound.ok) return bound;
          const drawn = attempt(() => this.pages.drawSoil(pass), deviceFault);
          if (!drawn.ok) return drawn;
        }
      }
      if (this.ranges.length > 0) {
        const near = hit ? this.draws!.triangles : [readyPipe(this.triNearKey)].filter(pipe => pipe !== undefined);
        for (const pipe of near.length ? near : [farPipe('triangles')]) {
          if (!asked() || !pipe) continue;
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
    this.sky.destroy();
    this.shade.destroy();
    this.readings?.destroy();
    this.counted.destroy();
    this.patches?.destroy();
    this.triangles?.destroy();
    this.paths?.destroy();
    this.surrounding?.destroy();
    this.nearPipes.clear();
  }
}
