/**
 * The volume march. Dust, gas, their scattered light and IR are read through
 * the sparse brick tree (volume/host.ts, VolumeSampler); unresolved
 * starlight from the stellar field (stellar-field.wgsl) at each sample, its
 * disc modulation read from a face-on star map filled once per system
 * version (stellar-source.wgsl). One march integrates both and records
 * transmittance for point stars.
 */
import { noteFault } from '../core/spawn';
import { DustShafts, SHAFT_CELLS, SHAFT_MOST } from './gpu/dust-shafts';
import { computePipeline } from './gpu/pipelines';
import { retire } from './gpu/retired';
import { cameraEye, cameraFrame, cameraRotationMatrix, jumped, type CameraState } from '../core/camera';
import { LUT_N, LUT_NA } from './physics/dust/gamer';
import { blueNoiseRanks } from './generated/blue-noise';
import gamerLutUrl from './physics/data/gamer-lut.r16f?url';
import gamerLutMeta from './physics/data/gamer-lut.json';
import { digest, gamerFormula } from './physics/dust/gamer-lut';
import { atOnce, inSlices } from './slices';
import { youngFaceSteps, youngSources, type YoungFace } from './volume/young-map';
import { LAYER_MAP, starLayerFace } from './physics/stellar-layers';
import { stellarPattern, NEAR_ROWS, STELLAR_PATTERN_FLOATS } from './stellar-volume';
import type { GalaxyStructureContext } from './subsystems/galaxy-field';
import { GpuClock, SUBMIT_BUDGET_MS, bandRows, marchGroups, marchPlan, type BandPart, type SubmitCut } from './gpu/submit-budget';
import { lightLayers, LAYER_PEAK_WORDS, LAYER_NEBULA_WORDS, LAYER_SPECTRA_WORDS, MAX_LIGHT_LAYERS } from './light-layers';
import { VtHost, type GalaxyBands, type VtSceneInput } from './volume/host';
import { deviceMemoryBudget } from './gpu/memory-budget';
import { FlowLibrary, FlowScene } from './volume/flow';
import { withFlow } from './volume/flow-wgsl';
import { withCarried } from './volume/carried-wgsl';
import { withStudy } from './study/study-wgsl';
import type { StudyId } from './study/index';
import type { StudyBuild, StudyKind } from './study/types';
import { unevenRows, UNEVEN_FLOATS, withUneven } from './volume/uneven-gpu';
import { ACC_BYTES, CLOSURE_DEFAULTS, closureOptions, ClosurePages, closurePipes, pieces, usable, type ClosurePipes, type Pieces } from './volume/closure';
import { FAR_SKY, FarSky, farSkyPipe } from './volume/far-sky';
import { ClosureShells, shellPipes, type Plane, type ShellPipes } from './volume/shells';
import { layerHeights } from './volume/layer-heights';
import { DustLayers, LAYER_EDGES, layerJitter, layerPipes, type LayerPipes, type LayerSettings } from './reconstruct/layers';
import { viewPose } from './reconstruct/motion';
import { raysAtRest, raysInMotion, slideOf, UNIT_RAYS } from './reconstruct/rays';
import { DV_HII_READS, DV_READS } from './volume/reads';

export const DV_N = 128;
export const DV_NZ = 64;
export const DV_LEVELS = 6;
/** Max 16x2 tiles per kernel-split stripe (778 * 4 * 24000 = 71.2 MiB < 128 MiB default WebGPU limit). */
const KS_MAX_TILES = 24000;
const KS_TILE_U32S = 778; // 1 tile_cls + 4 tile queues + 768 Tile-SoA m_cross[24] + 5 noise fade depths
const KS_PREP_WGSL = /* wgsl */`
struct KsWork {
  cnt: array<u32, 4>,
  num: array<u32, 4>,
  pad: array<u32, 8>,
  data: array<u32>,
}
@group(0) @binding(0) var<storage, read_write> ks: KsWork;
@group(0) @binding(1) var<storage, read_write> ind: array<u32, 16>;

var<workgroup> wg_cnt: array<vec4u, 64>;
var<workgroup> wg_off: array<vec4u, 64>;

// Deterministic 2D-ordered tile compaction: preserves exact 2D screen order
// across all four tile queues with zero global atomics.
@compute @workgroup_size(64)
fn prep_scan(@builtin(local_invocation_index) li: u32) {
  let n_tiles = ks.pad[0];
  let stride = ks.pad[1];
  let chunk = (n_tiles + 63u) / 64u;
  let lo = min(li * chunk, n_tiles);
  let hi = min(lo + chunk, n_tiles);
  var c = vec4u(0u);
  for (var i = lo; i < hi; i++) {
    let cls = ks.data[i];
    if (cls == 1u) { c.x += 1u; }
    else if (cls == 2u) { c.y += 1u; }
    else if (cls == 3u) { c.z += 1u; }
    else if (cls == 4u) { c.w += 1u; }
  }
  wg_cnt[li] = c;
  workgroupBarrier();
  if (li == 0u) {
    var acc = vec4u(0u);
    for (var k = 0u; k < 64u; k++) {
      wg_off[k] = acc;
      acc += wg_cnt[k];
    }
    ks.num[0] = acc.x; ks.num[1] = acc.y; ks.num[2] = acc.z; ks.num[3] = acc.w;
    for (var q = 0u; q < 4u; q++) {
      ind[4u * q + 0u] = ks.num[q];
      ind[4u * q + 1u] = 1u;
      ind[4u * q + 2u] = 1u;
      ind[4u * q + 3u] = 0u;
    }
  }
  workgroupBarrier();
  var off = wg_off[li];
  for (var i = lo; i < hi; i++) {
    let cls = ks.data[i];
    if (cls == 1u) { ks.data[stride + off.x] = i; off.x += 1u; }
    else if (cls == 2u) { ks.data[2u * stride + off.y] = i; off.y += 1u; }
    else if (cls == 3u) { ks.data[3u * stride + off.z] = i; off.z += 1u; }
    else if (cls == 4u) { ks.data[4u * stride + off.w] = i; off.w += 1u; }
  }
}
`;

/** The march's pixel kernels, in dispatch order after the tile classification. */
const KERNELS = { classify: 'ks_classify', tail: 'ks_tail', light: 'ks_light', dense1: 'ks_dense1', denseN: 'ks_denseN', prim: 'ks_prim' } as const;
type MarchKernels = Record<keyof typeof KERNELS, GPUComputePipeline>;
interface LayerSet {
  key: string;
  /** Packet emission, band spectra with opacities, and the dust's own light of every layer. */
  emit: GPUBuffer; peak: GPUBuffer; table: GPUTexture; regions: GPUTexture;
  /** tau and emission per layer. */
  out: GPUTexture;
  bg: GPUBindGroup | null;
}

function defaultKernelSplit(): boolean {
  if (typeof location === 'undefined') return true;
  return new URLSearchParams(location.search).get('kernelSplit') !== '0';
}
/** ?closure=1 or 0 sets closure pages; a JSON object sets their options. */
const closureQuery = () => closureOptions(typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('closure'));
/** Star map texels a side (stellar-source.wgsl SS_MAP). */
export const SS_MAP = 1024;
/** Catalogue slices of the spectra pass (stellar-spectra.wgsl SLICES). */
export const SPECTRA_SLICES = 32;
/**
 * Frames in the march's running mean (one Halton cycle). Each samples every
 * segment at a jittered point and the ray at a jittered point of its 2x2
 * pixel block, rotated per texel by blue noise; then the march holds.
 */
export const DV_ACC_FRAMES = 16;
/**
 * Still frames before the running mean starts. A drag that updates the
 * camera every second or third display frame then shows frame 0 every
 * frame, instead of alternating frame 0 with a two-frame mean (flicker).
 */
export const DV_ACC_DELAY = 3;
/** Radical inverse of i in base b (the Halton sequence's coordinate). */
export function halton(i: number, b: number): number {
  let f = 1;
  let r = 0;
  for (let n = i; n > 0; n = Math.floor(n / b)) {
    f /= b;
    r += f * (n % b);
  }
  return r;
}

/**
 * Frame point of accumulated frame j: (step, x, y) in [0, 1). The step
 * offset is Halton base 5, the position in the 2 x 2 pixel block bases 2
 * and 3 (dust-volume-jitter.wgsl rotates it per texel by blue noise).
 */
export function dvJitter(j: number): [number, number, number] {
  const i = (j % DV_ACC_FRAMES) + 1;
  return [halton(i, 5), halton(i, 2), halton(i, 3)];
}

export interface DustVolumeShaders {
  spectra: string;
  source: string;
  march: string;
  spatial: string;
  /** Closure pages (volume/closure.ts): what they append to the march, and their reader. */
  closureMarch: string;
  closureRead: string;
  /** Reader of the far sky (volume/far-sky.ts). */
  farSky: string;
  /** The depth shells inside a galaxy (volume/shells.ts). */
  shells: string;
  /** Rays marched in layers, appended to the march, and their average over frames (reconstruct/layers.ts). */
  layersMarch: string;
  layers: string;
  /** Which rays they take in motion (reconstruct/rays.ts). */
  layersRays: string;
  /** The rays that stop at a star system (body/front.wgsl), appended to the march. */
  front: string;
  /** Carried gas (volume/carried.wgsl), for the march of a scene that holds some. */
  carried: string;
  /** What every studied nebula's march needs (study/study-wgsl.ts). */
  study: string;
  /** The stored flow (volume/flow.wgsl), spliced into the march of a scene that holds one. */
  flow: string;
}

export class DustVolume {
  private device: GPUDevice | null = null;
  /**
   * Face-on star map (stellar-source.wgsl): the disc's in-plane modulation
   * over the galaxy box, SS_MAP texels a side, box-filtered mips.
   */
  private starMap: GPUTexture | null = null;
  /** Where the disc's stars stand over the same box (physics/stellar-layers.ts). */
  private starLayers: GPUTexture | null = null;
  private mapSampler: GPUSampler | null = null;
  /** The map must be refilled (its pattern or extent changed). */
  private mapDirty = true;
  /** The associations of each system (volume/young-map.ts), and the map they are laid on while it fills. */
  private young: Float32Array[] = []; private youngBuf: GPUBuffer | null = null;
  private youngStand: (Float32Array | undefined)[] = []; private tallBuf: GPUBuffer | null = null;
  private mapHalf = 0;
  private partialSums: GPUBuffer | null = null;
  private spectraMergePipe: GPUComputePipeline | null = null;
  private sourcePipes: { map: GPUComputePipeline; mip: GPUComputePipeline } | null = null;
  /** The star map of uneven discs (volume/uneven-gpu.ts): made when a scene first holds one. */
  private unevenPipe: GPUComputePipeline | null = null;
  private unevenBuild: Promise<void> | null = null;
  private unevenBuf: GPUBuffer | null = null;
  private sourceCode = '';
  private get unevenDiscs() {
    const all = this.pendingScene?.galaxies.filter(g => g.ctx.gas).slice(0, 4) ?? [];
    return all.some(g => g.ctx.uneven) ? all.map(g => g.ctx.uneven) : null;
  }
  /** False while an uneven disc's star map waits for its shader: the even one is not shown in its place. */
  private unevenReady(): boolean {
    if (!this.unevenDiscs || this.unevenPipe) return true;
    const dev = this.device!;
    this.unevenBuild ??= computePipeline(dev, 'uneven star_map', { layout: 'auto', compute: { module: dev.createShaderModule({ code: withUneven(this.sourceCode), label: 'uneven stellar source' }), entryPoint: 'star_map' } })
      .then(p => { this.unevenPipe = p; this.markInputsChanged(); this.onReady?.(); }, (e: unknown) => console.error('The star map of uneven discs did not compile.', e));
    return false;
  }
  private sourceBgs: { map: (uneven?: GPUComputePipeline) => GPUBindGroup; mips: GPUBindGroup[] } | null = null;
  private spectraLayout: GPUBindGroupLayout | null = null;
  private spectraBg: GPUBindGroup | null = null;
  private clipBuf: GPUBuffer | null = null;
  private sampler: GPUSampler | null = null;
  private tile: GPUTexture | null = null;
  private blue: GPUBuffer | null = null;
  /** The field is flat (unit) until the worker's bake arrives. */
  private tileReady = false;
  /** Exact per-band-prefix GAMER LUT upper bounds [all4, 1band, 2bands, 3bands]. */
  private gamerBounds: [number, number, number, number] | null = null;
  /** Band SEDs of the eight populations (peak[8..31]). */
  starPeak: GPUBuffer | null = null;
  private marchPipe: GPUComputePipeline | null = null;
  private ksPipes: {
    prepScan: GPUComputePipeline;
    classify: GPUComputePipeline; light: GPUComputePipeline; dense1: GPUComputePipeline;
    denseN: GPUComputePipeline; prim: GPUComputePipeline; tail: GPUComputePipeline;
  } | null = null;
  private ksBandLayout: GPUBindGroupLayout | null = null;
  private ksPrepBg: GPUBindGroup | null = null;
  private ksWorkBuf: GPUBuffer | null = null;
  private ksIndirectBuf: GPUBuffer | null = null;
  private ksStripeBufs = new Map<string, { buf: GPUBuffer; bg: GPUBindGroup }>();
  private ksStripeRows = 0;
  private ksMaxTiles = 0;
  /** Split the march by work (light / dense-no-prim / prim) via indirect dispatch. ON by default; ?kernelSplit=0 reverts to monolithic. */
  kernelSplit = defaultKernelSplit();
  private spatialPipe: GPUComputePipeline | null = null;
  /** The 3 x 3 tent publishes from mean into the raster's set. */
  private tentBg: GPUBindGroup | null = null;
  /** One march bind group per accumulated frame (its jitter and blend target). */
  private marchBgs: GPUBindGroup[] = [];
  /** First row of each row band (group 1 of the march). Band 0 starts at row 0. */
  private bandBufs: GPUBuffer[] = [];
  private bandBgs = new Map<number, GPUBindGroup>();
  private bandHeight = 0;
  private bandCount = 1;
  /** Submitted GPU work and the measured cost of a march pixel. */
  clock = new GpuClock();
  /** March groups planned by encode() but left for encodeGroup(): a caller that waits between submits. */
  private deferred: [number, number][][] = [];
  private deferredTs?: GPUComputePassTimestampWrites;
  /** The frame's first march, which carries the march timestamps. */
  private timedFrame = -1;
  /** The frame's last march, whose mean the raster shows. */
  private lastFrame = -1;
  /** Half-resolution pixels of one whole march (the timed one). */
  get timedPixels(): number {
    return this.halfW * this.halfH;
  }
  /** March pixels (and band) encoded into the frame's own submit, not cut away, since the last take. */
  private frameMarch: { pixels: number; band?: BandPart } = { pixels: 0 };
  takeFrameMarch(): { pixels: number; band?: BandPart } {
    const m = this.frameMarch;
    this.frameMarch = { pixels: 0 };
    return m;
  }
  private accBufs: GPUBuffer[] = [];
  /** The sparse brick tree the march reads dust, gas and their light through (group 1). */
  vt: VtHost | null = null;
  /** Stored flows of the scene (volume/flow.ts), from init on. */
  flows!: FlowScene;
  private get drawsFlows(): boolean { return this.flows?.drawn ?? false; }
  private flowCode = '';
  /** Kernels that read stored flows: compiled when a scene first holds one. */
  private flowPipes: { classify: GPUComputePipeline; prim: GPUComputePipeline; main: GPUComputePipeline } | null = null;
  private flowBuild: Promise<void> | null = null;
  /** Kernels for carried gas (volume/carried.ts): compiled when a scene first holds some. */
  private carriedPipes: { classify: GPUComputePipeline; prim: GPUComputePipeline; main: GPUComputePipeline; region: GPUComputePipeline } | null = null;
  private carriedBuild: Promise<void> | null = null;
  private get carries(): boolean { return this.carriedPipes !== null && !!this.vt?.carries; }
  private carriedCode = '';
  /** Kernels of a studied nebula by its kind: compiled when a scene first holds one. Until then the galaxy is drawn without it. */
  private studyPipes = new Map<StudyKind, { classify: GPUComputePipeline; prim: GPUComputePipeline; main: GPUComputePipeline }>();
  private studyBuilds = new Map<StudyKind, Promise<void>>();
  private studyCode = '';
  private get studyKernels() { const s = this.vt?.studied ? this.vt.study.build : null; return s ? this.studyPipes.get(s.kind) ?? null : null; }
  private wantedStudy: StudyId | null = null;
  get studyBuilt(): StudyBuild | null { return this.vt?.study.build ?? null; }
  /** The studied nebula of the scene, or none. */
  setStudy(id: StudyId | null): void { this.wantedStudy = id; this.vt?.study.set(id); this.prepareStudy().catch(this.studyFailed); }
  prepareStudy(): Promise<void> {
    const kind = this.vt?.study.build?.kind;
    if (!kind) return Promise.resolve();
    let made = this.studyBuilds.get(kind);
    if (!made) {
      this.studyBuilds.set(kind, made = (async () => {
        const dev = this.device!, module = dev.createShaderModule({ code: withStudy(this.marchCode, this.studyCode, kind), label: `dust march, studied nebula (${kind})` });
        const pipe = (entryPoint: string, last: GPUBindGroupLayout) => computePipeline(dev, entryPoint, {
          layout: dev.createPipelineLayout({ bindGroupLayouts: [this.marchLayout!, this.vt!.layout, last] }), compute: { module, entryPoint } });
        const [classify, prim, main] = await Promise.all([pipe('ks_classify', this.ksBandLayout!), pipe('ks_prim', this.ksBandLayout!), pipe('main', this.bandLayout!)]);
        this.studyPipes.set(kind, { classify, prim, main });
        this.lastMarch = ''; this.accFrames = 0;
        for (const k of this.kept.values()) k.key = '';
        globalThis.dispatchEvent?.(new Event('almagest:vt-ready'));
        this.onReady?.();
      })());
    }
    return made;
  }
  private readonly studyFailed = (e: unknown) => noteFault('The march for a studied nebula did not compile; the galaxy is drawn without it.', e instanceof Error ? e.stack ?? e.message : String(e));
  private marchCode = '';
  private marchLayout: GPUBindGroupLayout | null = null;
  private bandLayout: GPUBindGroupLayout | null = null;
  private layersLayout: GPUBindGroupLayout | null = null;
  /** Reprojection depth of this frame's march (reconstruction contract; not accumulated). */
  depth: GPUTexture | null = null;
  private frontPipe: GPUComputePipeline | null = null;
  private front: { out: GPUTexture; bg: GPUBindGroup; band: GPUBuffer; bandBg: GPUBindGroup } | null = null;
  private frontCode = '';
  private hiddenKey = '0,0,0,0,0,0,0,0';
  /** The eye's starlight table must be made before the next march dispatch (the camera, bands or tree may have changed). */
  private lightDirty = true;
  /**
   * The H II regions' light on the dust round them (dust-volume-march.wgsl region_froxel): `cells` across the picture, `slices` in log
   * distance; `tile`: half-resolution texels a cell.
   */
  regionCells = { cells: 48, slices: 128, tile: 16 };
  private regionTex: GPUTexture | null = null;
  private regionLayout: GPUBindGroupLayout | null = null;
  private regionPipe: GPUComputePipeline | null = null;
  private regionBg: GPUBindGroup | null = null;
  /** The table the march bind groups hold. */
  private lightBound: GPUTexture | null = null;
  /** Counts deposits: the populations' band light changed. */
  private deposits = 0;
  private eye: [number, number, number] = [0, 0, 0];
  /** The camera origin the march's points are relative to (cameraFrame). */
  private origin: [number, number, number] = [0, 0, 0];
  private velocity: [number, number, number] = [0, 0, 0];
  private seen = false;
  private obsNow: Float32Array | null = null;
  private volNow: Float32Array | null = null;
  private pendingScene: VtSceneInput | null = null;
  /** Telemetry runs: count spans, samples and step caps (VT_FLAG_COUNT). */
  vtCount = typeof location !== 'undefined' && new URLSearchParams(location.search).get('vtCount') === '1';
  /** Pages a moving distant camera reads instead of marching. With `on` false the planes and the march are as without them. */
  closure = { ...CLOSURE_DEFAULTS, ...closureQuery() };
  private pages: ClosurePages | ClosureShells | null = null;
  /** Where the camera that uses pages is: they are allocated when it is first seen there at this size, and only one kind is kept. */
  private wantPages: '' | 'distant' | 'inside' = '';
  private closurePipes: ClosurePipes | null = null;
  private closureCode = { march: '', read: '', shells: '' };
  private closureFillBg: GPUBindGroup | null = null;
  private closureNearBg: GPUBindGroup | null = null;
  private closureKey = '';
  private camera: CameraState | null = null;
  /** The raster shows planes read from a page until the still camera's mean is whole. */
  private paged = false;
  /** The galaxy round a camera near a star, planet or hole, kept by direction (volume/far-sky.ts). Off: nothing of it is made. */
  readonly farSky = { ...FAR_SKY };
  /** Keep the far sky for rays that a hole bends, whether or not the view is drawn from it. */
  bentRays = false;
  /** What a bent ray reads the galaxy from; null until it is kept. */
  get bentSky(): FarSky | null { return this.bentRays ? this.sky : null; }
  private sky: FarSky | null = null;
  private skyPipe: GPUComputePipeline | null = null;
  private skyAsked?: Promise<void>;
  private skyCode = '';
  /** The table and planes the store is bound to. */
  private skyBound: unknown[] = [];
  get farSkyStats() { return this.sky && { ...this.sky.stats, pending: this.sky.pending, bytes: this.sky.bytes }; }
  get closureStats() { return this.pages && { ...this.pages.stats, bytes: this.pages.bytes }; }
  /**
   * The raster reads `half`, or with pages the planes `publish` copies it to. The first tent writes the one-sample mean
   * there directly. Phase one consumes it and writes `mean`. Later phases
   * read `mean` and write `half` before saving the updated mean.
   */
  private half: Plane[] = [];
  private mean: Plane[] = [];
  /**
   * With supplementary filters every layer publishes into `half` over levels
   * deposited with its own emission. Each layer (the display pass is -1)
   * keeps a copy of its mean, the march key and the phases it holds.
   */
  private kept = new Map<number, { key: string; frames: number; tex: GPUTexture[] }>();
  /** Layers whose copy the shared march just wrote: good for one read, whatever the tree did since. */
  private fresh = new Set<number>();
  /** Kernels of the march that carries several layers, by layer count ('wait' while they compile). */
  private layerPipes = new Map<string, 'wait' | MarchKernels>();
  /** One slot per layer for what the shared march reads and writes apart from the display's own march. */
  private layerSet: LayerSet | null = null;
  private obsBuffer: GPUBuffer | null = null;
  /** Frames in the running mean since the march inputs last changed. */
  private accFrames = 0;
  /** Display frames since the march inputs last changed. */
  private stillFrames = 0;
  /**
   * After pages: share of the mean of n + 1 still samples in the picture, the rest is the page's. Where the mix errs least
   * against the settled still, the smallest of three views (tools/closure-cache/stop.js, share.mjs).
   */
  settle: readonly number[] = [0.32, 0.57, 0.74, 0.8, 0.86, 0.89, 0.93, 0.93, 0.94, 0.95, 0.96, 0.97, 0.98, 0.98, 0.99];
  /** Readback captures and snapshots run every accumulated frame in one frame. */
  converge = false;
  /**
   * For a stage that averages over frames (docs/reconstruction.md): every march of a moving view takes the next jitter point, and a stopped
   * one goes on from there, so its mean is over the same sixteen; all with this dust filter, so that stopping changes nothing. 0: off.
   */
  wander = 0;
  private wandered = 0;
  private phase = 0;
  /** Samples in the picture's dust, of DV_ACC_FRAMES, and how often that number started again. */
  get samples(): number { return this.enabled ? this.accFrames : DV_ACC_FRAMES; }
  starts = 0;
  private nextPhase(): void {
    if (!this.wander && !this.wandered && !this.phase) return;
    this.phase = this.wander ? (this.phase + 1) % DV_ACC_FRAMES : 0;
    this.accBufs.forEach((b, j) => {
      this.device!.queue.writeBuffer(b, 0, Float32Array.of(...dvJitter(j + this.phase)));
      if (this.wander !== this.wandered) this.device!.queue.writeBuffer(b, 16, Float32Array.of(this.wander || (j === 0 ? 0.12 : 0.03)));
    });
    this.wandered = this.wander;
  }
  /** A per-filter (uncached) march ran since the last cached one. */
  private filtered = false;
  private halfW = 0;
  /** Since the last frame, endless for a picture that follows none (renderer.ts frameSeconds). */
  frameSeconds = Infinity;
  private ahead: [number, number, number] = [0, 0, -1];
  /** Angle from the middle of the frame to its corners, for `pix` between two march pixels. */
  private corner(pix: number) { return Math.atan(0.5 * pix * Math.hypot(this.halfW, this.halfH)); }
  private halfH = 0;
  dustEmit: GPUBuffer | null = null;
  private emitCap = 0;
  /** DustClip: levels (lv, cfg) then the stellar pattern. */
  private stellarModels: Float32Array[]=[]; private starCount=1; private readonly clipF32 = new Float32Array(28 + STELLAR_PATTERN_FLOATS);
  private armContext?: GalaxyStructureContext;
  private pattern = stellarPattern();
  /** What the near stars leave to the field (subsystems/near-groups.ts), and 1 / their reach. */
  near: Float32Array = new Float32Array(4 * NEAR_ROWS);
  nearReach = 0;
  /** What the near stars over 100 Myr take from the glow, for the display's table and each filter layer's; and what they were made for. */
  nearDrawn: Float32Array[] = [];
  nearKey = '';
  private drawnBuf?: GPUBuffer;
  private spectraPipe?: GPUComputePipeline;
  enabled = false;
  // Deposit cache: the levels are rebuilt only when an input changes (the
  // clipmap placement, the volumetric and observation uniforms the deposit
  // reads, the packet buffers or the active count); otherwise the frame
  // just marches, and a frame with nothing new reuses the march too.
  private dataVersion = 0;
  /** What the deposit reads from the volumetric and observation uniforms. */
  private depKeyIn = '';
  /** Everything the march reads from them (camera, screen, source area, phase). */
  private marchKeyIn = '';
  private lodCopy = new Float32Array(0);
  private lodCount = -1;
  /** The band table the cull's packet emission comes from. */
  lutKey: unknown = '';
  private lastDeposit = '';
  private lastMarch = '';
  /** Packet or residual buffers were written, or LOD children spawned. */
  markInputsChanged(): void {
    this.dataVersion++;
  }
  /**
   * The LOD weights were rewritten. A new pose recomputes them all, though
   * most poses change none, so the deposit is redone only when one differs.
   */
  noteLodWeights(w: Float32Array, n: number) {
    if (this.lodCopy.length < n) {
      // A newly zeroed slot can still hold a nonzero weight on the GPU.
      const grown = new Float32Array(Math.max(n, this.lodCopy.length * 2));
      grown.set(this.lodCopy);
      this.lodCopy = grown;
    }
    const common = Math.max(0, Math.min(n, this.lodCount));
    // Population normalization can change the entire catalogue between
    // two moving cuts. Mirror exactly the contiguous span we will upload.
    // New slots need a write even if the old shadow already has their value.
    const prev = this.lodCopy;
    let first = 0, end = 0;
    while (first < common && Object.is(prev[first], w[first])) first++;
    if (first < n) {
      end = n;
      if (n === common) {
        while (end > first + 1 && Object.is(prev[end - 1], w[end - 1])) end--;
      }
      prev.set(w.subarray(first, end), first);
    }
    if (n !== this.lodCount || first < end) this.dataVersion++;
    this.lodCount = n;
    return { first, end };
  }
  /**
   * The frame's volumetric uniform and observation floats. The deposit is per
   * unit source area, including the illumination reduction. Only the march
   * multiplies by flux_cfg.y. The extinction cascade-1 centre drifts
   * by a fraction of a voxel as the camera orbits (cameraFrame's origin);
   * the shadows the deposit samples change by the resampling only, so a
   * drift under a quarter voxel does not redo the deposit.
   * True when the camera is the first to use closure pages: the raster must bind again.
   */
  noteInputs(vol: Float32Array | null, obs: Float32Array, optics: Float32Array, eye: readonly number[], camera: CameraState | null = null): boolean {
    this.camera = camera;
    const kind = this.closure.on && camera && usable(camera, this.closure) ? cameraFrame(camera).shift === 0 ? 'inside' : 'distant' : '';
    const first = kind !== '' && kind !== this.wantPages && this.pagesReady(kind);
    if (first) this.wantPages = kind;
    this.obsNow = obs;
    this.volNow = vol;
    const counts = new Uint32Array(obs.buffer, obs.byteOffset + 240, 4);
    const j = (a: Float32Array) => Array.prototype.join.call(a);
    // Deposit: enable dust (31), supplementary LUT (27), k(lambda) and the
    // provenance filter (36..39), active count, mode and debug word.
    let dep = `${obs[71]}|${obs[27]},${obs[31]}|${j(obs.subarray(36, 40))}|${counts[2]},${counts[3]}`;
    // Not the exposure (reserved0.w) or the noise seed (counts.y).
    // 64 to 74: what f32 loses of the origin and axes. Without them a turn of less than 6e-8 rad keeps the old picture's dust.
    this.marchKeyIn = `${vol ? j(vol) : ''}|${j(obs.subarray(0, 32))}|${obs[48]},${obs[49]},${obs[50]}|${j(obs.subarray(64, 67))},${j(obs.subarray(68, 71))},${j(obs.subarray(72, 75))}`;
    // Detection uses range and the fixed instrument, independent of
    // orientation, subpixel phase, the live meter and detector noise.
    dep += `|${eye}|${obs[28]},${obs[29]},${obs[49]},${optics[1]}|${j(optics.subarray(16,28))}`;
    this.depKeyIn = dep;
    return first;
  }

  /** The pages' pipelines, asked for by the first camera that could use them, after the march's own. */
  private pagesReady(kind: 'distant' | 'inside'): boolean {
    const there = () => { globalThis.dispatchEvent?.(new Event('almagest:vt-ready')); this.onReady?.(); };
    if (kind === 'inside') {
      if (this.shellPipes) return true;
      if (this.ksPipes && this.vt) this.shellsAsked ??= shellPipes(this.device!, this.closureCode.shells, this.closure)
        .then(p => { this.shellPipes = p; there(); }, (e: unknown) => console.error('The depth shells did not compile; every camera inside a galaxy marches.', e));
      return false;
    }
    if (this.closurePipes) return true;
    if (this.ksPipes && this.vt) this.pagesAsked ??= closurePipes(this.device!, { code: this.closureCode.march, readCode: this.closureCode.read, marchLayout: this.marchLayout!, vtLayout: this.vt.layout })
      .then(p => { this.closurePipes = p; there(); }, (e: unknown) => console.error('The pages of the dust march did not compile; every camera marches.', e));
    return false;
  }
  private pagesAsked?: Promise<void>;
  private shellsAsked?: Promise<void>;
  private shellPipes: ShellPipes | null = null;

  init(
    device: GPUDevice,
    shaders: DustVolumeShaders,
  ): Promise<unknown>[] {
    this.device = device;
    this.starPeak = device.createBuffer({ label: 'star light', size: 4 * LAYER_PEAK_WORDS, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
    this.drawnBuf = device.createBuffer({ label: 'light in near stars', size: 512 * MAX_LIGHT_LAYERS, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
    this.clipBuf = device.createBuffer({ label: 'clip', size: 4*this.clipF32.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.sampler = device.createSampler({
      magFilter: 'linear', minFilter: 'linear',
      addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge', addressModeW: 'clamp-to-edge',
    });
    const C = GPUShaderStage.COMPUTE;
    const buf = (binding: number, type: GPUBufferBindingType): GPUBindGroupLayoutEntry => ({ binding, visibility: C, buffer: { type } });
    this.spectraLayout = device.createBindGroupLayout({ label: 'stellar spectra', entries: [
      buf(0, 'uniform'), buf(1, 'uniform'), buf(3, 'read-only-storage'), buf(5, 'read-only-storage'),
      buf(6, 'storage'), buf(11, 'storage'), buf(12, 'storage'),
    ] });
    const spectraModule = device.createShaderModule({ code: shaders.spectra, label: 'stellar spectra' });
    const spectraPipes = device.createPipelineLayout({ bindGroupLayouts: [this.spectraLayout] });
    const spectraPipe = (entryPoint: string) => computePipeline(device, entryPoint, { layout: spectraPipes, compute: { module: spectraModule, entryPoint } });
    this.partialSums = device.createBuffer({ label: 'spectra sums', size: 4 * SPECTRA_SLICES * 10 * 16, usage: GPUBufferUsage.STORAGE });
    // The star map (stellar-source.wgsl).
    const mips = Math.log2(SS_MAP) + 1;
    this.starMap = this.makeStarMap(1);
    this.starLayers = device.createTexture({ label: 'star layers', size: [LAYER_MAP, LAYER_MAP, 4], format: 'rgba16float',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    this.mapSampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear',
      addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
    const src = device.createShaderModule({ code: shaders.source, label: 'stellar source' });
    const sp = (entryPoint: string) => computePipeline(device, entryPoint, { layout: 'auto', compute: { module: src, entryPoint } });
    const level = (m: number) => this.starMap!.createView({ baseMipLevel: m, mipLevelCount: 1 });
    const sourceBgs = (pipes: NonNullable<typeof this.sourcePipes>): typeof this.sourceBgs => ({
      map: (uneven) => {
        const size = this.starCount * SS_MAP * SS_MAP * 8;
        if (this.youngBuf?.size !== size) {
          retire(device, this.youngBuf);
          this.youngBuf = device.createBuffer({ label: 'associations', size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
        }
        if (this.tallBuf?.size !== 2 * size) {
          retire(device, this.tallBuf);
          this.tallBuf = device.createBuffer({ label: 'heights of associations', size: 2 * size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
        }
        for (let i = 0; i < this.starCount; i++) {
          const face = this.faces!.list[i]!;
          device.queue.writeBuffer(this.youngBuf, i * SS_MAP * SS_MAP * 8, face.light);
          device.queue.writeBuffer(this.tallBuf, i * SS_MAP * SS_MAP * 16, face.tall);
        }
        const systems = this.pendingScene?.galaxies.filter(g => g.ctx.gas) ?? [];
        for (let i = 0; i < this.starCount; i++) device.queue.writeTexture({ texture: this.starLayers!, origin: [0, 0, i] },
          starLayerFace(systems[i]?.ctx ?? this.armContext, this.ownBoxes ? 8 : this.mapHalf), { bytesPerRow: LAYER_MAP * 8 }, [LAYER_MAP, LAYER_MAP]);
        const rows: GPUBindGroupEntry[] = [];
        if (uneven) {
          const discs = this.unevenDiscs!;
          this.unevenBuf ??= device.createBuffer({ label: 'uneven discs', size: 4 * 4 * UNEVEN_FLOATS, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
          discs.forEach((t, i) => device.queue.writeBuffer(this.unevenBuf!, i * 4 * UNEVEN_FLOATS, unevenRows(t)));
          rows.push({ binding: 6, resource: { buffer: this.unevenBuf } });
        }
        return device.createBindGroup({ layout: (uneven ?? pipes.map).getBindGroupLayout(0), entries: [...rows,
          { binding: 0, resource: { buffer: this.clipBuf! } }, { binding: 2, resource: { buffer: this.youngBuf } }, { binding: 5, resource: { buffer: this.tallBuf } }, { binding: 3, resource: level(0) }] });
      },
      mips: Array.from({ length: mips - 1 }, (_, m) => device.createBindGroup({ layout: pipes.mip.getBindGroupLayout(0), entries: [
        { binding: 3, resource: level(m + 1) }, { binding: 4, resource: level(m) }] })),
    });
    this.sourceBgsOf = sourceBgs;
    const made = [
      spectraPipe('spectra').then(p => { this.spectraPipe = p; }), spectraPipe('spectra_merge').then(p => { this.spectraMergePipe = p; }),
      Promise.all([sp('star_map'), sp('star_mip')]).then(([map, mip]) => { this.sourcePipes = { map, mip }; if (!this.gone) this.sourceBgs = sourceBgs(this.sourcePipes); }),
      computePipeline(device, 'dust tent', { layout: 'auto', compute: { module: device.createShaderModule({ code: shaders.spatial, label: 'dust tent' }), entryPoint: 'main' } }).then(p => { this.spatialPipe = p; }),
    ];
    this.marchCode = shaders.march;
    this.sourceCode = shaders.source;
    this.layersCode = { march: `${shaders.march}\n${shaders.layersMarch}`, average: shaders.layers, rays: shaders.layersRays };
    this.frontCode = shaders.front;
    this.flowCode = shaders.flow;
    this.carriedCode = shaders.carried;
    this.studyCode = shaders.study;
    this.flows = new FlowScene(new FlowLibrary(device, deviceMemoryBudget().mobile ? 1 : 0));
    this.skyCode = shaders.farSky;
    this.closureCode = { march: `${shaders.march}\n${shaders.closureMarch}`, read: shaders.closureRead, shells: shaders.shells };
    const tex = (binding: number, sampleType: GPUTextureSampleType, viewDimension: GPUTextureViewDimension): GPUBindGroupLayoutEntry =>
      ({ binding, visibility: C, texture: { sampleType, viewDimension } });
    const store = (binding: number): GPUBindGroupLayoutEntry =>
      ({ binding, visibility: C, storageTexture: { access: 'write-only', format: 'rgba32float', viewDimension: '2d' } });
    const marchEntries: GPUBindGroupLayoutEntry[] = [
      buf(0, 'uniform'), buf(1, 'uniform'),
      { binding: 9, visibility: C, sampler: { type: 'filtering' } },
      buf(6, 'read-only-storage'), buf(10, 'read-only-storage'),
      store(12), store(13), store(14),
      tex(20, 'float', '2d-array'), tex(33, 'float', '2d-array'), { binding: 21, visibility: C, sampler: { type: 'filtering' } },
      buf(26, 'uniform'),
      tex(27, 'unfilterable-float', '2d-array'),
      store(30), buf(31, 'uniform'),
      tex(32, 'float', '3d'), tex(34, 'float', '3d'),
    ];
    this.marchLayout = device.createBindGroupLayout({ label: 'dust march', entries: marchEntries });
    this.layersLayout = device.createBindGroupLayout({ label: 'dust march, layers', entries: marchEntries.map(e => e.binding === 14
      ? { ...e, storageTexture: { ...e.storageTexture!, viewDimension: '2d-array' } } : e) });
    this.averageLayout = device.createBindGroupLayout({ label: 'dust march, average by layers', entries: marchEntries.map(e => e.binding === 30
      ? { ...e, storageTexture: { ...e.storageTexture!, format: 'rgba32uint' } } : e) });
    this.regionLayout = device.createBindGroupLayout({ label: 'region froxel', entries: [
      buf(0, 'uniform'), buf(10, 'read-only-storage'), buf(26, 'uniform'), { binding: 9, visibility: C, sampler: { type: 'filtering' } }, tex(32, 'float', '3d'),
      { binding: 35, visibility: C, storageTexture: { access: 'write-only', format: 'rgba16float', viewDimension: '3d' } },
    ] });
    this.unitLayout = device.createBindGroupLayout({ label: 'dust march, units', entries: [buf(0, 'uniform'), buf(1, 'read-only-storage')] });
    this.bandLayout = device.createBindGroupLayout({ label: 'dust march band', entries: [buf(0, 'uniform')] });
    this.ksBandLayout = device.createBindGroupLayout({ label: 'dust march ks band', entries: [buf(0, 'uniform'), buf(1, 'storage')] });
    for (let j = 0; j < DV_ACC_FRAMES; j++) {
      const b = device.createBuffer({ label: 'dust jitter', size: ACC_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      // cfg: the field filter as a fraction of the step (an eighth on the
      // resolved first frame, a thirty-third on averaged frames); step scale 1;
      // how often a step's dust is read.
      device.queue.writeBuffer(b, 0, Float32Array.of(...dvJitter(j), 1 / (j + 1), j === 0 ? 0.12 : 0.03, 1, ...DV_READS));
      this.accBufs.push(b);
    }
    this.ensureHalf(64, 64);
    // GAMER filter LUT (physics/dust/gamer.ts): ln(G / M) over (|z_r|, sigma_u, alpha).
    this.tile = device.createTexture({
      label: 'dust noise table',
      size: [LUT_N, LUT_N, LUT_NA], dimension: '3d', format: 'r16float', mipLevelCount: 1,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    // Blue-noise ranks that rotate the march's step offset per texel
    // (dv_jitter). A uniform: the march has no sampled-texture slot left.
    const ranks = blueNoiseRanks();
    this.blue = device.createBuffer({ label: 'blue noise', size: ranks.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(this.blue, 0, ranks);
    // Baked at build time (tools/gamer-lut.ts), 128 KiB. Until it arrives the
    // field is flat (unit mean), which is the right image for that moment.
    if (gamerLutMeta.formula !== gamerFormula()) throw Error('gamer-lut.r16f was baked from another formula than gamer.ts holds: run tools/gamer-lut.ts');
    void fetch(gamerLutUrl).then(r => r.arrayBuffer()).then(buf => {
      if (this.gone) return;
      if (gamerLutMeta.table !== digest(new Uint8Array(buf))) throw Error('gamer-lut.r16f is not the table gamer-lut.json describes: run tools/gamer-lut.ts');
      const u16 = new Uint16Array(buf);
      device.queue.writeTexture({ texture: this.tile! }, u16, { bytesPerRow: LUT_N * 2, rowsPerImage: LUT_N }, [LUT_N, LUT_N, LUT_NA]);
      const slice = LUT_N * LUT_N;
      const logs = [0, 0, 0, 0];
      for (let b = 0; b < LUT_NA; b++) {
        let hi = 0;
        for (let i = 0; i < slice; i++) {
          const h = u16[b * slice + i]!, e = (h >> 10) & 31, m = h & 1023;
          const v = (h >= 32768 ? -1 : 1) * (e === 0 ? m * 2 ** -24 : (1024 + m) * 2 ** (e - 25));
          if (Number.isFinite(v) && v > hi) hi = v;
        }
        logs[b] = hi;
      }
      const p1 = Math.exp(logs[0]!) * 1.0002;
      const p2 = Math.exp(logs[0]! + logs[1]!) * 1.0002;
      const p3 = Math.exp(logs[0]! + logs[1]! + logs[2]!) * 1.0002;
      const p4 = Math.exp(logs[0]! + logs[1]! + logs[2]! + logs[3]!) * 1.0002;
      this.gamerBounds = [p4, p1, p2, p3];
      this.vt?.setGamerBounds(this.gamerBounds);
      this.tileReady = true;
      // Redraw on arrival: an idle on-demand view would otherwise keep the flat field.
      (globalThis as { __dustFieldReady?: boolean }).__dustFieldReady = true;
      globalThis.dispatchEvent?.(new Event('almagest:dust-field-ready'));
      this.onReady?.();
    }).catch(e => console.error('Dust noise table not loaded, dust stays flat:', e));
    return made;
  }

  /**
   * Compile the two kernels (and the undivided march) that read stored flows. Every
   * other kernel, and every scene without a flow, keeps the shaders it had.
   */
  prepareFlows(): Promise<void> {
    if (!this.flows.active || !this.vt) return this.flowBuild ?? Promise.resolve();
    return this.flowBuild ??= (async () => {
      const dev = this.device!, module = dev.createShaderModule({ code: withFlow(this.marchCode, this.flowCode), label: 'dust march, stored flows' });
      const pipe = (entryPoint: string, last: GPUBindGroupLayout) => computePipeline(dev, entryPoint, {
        layout: dev.createPipelineLayout({ bindGroupLayouts: [this.marchLayout!, this.vt!.layout, last] }), compute: { module, entryPoint } });
      const [classify, prim, main] = await Promise.all([pipe('ks_classify', this.ksBandLayout!), pipe('ks_prim', this.ksBandLayout!), pipe('main', this.bandLayout!)]);
      this.flowPipes = { classify, prim, main };
      this.flows.marchReady = true;
      globalThis.dispatchEvent?.(new Event('almagest:vt-ready'));
    })().catch((e: unknown) => console.error('The march for stored flows did not compile; they stay points.', e));
  }

  /** The same for scenes whose galaxies carry gas off their discs. Until they are there such a galaxy is drawn with its disc at rest. */
  prepareCarried(): Promise<void> {
    if (!this.vt || !this.pendingScene?.galaxies.some(g => g.carried)) return this.carriedBuild ?? Promise.resolve();
    return this.carriedBuild ??= (async () => {
      const dev = this.device!, module = dev.createShaderModule({ code: withCarried(this.marchCode, this.carriedCode), label: 'dust march, carried gas' });
      const pipe = (entryPoint: string, first: GPUBindGroupLayout, last?: GPUBindGroupLayout) => computePipeline(dev, entryPoint, {
        layout: dev.createPipelineLayout({ bindGroupLayouts: [first, this.vt!.layout, ...last ? [last] : []] }), compute: { module, entryPoint } });
      const [classify, prim, main, region] = await Promise.all([pipe('ks_classify', this.marchLayout!, this.ksBandLayout!), pipe('ks_prim', this.marchLayout!, this.ksBandLayout!),
        pipe('main', this.marchLayout!, this.bandLayout!), pipe('region_froxel', this.regionLayout!)]);
      this.carriedPipes = { classify, prim, main, region };
      // The same groups serve them: only what was marched without them is out of date.
      this.lastMarch = ''; this.accFrames = 0;
      for (const k of this.kept.values()) k.key = '';
      globalThis.dispatchEvent?.(new Event('almagest:vt-ready'));
      this.onReady?.();
    })().catch(this.carriedFailed);
  }
  private readonly carriedFailed = (e: unknown) => noteFault('The march for carried gas did not compile; discs stay at rest.', e instanceof Error ? e.stack ?? e.message : String(e));

  /** Resolves once the tree's current scene is built (its gas maps, and the maps of the nebulae in view), so the next frame marches it. */
  async whenBuilt(front = false): Promise<void> {
    await this.vt?.whenBuilt();
    if (front) await this.compileFront();
    const pix = 2 / Math.max(this.obsNow?.[49] ?? 1000, 1e-6);
    await this.vt?.whenMapped(this.eye, this.ahead, this.corner(pix), pix);
  }

  /** The scene the tree is built for (asynchronous; the march reads the previous one until it is ready). */
  setScene(inp: VtSceneInput): void {
    if (inp.key !== this.pendingScene?.key || inp.catalogue?.splats !== this.pendingScene.catalogue?.splats) {
      const c = inp.catalogue, systems = inp.galaxies.filter(g => g.ctx.gas).slice(0, 4);
      this.young = c ? (systems.length ? systems : inp.galaxies.slice(0, 1)).map((g, i, all) => g.ctx.young ?? youngSources(c.splats, c.count, i, all.length, g.place)) : [];
      this.youngStand = c ? (systems.length ? systems : inp.galaxies.slice(0, 1)).map(g => g.ctx.young && g.ctx.youngStand) : [];
      this.mapDirty = true;
    }
    this.pendingScene = inp;
    this.vt?.setScene(inp);
    this.prepareCarried().catch(this.carriedFailed);
  }

  /** What the display's bands and the supplementary filters see of each galaxy of the scene, in its order. */
  setLuts(galaxies: readonly GalaxyBands[], key: string, stepK = 0): void {
    this.vt?.setLuts(galaxies, key);
    this.bands = { galaxies, key, stepK };
    if (galaxies[0]!.tables.length === 1) this.freeLayerSet();
  }
  private bands: { galaxies: readonly GalaxyBands[]; key: string; stepK: number } | null = null;

  /** Per-splat emission buffer written by the cull. Returns true when reallocated. */
  ensureEmit(cap: number): boolean {
    if (this.dustEmit && this.emitCap >= cap) return false;
    retire(this.device!, this.dustEmit);
    // Two words per packet: emission (and the scattered light, once added), then F and S.
    this.dustEmit = this.device!.createBuffer({ label: 'dust light by splat', size: Math.max(cap, 1) * 32, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    this.emitCap = cap;
    this.invalidate();
    return true;
  }

  /** Half-resolution march outputs. Returns true when reallocated. */
  ensureHalf(w: number, h: number): boolean {
    if (this.half.length && this.halfW === w && this.halfH === h) return false;
    this.half[0]?.texture.destroy(); this.mean[0]?.texture.destroy();
    this.dropAverage();
    for (const k of this.kept.values()) for (const t of k.tex) t.destroy();
    this.kept.clear();
    // One array of three layers: the march reads the frame before as one of its textures (docs/modules.md, texture budget).
    const make = (): Plane[] => {
      const texture = this.device!.createTexture({ label: 'dust march', size: [w, h, 3], format: 'rgba32float',
        usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST });
      return [0, 1, 2].map(z => ({ texture, origin: [0, 0, z], view: texture.createView({ dimension: '2d', baseArrayLayer: z, arrayLayerCount: 1 }) }));
    };
    this.pages?.destroy();
    this.pages = null;
    this.wantPages = '';
    this.paged = false;
    this.half = make();
    this.mean = make();
    this.depth?.destroy();
    // The depth shells copy the edge rows of a slice back into it (volume/shells.ts, build).
    this.depth = this.device!.createTexture({ label: 'dust march, depth', size: [w, h, 1], format: 'rgba32float',
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST });
    this.regionTex?.destroy();
    const cells = this.regionGrid(w, h);
    this.regionTex = cells.texture;
    this.regionCells.tile = cells.tile;
    for (const b of this.accBufs) this.device!.queue.writeBuffer(b, 80, Float32Array.of(cells.tile, ...DV_HII_READS));
    this.halfW = w;
    this.halfH = h;
    this.ensureKsBuffers(w, h);
    this.invalidate();
    return true;
  }

  private ensureKsBuffers(w: number, h: number): void {
    const dev = this.device;
    if (!dev || !this.ksBandLayout) return;
    const gx = Math.max(1, Math.ceil(w / 16));
    const maxGy = Math.max(1, Math.floor(KS_MAX_TILES / gx));
    const stripeRows = Math.min(h, maxGy * 2);
    const maxTiles = Math.ceil((gx * Math.ceil(stripeRows / 2)) / 64) * 64;
    if (this.ksWorkBuf && this.ksMaxTiles === maxTiles && this.ksStripeRows === stripeRows) return;
    this.ksWorkBuf?.destroy();
    this.ksIndirectBuf?.destroy();
    for (const { buf } of this.ksStripeBufs.values()) buf.destroy();
    this.ksStripeBufs.clear();
    this.ksStripeRows = stripeRows;
    this.ksMaxTiles = maxTiles;
    const workBytes = 64 + KS_TILE_U32S * 4 * maxTiles;
    this.ksWorkBuf = dev.createBuffer({ label: 'ks work', size: workBytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    this.ksIndirectBuf = dev.createBuffer({ label: 'ks indirect', size: 64, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT | GPUBufferUsage.COPY_DST });
    this.ksPrepBg = null;
  }

  private ksStripeBg(y0: number, rows: number, width: number): GPUBindGroup {
    const key = `${y0}:${rows}:${width}`;
    const hit = this.ksStripeBufs.get(key);
    if (hit) return hit.bg;
    const dev = this.device!;
    const buf = dev.createBuffer({ label: 'dust march, frame', size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    dev.queue.writeBuffer(buf, 0, Uint32Array.of(y0, rows, this.ksMaxTiles, width));
    const bg = dev.createBindGroup({
      layout: this.ksBandLayout!,
      entries: [{ binding: 0, resource: { buffer: buf } }, { binding: 1, resource: { buffer: this.ksWorkBuf! } }],
    });
    this.ksStripeBufs.set(key, { buf, bg });
    return bg;
  }

  /** What was recorded to be kept was never done: fill and march all of it again (renderer.ts forget). */
  forget(): void {
    this.converge = this.filtered = false;
    this.dataVersion++;
    this.mapDirty = true;
    this.dropPages();
    this.dropSky();
    this.vt?.forget();
    this.invalidate();
  }
  private dropPages(): boolean {
    const had = !!this.pages;
    this.pages?.destroy();
    this.pages = null;
    this.wantPages = ''; this.paged = false;
    return had;
  }
  private dropSky(): boolean {
    const had = !!this.sky;
    this.sky?.destroy();
    this.sky = null;
    return had;
  }
  /** Free what only saves time: the pages for a moving camera and the filters' copies. */
  shed(): boolean {
    const had = [this.dropPages(), this.dropSky()].includes(true) || this.kept.size > 0 || !!this.layerSet;
    this.closure.on = this.farSky.on = false;
    for (const k of this.kept.values()) for (const t of k.tex) t.destroy();
    this.kept.clear();
    this.freeLayerSet();
    this.invalidate();
    return had;
  }
  /** One of the planes could not be made: the next frame makes them again. */
  remake(): void { this.halfW = this.halfH = this.emitCap = 0; }
  private gone = false;
  destroy(): void { this.gone = true; this.dropAverage(); this.averageAcc?.destroy(); this.shafts?.destroy(); this.pages?.destroy(); this.sky?.destroy(); this.vt?.destroy(); }

  /** The view is to settle anew: its running mean begins again. What was filled and sorted stays. */
  restartMean(): void {
    this.lastMarch = '';
    for (const k of this.kept.values()) k.key = '';
    this.fresh.clear();
    this.accFrames = this.stillFrames = 0;
  }
  invalidate(): void {
    this.lastDeposit = '';
    this.lastMarch = '';
    for (const k of this.kept.values()) k.key = '';
    this.fresh.clear();
    if (this.layerSet) this.layerSet.bg = null;
    this.regionBg = null;
    this.spectraBg = null;
    this.marchBgs = [];
    this.tentBg = null;
    this.front = null;
    this.accFrames = 0;
    this.deferred = [];
    this.keepAfter = null;
  }

  /** The march is still accumulating frames: keep drawing until it holds. */
  get accumulating(): boolean {
    return this.enabled && (this.awaitsCarried || (!!this.vt?.studied && !this.studyKernels) || this.shafts?.pending || this.flows?.pending || (this.flows?.active && !this.flows.marchReady) || (this.lastMarch !== '' && this.accFrames < DV_ACC_FRAMES) || (this.vt !== null && !this.vt.settled)
      || (!!this.pages && !this.drawsFlows && !this.vt?.carries && !this.vt?.studied && !!this.camera && this.closureKey !== '' && !this.pages.ready(this.camera, this.closureKey))
      || (this.usesSky() && !!this.sky?.pending));
  }

  /** Each galaxy's stars in a box of its own: a scene of several, or of one that was carried off its place. */
  private get ownBoxes(): boolean { return this.starCount > 1 || !!this.pendingScene?.galaxies.some(g => g.carried); }
  /** The scene's march has a text of its own (stored flows, carried gas, a studied nebula), which pages, shells and layers do not know. */
  private get ownText(): boolean { return this.drawsFlows || !!this.vt?.carries || !!this.vt?.studied; }
  private get awaitsCarried(): boolean { return this.carriedPipes === null && !!this.vt?.carries; }
  /** The planes the raster reads: the march's own, or those pages draw. */
  private get shownPlanes(): readonly Plane[] {
    if (!this.pages) return this.half;
    return this.pages instanceof ClosureShells ? this.pages.shown : this.pages.shown.map(texture => ({ texture, origin: [0, 0, 0], view: texture.createView() }));
  }
  /** Something that was waited for is there. */
  onReady?: () => void;
  /** Not settled, but another frame would look like this one: the march has all its samples (or cannot run yet) and a scene is being built. */
  /** What the march needs is not there yet: its shaders, or the scene it goes through. */
  get making(): boolean { return !this.ksPipes || this.enabled && !!this.vt?.awaiting; }
  get waiting(): boolean { return !this.ksPipes || (!!this.vt?.awaiting && (!this.vt.active || !this.enabled || this.accFrames >= DV_ACC_FRAMES)); }

  /** Raster bindings 19..21. */
  rasterEntries(): GPUBindGroupEntry[] {
    return this.shownPlanes.map(p => p.view).map((resource, i) => ({ binding: 19 + i, resource }));
  }

  /** The march and what goes with it, in the background. Until they are there no galaxy is marched: the picture has its stars without dust or diffuse light. */
  private async makeMarch(vt: GPUBindGroupLayout): Promise<void> {
    const dev = this.device!, C = GPUShaderStage.COMPUTE, over = (...bindGroupLayouts: GPUBindGroupLayout[]) => dev.createPipelineLayout({ bindGroupLayouts });
    const module = dev.createShaderModule({ code: this.marchCode, label: 'dust march' }), prep = dev.createShaderModule({ code: KS_PREP_WGSL, label: 'ks prep' });
    const buffer = (binding: number): GPUBindGroupLayoutEntry => ({ binding, visibility: C, buffer: { type: 'storage' } });
    const make = (entryPoint: string, layout: GPUPipelineLayout, m = module) => computePipeline(dev, entryPoint, { label: entryPoint, layout, compute: { module: m, entryPoint } });
    const kernels = over(this.marchLayout!, vt, this.ksBandLayout!);
    const [region, prepScan, main, ...rest] = await Promise.all([make('region_froxel', over(this.regionLayout!, vt)),
      make('prep_scan', over(dev.createBindGroupLayout({ label: 'ks prep', entries: [buffer(0), buffer(1)] })), prep),
      // The undivided march is the longest shader of all, and drawn with only where the kernels are switched off.
      this.wantKernels() ? null : make('main', over(this.marchLayout!, vt, this.bandLayout!)),
      ...Object.values(KERNELS).map(entry => make(entry, kernels))]);
    this.regionPipe = region; this.marchPipe = main;
    this.ksPipes = { prepScan, ...Object.fromEntries(Object.keys(KERNELS).map((k, i) => [k, rest[i]!])) as MarchKernels };
  }

  bind(obs: GPUBuffer, _vol: GPUBuffer, splats: GPUBuffer, _residuals: GPUBuffer, lodWeights: GPUBuffer,
    turbulence: GPUTextureView, repeat: GPUSampler): void {
    const dev = this.device!;
    if (this.marchBgs.length) return;
    this.obsBuffer = obs;
    if (!this.vt) {
      this.vt = new VtHost(dev, this.tile!, turbulence, repeat, this.flows, layout => this.makeMarch(layout));
      if (this.gamerBounds) this.vt.setGamerBounds(this.gamerBounds);
      this.vt.onReady = () => { globalThis.dispatchEvent?.(new Event('almagest:vt-ready')); this.onReady?.(); };
      this.vt.setOrigin(this.origin, this.eye);
      this.vt.study.set(this.wantedStudy); this.prepareStudy().catch(this.studyFailed);
      if (this.pendingScene) { this.vt.setScene(this.pendingScene); this.prepareCarried().catch(this.carriedFailed); }
    }
    if (this.pages) { this.pages.destroy(); this.pages = null; this.paged = false; }
    if (this.closure.on && this.wantPages === 'distant' && this.clipBuf && this.closurePipes) {
      const host = { halton,
        light: (p: GPUComputePassEncoder, camera: CameraState) => this.lightTable(p, camera),
        regions: { grid: (w: number, h: number) => this.regionGrid(w, h), group: (obs: GPUBuffer, acc: GPUBuffer, table: GPUTexture, cells: GPUTexture) => this.regionGroup(obs, acc, table, cells),
          fill: (p: GPUComputePassEncoder, group?: GPUBindGroup, cells?: GPUTexture) => this.fillRegions(p, group ?? this.regionBg!, cells ?? this.regionTex!) } };
      this.pages = new ClosurePages(dev, this.halfW, this.halfH, host,
        { clip: this.clipBuf, emit: this.dustEmit!, sampler: this.sampler!, peak: this.starPeak!, starMap: this.starMap!, starLayers: this.starLayers!, mapSampler: this.mapSampler!, blue: this.blue!, nearPlanes: this.mean.map(p => p.view), oldPlanes: this.half.map(p => p.view) }, this.closurePipes, this.closure);
    }
    if (this.closure.on && this.wantPages === 'inside' && this.clipBuf && this.ksWorkBuf && this.shellPipes) {
      this.pages = new ClosureShells(dev, this.halfW, this.halfH, {
        pipes: this.shellPipes,
        marchBg: (o, acc, cells, out, prev) => this.marchBindGroup(this.marchLayout!, acc, out, prev, this.dustEmit!, this.starPeak!, this.vt!.eyeLight, o, cells),
        light: (e, camera) => this.vt!.lightEye(e, this.starPeak!, `page|${this.closureKey}`, cameraEye(camera)),
        regions: { grid: (w, h) => this.regionGrid(w, h), group: (o, acc, cells) => this.regionGroup(o, acc, this.vt!.eyeLight, cells), fill: (p, group, cells) => this.fillRegions(p, group ?? this.regionBg!, cells ?? this.regionTex!) },
        march: (p, bg, y0, rows, width) => this.ksMarch(p, bg, y0, rows, width),
        mean: this.mean, half: this.half, depth: this.depth!, frameCells: this.regionTex!, frameObs: obs, cellTile: this.regionCells.tile, jitter: dvJitter,
      }, this.closure);
    }
    this.spectraBg = dev.createBindGroup({ layout: this.spectraLayout!, entries: [
      { binding: 0, resource: { buffer: obs } }, { binding: 1, resource: { buffer: this.clipBuf! } },
      { binding: 3, resource: { buffer: splats } }, { binding: 5, resource: { buffer: lodWeights } },
      { binding: 6, resource: { buffer: this.dustEmit! } }, { binding: 11, resource: { buffer: this.starPeak! } },
      { binding: 12, resource: { buffer: this.partialSums! } },
    ] });
    // Both the first sample and subsequent partial means publish in
    // the same direction. No full-plane copy on a camera change.
    this.tentBg = dev.createBindGroup({
      layout: this.spatialPipe!.getBindGroupLayout(0),
      entries: [
        ...this.mean.map((p, i) => ({ binding: i, resource: p.view })),
        ...this.half.map((p, i) => ({ binding: 3 + i, resource: p.view })),
      ],
    });
    this.bindMarch();
  }

  /** The march's bind groups: again whenever a new scene brings its own starlight table. */
  private bindMarch(): void {
    this.lightDirty = true;
    this.averageBg = null;
    const table = this.lightBound = this.vt!.eyeLight;
    if (this.layerSet) this.layerSet.bg = null;
    this.regionBg = this.regionGroup(this.obsBuffer!, this.accBufs[0]!, table, this.regionTex!);
    this.front = null;
    this.marchBgs = this.accBufs.map((acc, phase) => {
      const [out, prev] = phase < 2 ? [this.mean, this.half] : [this.half, this.mean];
      return this.marchBindGroup(this.marchLayout!, acc, out.map(p => p.view), prev, this.dustEmit!, this.starPeak!, table);
    });
    const pageBg = (out: GPUTextureView[]) => this.marchBindGroup(this.marchLayout!, this.accBufs[0]!, out, this.half, this.dustEmit!, this.starPeak!, table);
    const far = this.pages instanceof ClosurePages ? this.pages : null;
    this.closureNearBg = far && pageBg(this.mean.map(p => p.view));
    this.closureFillBg = far && pageBg(far.shown.map(t => t.createView()));
    this.pages?.bindTable(table);
  }

  /** Cones (axis, cosine) an opaque body near by fills: no ray inside is marched. */
  setHidden(cones: Float32Array): void {
    const key = cones.join();
    if (key === this.hiddenKey) return;
    this.hiddenKey = key;
    this.hiddenCones.set(cones);
    for (const b of this.accBufs) this.device!.queue.writeBuffer(b, 48, cones.buffer as ArrayBuffer);
  }

  /** The galaxy between the eye and a star system at pixel (x, y) and march depth z, into the one texel of `out`. After encode(). */
  encodeFront(enc: GPUCommandEncoder, at: Float32Array, out: GPUTexture, timestampWrites?: GPUComputePassTimestampWrites): void {
    const dev = this.device!, group = this.vt?.bindGroup();
    if (!group) return;
    // Until it is compiled nothing of the galaxy stands in front of the system.
    if (!this.frontPipe) { void this.compileFront(); return; }
    if (this.front?.out !== out) {
      const spare = () => dev.createTexture({ label: 'layer front, spare', size: [1, 1], format: 'rgba32float', usage: GPUTextureUsage.STORAGE_BINDING }).createView();
      const band = dev.createBuffer({ label: 'layer front, band', size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      this.front = { out, band, bg: this.marchBindGroup(this.marchLayout!, this.accBufs[0]!, [spare(), spare(), out.createView()], this.mean, this.dustEmit!, this.starPeak!, this.vt!.eyeLight),
        bandBg: dev.createBindGroup({ layout: this.bandLayout!, entries: [{ binding: 0, resource: { buffer: band } }] }) };
    }
    dev.queue.writeBuffer(this.front.band, 0, at.buffer as ArrayBuffer, 0, 12);
    const p = enc.beginComputePass({ label: 'layer front', timestampWrites });
    p.setPipeline(this.frontPipe);
    p.setBindGroup(0, this.front.bg);
    p.setBindGroup(1, group);
    p.setBindGroup(2, this.front.bandBg);
    p.dispatchWorkgroups(1);
    p.end();
  }

  private frontAsked?: Promise<void>;
  private compileFront(): Promise<void> {
    const dev = this.device!, layouts = [this.marchLayout!, this.vt!.layout, this.bandLayout!];
    return this.frontAsked ??= computePipeline(dev, 'layer front', { label: 'layer front', layout: dev.createPipelineLayout({ bindGroupLayouts: layouts }),
      compute: { module: dev.createShaderModule({ code: `${this.marchCode}\n${this.frontCode}`, label: 'layer front' }), entryPoint: 'layer_front' } })
      .then(p => { this.frontPipe = p; globalThis.dispatchEvent?.(new Event('almagest:vt-ready')); this.onReady?.(); }, (e: unknown) => console.error('The layer in front of the star system did not compile.', e));
  }

  /** The march's text and layouts, for another kernel over the same tree (gpu/numbers.ts). Null until the scene's host stands. */
  get kernelText(): { code: string; layouts: [GPUBindGroupLayout, GPUBindGroupLayout] } | null {
    return this.vt && this.marchLayout && this.obsBuffer ? { code: this.marchCode, layouts: [this.marchLayout, this.vt.layout] } : null;
  }
  /** The march's own bindings with other population weights, writing `out` (out_t) alone. */
  kernelGroup(peak: GPUBuffer, out: GPUTextureView): GPUBindGroup {
    this.spareOut ??= this.device!.createTexture({ label: 'unused march output', size: [1, 1, 2], format: 'rgba32float', usage: GPUTextureUsage.STORAGE_BINDING });
    const spare = (z: number) => this.spareOut!.createView({ dimension: '2d', baseArrayLayer: z, arrayLayerCount: 1 });
    return this.marchBindGroup(this.marchLayout!, this.accBufs[0]!, [spare(0), spare(1), out], this.mean, this.dustEmit!, peak, this.vt!.eyeLight);
  }
  private spareOut?: GPUTexture;

  private marchBindGroup(layout: GPUBindGroupLayout, acc: GPUBuffer, out: GPUTextureView[], prev: readonly Plane[],
    emit: GPUBuffer, peak: GPUBuffer, table: GPUTexture, obs = this.obsBuffer!, cells = table === this.layerSet?.table ? this.layerSet.regions : this.regionTex!, places = this.depth!): GPUBindGroup {
    return this.device!.createBindGroup({ layout, entries: [
      { binding: 0, resource: { buffer: obs } },
      { binding: 1, resource: { buffer: this.clipBuf! } },
      { binding: 9, resource: this.sampler! },
      ...out.map((view, i) => ({ binding: 12 + i, resource: view })),
      { binding: 6, resource: { buffer: emit } },
      { binding: 10, resource: { buffer: peak } },
      { binding: 20, resource: this.starMap!.createView() },
      { binding: 33, resource: this.starLayers!.createView() },
      { binding: 21, resource: this.mapSampler! },
      { binding: 26, resource: { buffer: acc } },
      { binding: 27, resource: prev[0]!.texture.createView({ dimension: '2d-array' }) },
      { binding: 31, resource: { buffer: this.blue! } },
      { binding: 30, resource: places.createView() },
      { binding: 32, resource: table.createView() },
      { binding: 34, resource: cells.createView() },
    ] });
  }

  /** Cells for the regions' light over a picture of w x h half-resolution texels, and how many texels each is across. */
  regionGrid(w: number, h: number): { texture: GPUTexture; tile: number } {
    const tile = Math.max(1, Math.ceil(w / this.regionCells.cells));
    return { tile, texture: this.device!.createTexture({ label: 'region froxel', dimension: '3d', format: 'rgba16float', size: [Math.ceil(w / tile), Math.ceil(h / tile), this.regionCells.slices],
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC }) };
  }
  /** The pass's bindings for one camera (obs) and its cells (acc.cell). */
  private regionGroup(obs: GPUBuffer, acc: GPUBuffer, table: GPUTexture, cells: GPUTexture): GPUBindGroup {
    return this.device!.createBindGroup({ layout: this.regionLayout!, entries: [{ binding: 0, resource: { buffer: obs } }, { binding: 10, resource: { buffer: this.starPeak! } },
      { binding: 26, resource: { buffer: acc } }, { binding: 9, resource: this.sampler! }, { binding: 32, resource: table.createView() }, { binding: 35, resource: cells.createView() }] });
  }
  /** Fill the cells, once a camera and set of bands, after the starlight table of the same eye. Nothing where no galaxy has regions. */
  private fillRegions(p: GPUComputePassEncoder, group: GPUBindGroup, cells: GPUTexture): void {
    if (!this.regionPipe || !this.vt!.regions) return;
    // The shadows are made with the even gas, so a carried galaxy goes without.
    if (this.carries || !this.shafts?.begin(p)) p.setPipeline(this.carries ? this.carriedPipes!.region : this.regionPipe);
    p.setBindGroup(0, group);
    p.setBindGroup(1, this.vt!.bindGroup()!);
    p.dispatchWorkgroups(Math.ceil(cells.width / 8), Math.ceil(cells.height / 8), cells.depthOrArrayLayers);
  }

  private shafts: DustShafts | null = null;
  private plainCells?: { cells: number; slices: number };
  /** Shadows of the dust in the light of the brightest `count` regions (gpu/dust-shafts.ts); 0: none, and nothing of it is made. */
  setShafts(count: number): void {
    const n = Math.min(SHAFT_MOST, Math.max(0, Math.round(count)));
    if (n === (this.shafts?.count ?? 0) || !this.vt || !this.regionLayout) return;
    if (!this.shafts || !n) {
      this.plainCells ??= { cells: this.regionCells.cells, slices: this.regionCells.slices };
      Object.assign(this.regionCells, n ? SHAFT_CELLS : this.plainCells);
      this.freeLayerSet();
      this.remake();
    }
    this.shafts?.destroy();
    this.shafts = n ? new DustShafts(this.device!, this.marchCode, this.regionLayout, this.vt.layout, n, () => this.onReady?.()) : null;
    this.lastMarch = '';
  }

  private freeLayerSet(): void {
    const s = this.layerSet;
    if (!s) return;
    s.emit.destroy(); s.peak.destroy(); s.table.destroy(); s.regions.destroy(); s.out.destroy();
    this.layerSet = null;
  }

  /** The buffers and kernels of an n-layer march, or null while they compile or where they cannot fit. */
  private layersReady(n: number): { set: LayerSet; pipes: MarchKernels } | null {
    const dev = this.device!, eye = this.vt!.eyeLight;
    if (n > MAX_LIGHT_LAYERS || n * this.emitCap * 32 > dev.limits.maxStorageBufferBindingSize
      || n * eye.depthOrArrayLayers > dev.limits.maxTextureDimension3D) return null;
    // With a stored flow in view the shared march carries it too.
    const flow = this.drawsFlows, carried = !!this.vt!.carries, study = this.vt!.studied ? this.vt!.study.build!.kind : null, kind = `${study ?? (carried ? 'carried' : flow ? 'flow' : '')}${n}`;
    const pipes = this.layerPipes.get(kind);
    if (!pipes) {
      this.layerPipes.set(kind, 'wait');
      // A shader this device refuses must not take the frame down: the layers can march alone.
      dev.pushErrorScope('validation');
      const module = dev.createShaderModule({ code: lightLayers(carried ? withCarried(this.marchCode, this.carriedCode) : study ? withStudy(this.marchCode, this.studyCode, study) : flow ? withFlow(this.marchCode, this.flowCode) : this.marchCode, n), label: `dust march, ${n} layers` });
      void dev.popErrorScope();
      const layout = dev.createPipelineLayout({ bindGroupLayouts: [this.layersLayout!, this.vt!.layout, this.ksBandLayout!] });
      void Promise.all(Object.entries(KERNELS).map(async ([k, entryPoint]) =>
        [k, await computePipeline(dev, entryPoint, { layout, compute: { module, entryPoint } })] as const))
        .then(all => { this.layerPipes.set(kind, Object.fromEntries(all) as MarchKernels); })
        .catch((e: unknown) => console.error('The march for several filter layers did not compile; each layer marches alone.', e));
    }
    if (!pipes || pipes === 'wait') return null;
    const key = `${n}|${this.emitCap}|${this.halfW}x${this.halfH}|${eye.width}x${eye.height}x${eye.depthOrArrayLayers}`;
    if (this.layerSet?.key !== key) {
      this.freeLayerSet();
      this.layerSet = {
        key, bg: null,
        emit: dev.createBuffer({ label: 'layer emission', size: n * Math.max(this.emitCap, 1) * 32, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }),
        peak: dev.createBuffer({ label: 'layer spectra', size: n * LAYER_PEAK_WORDS * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }),
        table: dev.createTexture({ label: 'layer starlight on dust', dimension: '3d', format: 'rgba16float',
          size: [eye.width, eye.height, n * eye.depthOrArrayLayers], usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST }),
        regions: dev.createTexture({ label: 'layer region froxels', dimension: '3d', format: 'rgba16float',
          size: [this.regionTex!.width, this.regionTex!.height, n * this.regionTex!.depthOrArrayLayers], usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST }),
        out: dev.createTexture({ label: 'layer light', format: 'rgba32float', size: [this.halfW, this.halfH, n],
          usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC }),
      };
    }
    const set = this.layerSet!;
    set.bg ??= this.marchBindGroup(this.layersLayout!, this.accBufs[0]!,
      [this.mean[0]!.view, this.mean[1]!.view, set.out.createView({ dimension: '2d-array' })],
      this.half, set.emit, set.peak, set.table);
    return { set, pipes };
  }

  /**
   * One march for every filter layer of a blended picture: `count`
   * supplementary layers, then the display. The rays, dust samples and steps
   * are the same for all; each layer brings its own light and opacity.
   * `source` selects a layer and writes its packet emission. Each layer's
   * result lands in its kept copy, which its encode() then finds. Returns
   * false where the layers must march one by one: the copies still hold, a
   * capture converges, or the kernels are not compiled yet.
   */
  encodeLayers(enc: GPUCommandEncoder, activeSlots: number, count: number, source: (layer: number) => void,
    depositTimestamps: GPUComputePassTimestampWrites | undefined, marchTimestamps: GPUComputePassTimestampWrites | undefined,
    cut?: SubmitCut): boolean {
    this.fresh.clear();
    if (!this.enabled || this.converge || !this.vt || !this.useKernels()) return false;
    const layers = [...Array.from({ length: count }, (_, i) => i), -1];
    const holds = (layer: number) => {
      const k = this.kept.get(layer);
      return !!k && k.key === this.marchKey(this.depositKey(activeSlots, layer));
    };
    if (layers.every(holds)) return false;
    if (!this.layersReady(layers.length)) return false;
    const size = [this.halfW, this.halfH, 1];
    const keys = layers.map((layer, i) => {
      const depKey = this.depositKey(activeSlots, layer), key = this.marchKey(depKey);
      source(layer);
      this.prepare(enc, layer, true, i === 0 ? depositTimestamps : undefined, cut);
      this.lastDeposit = depKey;
      // After prepare: a new scene brings its own table.
      const { set } = this.layersReady(layers.length)!, eye = this.vt!.eyeLight;
      const p = enc.beginComputePass();
      this.lightTable(p);
      p.end();
      enc.copyTextureToTexture({ texture: eye }, { texture: set.table, origin: [0, 0, i * eye.depthOrArrayLayers] },
        [eye.width, eye.height, eye.depthOrArrayLayers]);
      const cells = this.regionTex!;
      enc.copyTextureToTexture({ texture: cells }, { texture: set.regions, origin: [0, 0, i * cells.depthOrArrayLayers] }, [cells.width, cells.height, cells.depthOrArrayLayers]);
      if (activeSlots) enc.copyBufferToBuffer(this.dustEmit!, 0, set.emit, i * this.emitCap * 32, activeSlots * 32);
      const words = 4 * i * LAYER_PEAK_WORDS;
      enc.copyBufferToBuffer(this.starPeak!, 0, set.peak, words, 4 * LAYER_SPECTRA_WORDS);
      this.vt!.copyNebula(enc, layer < 0 ? 0 : layer + 1, set.peak, words + 4 * LAYER_NEBULA_WORDS);
      return key;
    });
    const { set, pipes } = this.layersReady(layers.length)!;
    this.lightDirty = false;
    const plan = this.planBands();
    this.timedFrame = this.lastFrame = 0;
    this.accFrames = 1;
    this.stillFrames = 0;
    this.encodeMarches(enc, marchGroups(0, 1, plan), marchTimestamps, true, cut, false, { pipes, bg: set.bg! });
    layers.forEach((layer, i) => {
      enc.copyTextureToTexture({ texture: set.out, origin: [0, 0, i] }, this.mean[2]!, size);
      const t = enc.beginComputePass();
      this.tent(t);
      t.end();
      this.keep(enc, layer, keys[i]!, 1);
      this.fresh.add(layer);
    });
    return true;
  }

  /**
   * Size the stellar grids and record the eye (residency prefetches along its
   * velocity). `vol` is the compiled volumetric uniform (galaxy box at float 15).
   * The levels are concentric on the galaxy; the coarsest spans the galaxy
   * box (within a factor of two), so zooming never re-voxelises them.
   */
  writeUniforms(queue: GPUQueue, camera: CameraState, vol: Float32Array, enabled: boolean, ctx?: GalaxyStructureContext): boolean {
    const {eye,origin} = cameraFrame(camera);
    this.origin = origin;
    this.vt?.setOrigin(origin, [eye[0], eye[1], eye[2]]);
    // Residency prefetches along the camera's velocity (BRICKS 6.2).
    const dt = Math.max(this.frameSeconds, 1 / 240);
    this.velocity = this.seen ? [0, 1, 2].map(k => (eye[k]! - this.eye[k]!) / dt) as [number, number, number] : [0, 0, 0];
    this.eye = [eye[0], eye[1], eye[2]];
    const r = cameraRotationMatrix(camera);
    this.ahead = [-r[6]!, -r[7]!, -r[8]!];
    this.seen = true;
    const u = this.clipF32;
    const galE = 1 / Math.max(vol[15] ?? 0.2, 1e-6);
    const e0 = 2 ** Math.ceil(Math.log2(galE * 1.05)) / 2 ** (DV_LEVELS - 1);
    u.fill(0, 0, 28);
    for (let l = 0; l < DV_LEVELS; l++) u[l * 4 + 3] = (2 * e0 * 2 ** l) / DV_N;
    u[24] = DV_LEVELS;
    u[25] = enabled && (vol[15] ?? 0) > 0 ? 1 : 0;
    u[26] = 1;
    // The star map's half-size, and the radius the starlight ends inside: the
    // outermost stellar level's xy half-span.
    u[27] = (DV_N / 2) * u[(DV_LEVELS - 1) * 4 + 3]!;
    if (this.armContext !== ctx || u[27] !== this.mapHalf) {
      this.mapHalf = u[27]!;
      this.armContext = ctx;
      this.markInputsChanged();
      this.pattern = stellarPattern(ctx, this.mapHalf); this.stellarModels=[];
      this.mapDirty = true;
    }
    u.set(this.pattern, 28);
    u.set(this.near, u.length - this.near.length);
    u[28 + 15] = this.nearReach;
    this.nearDrawn.forEach((table, i) => queue.writeBuffer(this.drawnBuf!, 512 * i, table as Float32Array<ArrayBuffer>));
    this.enabled = u[25] === 1;
    const systems=this.pendingScene?.galaxies.filter(g=>g.ctx.gas).slice(0,4)??[];
    this.starCount=Math.max(1,systems.length);
    u[26]=this.starCount;
    for(let i=0;i<this.starCount;i++){
      const g=systems[i],c=g?.place;
      const r=c?.rotation??[1,0,0,0,1,0,0,0,1];
      for(let j=0;j<3;j++)u.set(r.slice(j*3,j*3+3).map(x=>x/(c?.scale??1)),4*j);
      u.set(c?.centre??[0,0,0],12);
      if(g && this.ownBoxes){
        u[27]=8;
        for(let l=0;l<DV_LEVELS;l++)u[4*l+3]=16/DV_N/2**(DV_LEVELS-1-l);
        u.set(this.stellarModels[i]??=stellarPattern(g.ctx,u[27]),28);
      }
      // Relative to the camera origin, for the march only: not in clipF32,
      // which keys the deposit.
      const clip=u.slice();
      clip.set((c?.centre??[0,0,0]).map((x,j)=>x-origin[j]!),16);
      queue.writeBuffer(this.clipBuf!,i*u.byteLength,clip);
    }
    return this.sizeStarMap();
  }

  private depositKey(slots: number, layer: number): string {
    return `${String(this.lutKey)}|${this.dataVersion}|${slots}|${this.enabled}|${Array.prototype.join.call(this.clipF32.subarray(0, 28))}|${this.depKeyIn}|${layer}`;
  }

  private marchKey(depKey: string): string {
    return `${depKey}|${this.nearKey}|${this.marchKeyIn}|${this.hiddenKey}|${this.tileReady}|${this.halfW}x${this.halfH}|${this.vt?.version ?? ''}${this.shafts?.key ?? ''}|${this.averaged ? 1 : 0}`;
  }

  /** A layer's light: its spectra and light-group sources, then the tree's fills. Returns whether it deposited. */
  private prepare(enc: GPUCommandEncoder, layer: number, deposit: boolean,
    depositTimestamps: GPUComputePassTimestampWrites | undefined, cut?: SubmitCut): boolean {
    // Disabled: the march writes an empty volume without reading the levels.
    const deposited = this.enabled && deposit;
    if (this.nearReach && this.nearDrawn.length) enc.copyBufferToBuffer(this.drawnBuf!, 512 * Math.min(layer + 1, this.nearDrawn.length - 1), this.starPeak!, 512, 512);
    if (deposited) {
      // The populations' band SEDs, then (once per pattern) the star map.
      const d = enc.beginComputePass({ timestampWrites: depositTimestamps });
      d.setBindGroup(0, this.spectraBg!);
      d.setPipeline(this.spectraPipe!);
      d.dispatchWorkgroups(SPECTRA_SLICES,this.starCount);
      d.setPipeline(this.spectraMergePipe!);
      d.dispatchWorkgroups(1,this.starCount);
      const P = this.sourcePipes!, B = this.sourceBgs!;
      if (this.mapDirty && this.unevenReady() && this.facesReady()) {
        this.mapDirty = false;
        const uneven = this.unevenDiscs ? this.unevenPipe! : undefined;
        d.setPipeline(uneven ?? P.map);
        d.setBindGroup(0, B.map(uneven));
        d.dispatchWorkgroups(SS_MAP / 8, SS_MAP / 8,this.starCount);
        d.setPipeline(P.mip);
        B.mips.forEach((bg, m) => {
          const n = Math.max(1, SS_MAP >> (m + 1));
          d.setBindGroup(0, bg);
          d.dispatchWorkgroups(Math.ceil(n / 8), Math.ceil(n / 8),this.starCount);
        });
        // Their light is on the map now. They are written again when it is drawn again.
        retire(this.device!, this.youngBuf, this.tallBuf);
        this.youngBuf = this.tallBuf = null;
      }
      d.end();
      this.deposits++;
    }
    // The tree: residency and fills, before any march reads it.
    if (this.vt) {
      const obs = this.obsNow, bands = this.bands, vol = this.volNow;
      if (bands) this.vt.setLuts(bands.galaxies, bands.key);
      if (obs && bands) {
        const mode = new Uint32Array(obs.buffer, obs.byteOffset + 240, 4)[2] ?? 0;
        this.vt.writeFrame(bands.galaxies, obs[31]! > 0 || mode === 2 ? 1 : 0, { fMs: vol?.[0] ?? 0, boost: vol?.[2] ?? 0 }, bands.stepK);
      }
      const focal = obs?.[49] ?? 1000;
      const pix = 2 / Math.max(focal, 1e-6);
      this.vt.encode(enc, this.eye, this.ahead, this.corner(pix), this.velocity, pix, this.frameSeconds, this.vtCount, obs, cut && { brickMs: this.clock.brickMs, budget: SUBMIT_BUDGET_MS, cut: ms => cut('fill', ms, 0) });
      // After the scene's tables and places are on their way to the card, which vt.encode sends.
      if (this.shafts && this.vt.active && this.enabled)
        this.shafts.encode(this.vt.sceneKey, this.vt.brightRegions(this.eye), this.vt.bindGroup()!, this.clock.msPerPixel, this.converge);
      this.vt.selectIr(enc, layer < 0 ? 0 : layer + 1);
      this.bindTable();
    }
    return deposited;
  }

  /** The young stars laid on the star map: a quarter of a second of work, in slices. Until it is done the map before stays; a capture has it at once. */
  private faces: { of: string; young: unknown; list: YoungFace[] } | null = null;
  private facesAsked: { of: string; young: unknown } | null = null; private facesFailed = 0;
  private facesReady(): boolean {
    const { young, youngStand, starCount } = this, half = this.ownBoxes ? 8 : this.mapHalf, of = `${starCount}|${half}`;
    const same = (x: { of: string; young: unknown } | null) => x?.of === of && x.young === young;
    if (same(this.faces)) return true;
    const steps = (i: number) => youngFaceSteps(young[i] ?? new Float32Array(0), SS_MAP, half, youngStand[i]), all = Array.from({ length: starCount }, (_, i) => i);
    if (this.converge) { this.faces = { of, young, list: all.map(i => atOnce(steps(i))) }; return true; }
    if (same(this.facesAsked)) return false;
    const mine = this.facesAsked = { of, young };
    (async () => {
      const list: YoungFace[] = [];
      for (const i of all) { list.push(await inSlices(steps(i))); if (this.facesAsked !== mine || this.gone) return; }
      this.faces = { ...mine, list }; this.facesAsked = null; this.facesFailed = 0;
      this.markInputsChanged();
      this.onReady?.();
    })().catch((error: unknown) => {
      noteFault(`The light of the young stars could not be laid out: ${error instanceof Error ? error.message : String(error)}`, error instanceof Error ? error.stack : '');
      // Asked for again a few times, then only for other stars: the map before stays.
      if (this.facesAsked === mine && ++this.facesFailed < 3) { this.facesAsked = null; this.onReady?.(); }
    });
    return false;
  }

  /** The star map has two layers a galaxy (22 MB): light and heights. */
  private makeStarMap(galaxies: number): GPUTexture {
    return this.device!.createTexture({ label: 'star map', size: [SS_MAP, SS_MAP, 2 * galaxies], format: 'rgba16float', mipLevelCount: Math.log2(SS_MAP) + 1,
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST });
  }
  /** Another number of galaxies: a map of that many, with what stands on the old one until the new light is laid out. True: all that reads it must bind again. */
  private sizeStarMap(): boolean {
    const old = this.starMap, device = this.device!;
    if (!old || old.depthOrArrayLayers === 2 * this.starCount) return false;
    const map = this.starMap = this.makeStarMap(this.starCount), enc = device.createCommandEncoder({ label: 'star map' }), layers = Math.min(old.depthOrArrayLayers, map.depthOrArrayLayers);
    for (let m = 0; m < map.mipLevelCount; m++) enc.copyTextureToTexture({ texture: old, mipLevel: m }, { texture: map, mipLevel: m }, [SS_MAP >> m, SS_MAP >> m, layers]);
    device.queue.submit([enc.finish()]);
    retire(device, old);
    this.dropSky();
    if (this.sourcePipes) this.sourceBgs = this.sourceBgsOf(this.sourcePipes);
    return true;
  }
  private sourceBgsOf!: (pipes: NonNullable<DustVolume['sourcePipes']>) => DustVolume['sourceBgs'];

  private useKernels(): boolean {
    return !!(this.wantKernels() && this.ksPipes && this.ksWorkBuf && this.ksIndirectBuf);
  }
  private wantKernels(): boolean { return this.kernelSplit && !(globalThis as { __dispatch11?: unknown }).__dispatch11; }

  /** The starlight on the dust for the eye of `camera` (a page's) or the display's, in the frame's bands. */
  private lightTable(p: GPUComputePassEncoder, camera?: CameraState): void {
    // A page's light holds while it is marched, whatever this frame's own camera deposits.
    if (camera) this.vt!.lightFrame(p, this.starPeak!, `page|${this.closureKey}`, cameraEye(camera));
    else {
      this.vt!.lightFrame(p, this.starPeak!, `${this.deposits}|${this.marchKeyIn}`, this.eye);
      this.fillRegions(p, this.regionBg!, this.regionTex!);
    }
  }

  /** The march's bind groups again when a new scene brings its own starlight table. */
  private bindTable(): void {
    if (this.marchBgs.length && this.lightBound !== this.vt!.eyeLight) this.bindMarch();
  }

  /** The mean through the tent, into the raster's set. */
  private tent(p: GPUComputePassEncoder): void {
    p.setPipeline(this.spatialPipe!);
    p.setBindGroup(0, this.tentBg!);
    p.dispatchWorkgroups(Math.ceil(this.halfW / 8), Math.ceil(this.halfH / 8), 1);
  }

  private planBands() {
    const plan = marchPlan(this.clock.marchMs(this.halfW * this.halfH));
    // Bands are whole march rows: no more than the height has.
    plan.bands = Math.ceil(this.halfH / bandRows(this.halfH, plan.bands));
    this.ensureBands(plan.bands);
    return plan;
  }

  /** Encode march groups, each its own submit once one submit cannot hold the frame. */
  private encodeMarches(enc: GPUCommandEncoder, groups: [number, number][][], ts: GPUComputePassTimestampWrites | undefined,
    deposited: boolean, cut: SubmitCut | undefined, defer: boolean, layers?: { pipes: MarchKernels; bg: GPUBindGroup }): void {
    // One group fits the budget with the deposit and the rest of the frame
    // (a fast device): one submit, as before. Otherwise each group is its own,
    // as is a march the clock asks to measure.
    const split = (groups.length > 1 || this.clock.probe) && (cut !== undefined || defer);
    if (split && deposited) cut?.('deposit', this.clock.estimate('deposit'), 0);
    for (let g = 0; g < groups.length; g++) {
      if (split && !cut && g > 0) {
        this.deferred = groups.slice(g);
        this.deferredTs = ts;
        break;
      }
      this.encodeUnits(enc, groups[g]!, ts, layers);
      const pixels = this.groupPixels(groups[g]!);
      if (split && cut) cut('march', pixels * this.clock.msPerPixel, pixels, this.groupBand(groups[g]!));
      else this.frameMarch = { pixels: this.frameMarch.pixels + pixels, band: this.groupBand(groups[g]!) };
    }
  }

  /**
   * Deposit and resolve every level (coarsest first) in one timed pass, then march in another.
   * `cacheable` false (per-filter passes, whose emission differs) does not
   * accumulate. A supplementary `layer` keys the levels by its own emission;
   * without one, an uncached call always rebuilds.
   * The marches go in submits of at most SUBMIT_BUDGET_MS of GPU time: `cut`
   * submits what is encoded so far and continues in a new encoder. Without
   * `cut`, `defer` leaves the later groups for encodeGroup(); with neither,
   * every march is encoded here.
   * Returns which of the two passes ran; a skipped pass writes no timestamps.
   */
  encode(
    enc: GPUCommandEncoder,
    activeSlots: number,
    depositTimestamps: GPUComputePassTimestampWrites | undefined,
    marchTimestamps: GPUComputePassTimestampWrites | undefined,
    cacheable = true,
    layer = -1,
    cut?: SubmitCut,
    defer = false,
  ): { deposited: boolean; marched: boolean } {
    if (!this.ksPipes) return { deposited: false, marched: false };
    const depKey = this.depositKey(activeSlots, layer);
    const marchKey = this.marchKey(depKey);
    // Supplementary layers and the display march after them share the
    // levels and `half`. A layer whose inputs hold restores its own copy, so
    // a refining frame redoes neither the deposits nor the marches.
    const shared = this.enabled && (layer >= 0 || this.filtered);
    const kept = shared ? this.kept.get(layer) : undefined;
    const need = layer < 0 && this.converge ? DV_ACC_FRAMES : 1;
    if (kept && (this.fresh.delete(layer) || kept.key === marchKey) && kept.frames >= need) {
      for (let i = 0; i < 3; i++) {
        enc.copyTextureToTexture({ texture: kept.tex[i]! }, this.mean[i]!, [this.halfW, this.halfH, 1]);
        enc.copyTextureToTexture({ texture: kept.tex[i]! }, this.half[i]!, [this.halfW, this.halfH, 1]);
      }
      // A partial mean reaches the raster through the tent (encodeUnits);
      // a one-frame mean is frame 0's tent already.
      if (kept.frames > 1 && kept.frames < DV_ACC_FRAMES && this.tentBg) {
        const t = enc.beginComputePass();
        this.tent(t);
        t.end();
      }
      this.publish(enc);
      if (cacheable) {
        this.lastMarch = marchKey;
        this.filtered = false;
        this.accFrames = DV_ACC_FRAMES;
      } else {
        this.lastMarch = '';
        this.filtered = true;
      }
      return { deposited: false, marched: false };
    }
    const keyed = cacheable || layer >= 0;
    const deposit = !keyed || depKey !== this.lastDeposit;
    const march = deposit || shared || marchKey !== this.lastMarch;
    this.lastDeposit = keyed ? depKey : '';
    this.lastMarch = cacheable ? marchKey : '';
    const deposited = this.prepare(enc, layer, deposit, depositTimestamps, cut);
    if (march && cacheable) { this.starts++; this.nextPhase(); }
    if (cacheable && layer < 0 && this.fromSky(enc, cut)) return { deposited, marched: false };
    // A page holds light by direction and four depths, too coarse for a stored flow near the eye.
    if (this.pages && this.camera && this.enabled && cacheable && layer < 0 && !this.converge && !this.ownText) {
      this.pages.discs = this.pendingScene?.galaxies.map(g => ({ ...g.place, heights: this.heightsOf(g.ctx) })) ?? [];
      const key = this.closureKey = `${String(this.lutKey)}|${this.pendingScene?.key}|${this.tileReady}|${this.dustKey()}${this.shafts?.key ?? ''}`;
      if (march && (this.pages instanceof ClosureShells ? this.pages.frame(enc, this.camera, this.obsNow!, key, this.pagePieces(cut))
        : this.pages.frame(enc, this.camera, this.obsNow!, key, this.vt!.bindGroup()!, this.closureFillBg!, this.closureNearBg!, this.pagePieces(cut)))) {
        // The still camera's own mean starts from here, shown as far as it improves on the page.
        this.paged = true;
        this.accFrames = this.stillFrames = 0;
        this.filtered = false;
        return { deposited, marched: false };
      }
    }
    // Inside a galaxy a held camera is drawn from shells of its own, not from a mean of whole marches: those are as fine as the moving
    // picture, so nothing changes look when a move ends. An export still takes the mean.
    if (!march && this.pages instanceof ClosureShells && !this.ownText && this.camera && this.enabled && cacheable && layer < 0 && !this.deferred.length) {
      if (this.converge) { if (this.paged) { this.accFrames = this.stillFrames = 0; this.paged = false; } }
      else if (this.pages.hold(enc, this.camera, this.obsNow!, this.closureKey, this.pagePieces(cut))) {
        const done = this.pages.ready(this.camera, this.closureKey);
        this.paged ||= done;
        this.accFrames = done ? DV_ACC_FRAMES : 0;
        return { deposited, marched: false };
      }
    }
    if (this.averaged && layer < 0 && cacheable && this.enabled && !shared && !this.converge && !this.ownText && this.camera && (march || !this.paged) && !this.deferred.length && this.averageReady())
      return { deposited, marched: this.averageFrame(enc, march, marchTimestamps, cut) };
    if (march) this.paged = false;
    else if (this.pages instanceof ClosurePages && !this.ownText && this.camera && this.enabled && cacheable && layer < 0 && this.accFrames >= DV_ACC_FRAMES && !this.deferred.length)
      this.pages.still(enc, this.camera, this.obsNow!, this.closureKey, this.vt!.bindGroup()!, this.pagePieces(cut));
    // A change restarts the running mean; once it holds every frame, the
    // march stops and the result stays bit-identical.
    if (march) this.accFrames = this.stillFrames = 0;
    else if (!this.enabled || this.accFrames >= DV_ACC_FRAMES) return { deposited, marched: false };
    else if (!this.converge && ++this.stillFrames < DV_ACC_DELAY) return { deposited, marched: false };
    // Per-filter passes overwrite the levels and the march every frame, so
    // with supplementary filters the march cannot accumulate: frame 0 only,
    // then hold (unless a capture converges it here).
    if (!cacheable) this.filtered = true;
    // Amortise raster, telescope and presentation work over several
    // samples once the camera holds: as many as one submit's GPU budget
    // takes. A moving camera marches once. Preserve the jitter sequence.
    const plan = this.planBands();
    const batch = this.converge ? DV_ACC_FRAMES : this.accFrames ? plan.perSubmit : 1;
    const frames = cacheable ? Math.min(batch, DV_ACC_FRAMES - this.accFrames) : 1;
    const groups = marchGroups(this.accFrames, frames, plan);
    this.timedFrame = this.accFrames;
    this.accFrames += frames;
    this.lastFrame = this.accFrames - 1;
    // The dust's light for this eye and these bands: once, in the first march pass encoded next.
    this.lightDirty = true;
    this.encodeMarches(enc, groups, marchTimestamps, deposited, cut, defer);
    if (shared) {
      // The layer's copy holds the whole mean: after the last deferred group.
      const frames = this.accFrames;
      if (this.deferred.length) this.keepAfter = { layer, key: marchKey, frames };
      else this.keep(enc, layer, marchKey, frames);
    }
    if (cacheable && this.filtered) {
      this.filtered = false;
      this.accFrames = DV_ACC_FRAMES;
    }
    return { deposited, marched: true };
  }

  /** The one place that says whether this frame may read the far sky. Captures march, as they do with pages; stored flows and a moving disc are not in cl_build. */
  private usesSky(): boolean {
    // `carries`: gas carried off a disc, which comes with port-galaxies; a tree without the word carries none.
    return (this.farSky.on || this.bentRays) && this.enabled && !this.converge && !this.drawsFlows && !(this.vt as { carries?: boolean } | null)?.carries && !(this.vt as { studied?: boolean } | null)?.studied && !!this.camera && FarSky.fits(this.camera);
  }
  /** The planes from the far sky. False: the frame is marched, because the store is off, does not hold this view yet, or its shaders are being made. */
  private fromSky(enc: GPUCommandEncoder, cut?: SubmitCut): boolean {
    if (!this.farSky.on && !this.bentRays) { this.dropSky(); return false; }
    // A capture of the view marches, but its bent rays and mirrors still read what is kept.
    if (!this.usesSky()) { if (!this.converge) this.sky?.rest(); return false; }
    if (!this.pagesReady('distant') || !this.obsNow || !this.clipBuf || !this.tentBg) return false;
    if (!this.skyPipe) {
      this.skyAsked ??= farSkyPipe(this.device!, this.skyCode).then(p => { this.skyPipe = p; this.onReady?.(); }, (e: unknown) => console.error('The reader of the far sky did not compile; every camera marches.', e));
      return false;
    }
    const vt = this.vt!, key = `${String(this.lutKey)}|${this.pendingScene?.key}|${this.tileReady}|${this.nearKey}|${this.dustKey()}`;
    if (!this.sky) {
      this.sky = new FarSky(this.device!, { halton,
        light: (p, camera) => vt.lightFrame(p, this.starPeak!, `sky|${this.deposits}`, cameraEye(camera)),
        regions: { grid: (w, h) => this.regionGrid(w, h), group: (obs, acc, table, cells) => this.regionGroup(obs, acc, table, cells), fill: (p, group, cells) => this.fillRegions(p, group!, cells!) } },
        { clip: this.clipBuf, sampler: this.sampler!, peak: this.starPeak!, starMap: this.starMap!, starLayers: this.starLayers!, mapSampler: this.mapSampler!, blue: this.blue! },
        this.closurePipes!, this.skyPipe, this.farSky);
      this.skyBound = [];
    }
    const bound = [vt.eyeLight, this.half[0]!.texture, this.dustEmit];
    if (bound.some((x, i) => x !== this.skyBound[i])) { this.sky.bind(vt.eyeLight, this.dustEmit!, this.half.map(p => p.view)); this.skyBound = bound; }
    if (!this.sky.frame(enc, this.camera!, this.obsNow, key, vt.version, vt.settled, vt.bindGroup()!, this.pagePieces(cut), this.farSky.on)) return false;
    this.publish(enc);
    // Nothing is left to average; a frame that marches again begins anew.
    this.accFrames = DV_ACC_FRAMES; this.stillFrames = 0; this.filtered = false; this.lastMarch = '';
    return true;
  }

  private pagePieces(cut?: SubmitCut): Pieces | undefined {
    return cut && { ms: rays => this.clock.pageMs(rays), budget: SUBMIT_BUDGET_MS, cut: ms => cut('page', ms, 0) };
  }

  private keepAfter: { layer: number; key: string; frames: number } | null = null;
  private keep(enc: GPUCommandEncoder, layer: number, key: string, frames: number): void {
    let k = this.kept.get(layer);
    if (!k) {
      k = { key: '', frames: 0, tex: [0, 1, 2].map(() => this.device!.createTexture({
        label: 'dust march, kept',
        size: [this.halfW, this.halfH, 1],
        format: 'rgba32float',
        usage: GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST,
      })) };
      this.kept.set(layer, k);
    }
    const source = frames === 1 ? this.half : this.mean;
    for (let i = 0; i < 3; i++) {
      enc.copyTextureToTexture(source[i]!, { texture: k.tex[i]! }, [this.halfW, this.halfH, 1]);
    }
    k.key = key;
    k.frames = frames;
  }

  /** A caller that waits between submits encodes the deferred march groups one at a time. */
  get pendingGroups(): number {
    return this.deferred.length;
  }

  /** Encode the next deferred march group; returns its march pixels and band (for the submit's estimate). */
  encodeGroup(enc: GPUCommandEncoder): { pixels: number; band?: BandPart } {
    const group = this.deferred.shift();
    if (!group) return { pixels: 0 };
    this.encodeUnits(enc, group, this.deferredTs);
    if (!this.deferred.length) {
      this.deferredTs = undefined;
      const k = this.keepAfter;
      this.keepAfter = null;
      if (k) this.keep(enc, k.layer, k.key, k.frames);
    }
    return { pixels: this.groupPixels(group), band: this.groupBand(group) };
  }

  /** A banded march's group is one band of it: the clock times the march over its bands. */
  private groupBand(group: [number, number][]): BandPart | undefined {
    if (this.bandCount === 1) return undefined;
    const b = group[0]![1];
    return { first: b === 0, last: b === this.bandCount - 1 };
  }

  private groupPixels(group: [number, number][]): number {
    const bands = this.bandCount;
    return group.reduce((n, [, b]) => n + this.halfW * (bands > 1 ? Math.min(this.bandHeight, this.halfH - b * this.bandHeight) : this.halfH), 0);
  }

  /** Row offsets for this many bands of the current half-resolution height. */
  private ensureBands(bands: number): void {
    const rows = bands > 1 ? bandRows(this.halfH, bands) : this.halfH;
    this.bandCount = bands;
    this.bandHeight = rows;
  }

  private bandAt(y0: number): GPUBindGroup {
    let bg = this.bandBgs.get(y0);
    if (!bg) {
      const dev = this.device!, buffer = dev.createBuffer({ label: 'dust march, rows', size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      dev.queue.writeBuffer(buffer, 0, Uint32Array.of(y0, 0, 0, 0));
      this.bandBufs.push(buffer);
      this.bandBgs.set(y0, bg = dev.createBindGroup({ layout: this.bandLayout!, entries: [{ binding: 0, resource: { buffer } }] }));
    }
    return bg;
  }

  /** Rows [y0, y0 + rows) of a march by its one kernel, while the split ones are not there. Wrapped by captures like ksMarch. */
  private mainMarch(p: GPUComputePassEncoder, mBg: GPUBindGroup, y0: number, rows: number, width: number, pipes: { main: GPUComputePipeline }, at = (y: number) => this.bandAt(y)): void {
    p.setPipeline(pipes.main);
    p.setBindGroup(0, mBg);
    p.setBindGroup(1, this.vt!.bindGroup()!);
    p.setBindGroup(2, at(y0));
    p.dispatchWorkgroups(Math.ceil(width / 16), Math.ceil(rows / 2), 1);
  }

  /** Rows [y0, y0 + rows) of a march by the split kernels, in stripes, over a plane `width` wide. Captures on a shared graphics chip wrap this to cut a march finer. */
  private ksMarch(p: GPUComputePassEncoder, mBg: GPUBindGroup, y0: number, rows: number, width: number, pipes?: Partial<MarchKernels>): void {
    const kp = { ...this.ksPipes!, ...pipes };
    if (!this.ksPrepBg) {
      this.ksPrepBg = this.device!.createBindGroup({
        layout: kp.prepScan.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.ksWorkBuf! } },
          { binding: 1, resource: { buffer: this.ksIndirectBuf! } },
        ],
      });
    }
    const vBg = this.vt!.bindGroup()!;
    const pBg = this.ksPrepBg;
    const ind = this.ksIndirectBuf!;
    const sStep = Math.max(this.ksStripeRows, 2);
    for (let sy = 0; sy < rows; sy += sStep) {
      const sRows = Math.min(sStep, rows - sy);
      const sBg = this.ksStripeBg(y0 + sy, sRows, width);
      const gx = Math.ceil(width / 16);
      const gy = Math.ceil(sRows / 2);
      p.setPipeline(kp.classify);
      p.setBindGroup(0, mBg);
      p.setBindGroup(1, vBg);
      p.setBindGroup(2, sBg);
      p.dispatchWorkgroups(gx, gy, 1);
      p.setPipeline(kp.tail);
      p.dispatchWorkgroups(Math.ceil(gx / 8), Math.ceil(gy / 16), 1);

      p.setPipeline(kp.prepScan);
      p.setBindGroup(0, pBg);
      p.dispatchWorkgroups(1, 1, 1);

      p.setBindGroup(0, mBg);
      p.setBindGroup(1, vBg);
      p.setBindGroup(2, sBg);
      p.setPipeline(kp.light);
      p.dispatchWorkgroupsIndirect(ind, 0);
      p.setPipeline(kp.dense1);
      p.dispatchWorkgroupsIndirect(ind, 16);
      p.setPipeline(kp.denseN);
      p.dispatchWorkgroupsIndirect(ind, 32);
      p.setPipeline(kp.prim);
      p.dispatchWorkgroupsIndirect(ind, 48);
    }
  }

  /**
   * One submit's march work: whole marches, or one row band of a march. The
   * first march carries the timestamps (begin on its first band, end on its
   * last); each completed march updates the mean. The frame's last march
   * leaves the raster's set holding the mean, through the tent until every
   * frame is in it.
   *
   * A partial mean is never shown raw: a mean of some of the 16 frames is a
   * different stratum per texel (dust-volume-jitter.wgsl dv_jitter), whose
   * grain the tent softens. A device whose submit budget takes one march a frame shows
   * every partial mean in turn, so the lattice would crawl for a second or
   * more after each camera stop.
   */
  private encodeUnits(enc: GPUCommandEncoder, units: [number, number][],
    marchTimestamps: GPUComputePassTimestampWrites | undefined, layers?: { pipes: MarchKernels; bg: GPUBindGroup }): void {
    const bands = this.bandCount;
    this.bindTable();
    let publish = false;
    for (const [j, b] of units) {
      const last = b === bands - 1;
      const first = j === this.timedFrame;
      const ts = !first || !marchTimestamps ? undefined : bands === 1 ? marchTimestamps : {
        querySet: marchTimestamps.querySet,
        beginningOfPassWriteIndex: b === 0 ? marchTimestamps.beginningOfPassWriteIndex : undefined,
        endOfPassWriteIndex: last ? marchTimestamps.endOfPassWriteIndex : undefined,
      };
      const p = enc.beginComputePass({ label: 'dust march', timestampWrites: ts && (ts.beginningOfPassWriteIndex !== undefined || ts.endOfPassWriteIndex !== undefined) ? ts : undefined });
      const y0 = b * this.bandHeight;
      const rows = bands > 1 ? Math.min(this.bandHeight, this.halfH - y0) : this.halfH;
      if (this.lightDirty) {
        // Inside the march's (timed) pass: the light is part of the march's cost.
        this.lightDirty = false;
        this.lightTable(p);
      }
      if (this.useKernels()) {
        this.ksMarch(p, layers?.bg ?? this.marchBgs[j]!, y0, rows, this.halfW, layers?.pipes ?? (this.carries ? this.carriedPipes! : this.studyKernels ?? (this.drawsFlows ? this.flowPipes! : undefined)));
      } else {
        this.mainMarch(p, this.marchBgs[j]!, y0, rows, this.halfW, { main: this.carries ? this.carriedPipes!.main : this.studyKernels ? this.studyKernels.main : this.drawsFlows ? this.flowPipes!.main : this.marchPipe! });
      }
      // Several layers go through the tent one at a time (encodeLayers).
      if (j === 0 && last && !layers) {
        this.tent(p);
      }
      p.end();
      if (!last) continue;
      if (this.pages && (!this.paged || j === DV_ACC_FRAMES - 1)) publish = true;
      // Phase zero already published the tent. Phase one reads that
      // result even across submit boundaries, then leaves the mean in place.
      const settle = this.pages instanceof ClosurePages && this.paged && !layers && j === this.lastFrame && j < DV_ACC_FRAMES - 1 ? this.pages : null;
      if (j === 0) {
        if (settle) settle.settle(enc, this.camera!, this.obsNow!, this.settle[0]!);
        continue;
      }
      if (j > 1) {
        for (let i = 0; i < 3; i++) {
          enc.copyTextureToTexture(this.half[i]!, this.mean[i]!, [this.halfW, this.halfH, 1]);
        }
      }
      if (settle) {
        // Mixed with the page, the partial mean errs less raw than through the tent.
        if (j === 1) this.mean.forEach((p, i) => enc.copyTextureToTexture(p, this.half[i]!, [this.halfW, this.halfH, 1]));
        settle.settle(enc, this.camera!, this.obsNow!, this.settle[j]!);
      } else if (j === this.lastFrame && j < DV_ACC_FRAMES - 1) {
        const t = enc.beginComputePass();
        this.tent(t);
        t.end();
      }
    }
    if (publish && !layers) this.publish(enc);
  }

  /** With pages the raster reads their planes: bring the march's there. */
  private publish(enc: GPUCommandEncoder): void {
    if (this.pages) this.shownPlanes.forEach((p, i) => enc.copyTextureToTexture(this.half[i]!, p, [this.halfW, this.halfH, 1]));
    this.paged = false;
  }

  /** Settings of the average by layers; null: off, and the tent and the mean of whole marches serve. Set before each frame. */
  averaged: LayerSettings | null = null;
  private layersCode = { march: '', average: '', rays: '' };
  private averageLayout: GPUBindGroupLayout | null = null; private unitLayout: GPUBindGroupLayout | null = null;
  private unitBgs = new Map<string, GPUBindGroup>(); private unitBufs: GPUBuffer[] = [];
  /** Rays of the last frame marched by layers, for measurements. */
  layerRays = 0;
  private averageAsked?: Promise<void>;
  private averagePipes: { march: GPUComputePipeline; average: LayerPipes } | null = null;
  private average: DustLayers | null = null;
  private averageAcc: GPUBuffer | null = null; private averageBg: GPUBindGroup | null = null;
  private averageCount = 0; private averageStill = 0; private averageLooks = 0; private averageEye: CameraState | null = null;
  private readonly hiddenCones = new Float32Array(8);
  /** Its pipelines are asked for when they are first wanted; until they are there the march goes on as without it. */
  private averageReady(): boolean {
    if (this.averagePipes) return true;
    const dev = this.device!, module = () => dev.createShaderModule({ code: this.layersCode.march, label: 'dust march, by layers' });
    this.averageAsked ??= Promise.all([computePipeline(dev, 'dust march by layers', { label: 'dust march, by layers', compute: { module: module(), entryPoint: 'ly_march', constants: { DV_SEGMENTED: 1, DV_APART: 1 } },
      layout: dev.createPipelineLayout({ bindGroupLayouts: [this.averageLayout!, this.vt!.layout, this.unitLayout!] }) }), layerPipes(dev, this.layersCode.average, this.layersCode.rays)])
      .then(([march, average]) => { this.averagePipes = { march, average }; this.lastMarch = ''; this.onReady?.(); }, (e: unknown) => console.error('The average by layers did not compile; the march goes on without.', e));
    return false;
  }
  /** One frame marched by layers and taken into their average, moving and still alike; a still view until the history is full. False: nothing was left to do. */
  private averageFrame(enc: GPUCommandEncoder, march: boolean, ts?: GPUComputePassTimestampWrites, cut?: SubmitCut): boolean {
    const s = this.averaged!, camera = this.camera!, obs = this.obsNow!, dev = this.device!;
    if (march) this.averageStill = this.averageLooks = 0;
    if (this.averageLooks >= s.length) { this.accFrames = DV_ACC_FRAMES; return false; }
    this.average ??= new DustLayers(dev, this.halfW, this.halfH, this.averagePipes!.average, this.mean.map(p => p.view), this.half.map(p => p.view));
    // A first picture has no history to lean on.
    const one = this.averageEye && this.average.begun ? raysAtRest(raysInMotion(s.one, this.averageStill ? 0 : slideOf(this.averageEye, camera, LAYER_EDGES[1])), this.averageStill) : 1;
    this.averageStill++; this.averageLooks += 1 / one;
    this.averageAcc ??= dev.createBuffer({ label: 'dust march, by layers', size: ACC_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.lightDirty = true;
    this.bindTable();
    this.averageBg ??= this.marchBindGroup(this.averageLayout!, this.averageAcc, this.mean.map(p => p.view), this.half, this.dustEmit!, this.starPeak!, this.vt!.eyeLight, this.obsBuffer!, this.regionTex!, this.average.light);
    this.averageCount = (this.averageCount + 1) % 4096;
    // The narrow filter: depth is averaged here, and the wide one would leave its darkening (docs/reconstruction.md).
    dev.queue.writeBuffer(this.averageAcc, 0, Float32Array.of(...layerJitter(this.averageCount), 1, 0.03, 1, ...DV_READS, 0, 0, 0, 0, ...this.hiddenCones, this.regionCells.tile, ...DV_HII_READS, 0, ...new Array<number>(8).fill(0)));
    const across = Math.ceil(this.halfW / 16), pairs = one > 1 ? this.average.rays.allot(enc, one, s.spare) : Math.ceil(this.halfH / 2);
    const by = this.pagePieces(cut), ms = by ? by.ms(this.layerRays = pairs * across * UNIT_RAYS) : 0;
    for (const [from, n] of by ? pieces(pairs, ms, by.budget) : [[0, pairs] as const]) {
      const first = from === 0, last = from + n >= pairs;
      const p = enc.beginComputePass({ label: 'dust march, by layers', ...(ts && (first || last) && { timestampWrites: { querySet: ts.querySet,
        ...(first && { beginningOfPassWriteIndex: ts.beginningOfPassWriteIndex }), ...(last && { endOfPassWriteIndex: ts.endOfPassWriteIndex }) } }) });
      if (first) this.lightTable(p);
      this.mainMarch(p, this.averageBg, 2 * from, one > 1 ? 2 * n : Math.min(2 * n, this.halfH - 2 * from), this.halfW, { main: this.averagePipes!.march }, y0 => this.unitsAt(y0, one > 1));
      p.end();
      by?.cut(ms * n / pairs);
    }
    const key = `${String(this.lutKey)}|${this.pendingScene?.key}|${this.tileReady}|${this.dustKey()}`;
    this.average.encode(enc, viewPose(camera), !this.averageEye || jumped(this.averageEye, camera), key, obs[29]!, [obs[36]!, obs[37]!, obs[38]!], s, one);
    this.averageEye = structuredClone(camera);
    this.publish(enc);
    this.paged = this.filtered = false;
    this.accFrames = Math.max(1, Math.floor(DV_ACC_FRAMES * this.averageLooks / s.length));
    return true;
  }

  /** Rows from y0 of the picture, or of the list of units. */
  private unitsAt(y0: number, list: boolean): GPUBindGroup {
    const key = `${y0}|${list}`;
    let bg = this.unitBgs.get(key);
    if (!bg) {
      const buffer = this.device!.createBuffer({ label: 'dust march by layers, rows', size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      this.device!.queue.writeBuffer(buffer, 0, Uint32Array.of(y0, Number(list), 0, 0));
      this.unitBufs.push(buffer);
      this.unitBgs.set(key, bg = this.device!.createBindGroup({ layout: this.unitLayout!, entries: [{ binding: 0, resource: { buffer } }, { binding: 1, resource: { buffer: this.average!.rays.list } }] }));
    }
    return bg;
  }
  private dropAverage(): void {
    this.average?.destroy(); this.average = null; this.averageBg = null;
    for (const b of this.unitBufs) b.destroy();
    this.unitBufs = []; this.unitBgs.clear();
  }

  /** Heights of a galaxy's layers, worked out once for each. */
  private heights = new WeakMap<GalaxyStructureContext, (r: number) => [number, number]>();
  private heightsOf(ctx: GalaxyStructureContext): (r: number) => [number, number] {
    let f = this.heights.get(ctx);
    if (!f) this.heights.set(ctx, f = layerHeights(ctx));
    return f;
  }

  /** What a page depends on besides the camera and the tree's refinement. */
  private dustKey(): string {
    const o = this.obsNow!, counts = new Uint32Array(o.buffer, o.byteOffset + 240, 4);
    return [o[27], o[31], o[36], o[37], o[38], o[39], counts[2], counts[3], this.halfW, this.halfH].join();
  }
}
