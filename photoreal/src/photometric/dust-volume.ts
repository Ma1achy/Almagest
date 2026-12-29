/**
 * The volume march. Dust, gas, their scattered light and IR are read through
 * the sparse brick tree (volume/host.ts, VolumeSampler); unresolved
 * starlight from the stellar field (stellar-field.wgsl) at each sample, its
 * disc modulation read from a face-on star map filled once per system
 * version (stellar-source.wgsl). One march integrates both and records
 * transmittance for point stars.
 */
import { cameraEye, type CameraState } from '../rosse-core/camera';
import { LUT_N, LUT_NA } from './physics/dust/gamer';
import { blueNoiseRanks } from './generated/blue-noise';
import gamerLutUrl from './physics/data/gamer-lut.r16f?url';
import { stellarPattern, STELLAR_PATTERN_FLOATS } from './stellar-volume';
import type { GalaxyStructureContext } from './subsystems/galaxy-field';
import { GpuClock, bandRows, marchGroups, marchPlan, type BandPart, type SubmitCut } from './gpu/submit-budget';
import { lightLayers, LAYER_PEAK_WORDS, LAYER_SPECTRA_WORDS, MAX_LIGHT_LAYERS } from './light-layers';
import { VtHost, type VtSceneInput } from './volume/host';

export const DV_N = 128;
export const DV_NZ = 64;
export const DV_LEVELS = 6;
/** Max 16x2 tiles per kernel-split stripe (394 * 4 * 80000 = 120.2 MiB < 128 MiB default WebGPU limit). */
const KS_MAX_TILES = 80000;
const KS_TILE_U32S = 394; // 1 tile_cls + 4 tile queues + 384 Tile-SoA m_cross[24] (half floats) + 5 noise fade depths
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
/** The march's planes: depths at each seventh of the column (two planes), then tau and emission. */
const PLANE_FORMATS = ['rgba16float', 'rgba16float', 'rgba32float'] as const;
const KERNELS = { classify: 'ks_classify', tail: 'ks_tail', light: 'ks_light', dense1: 'ks_dense1', denseN: 'ks_denseN', prim: 'ks_prim' } as const;
type MarchKernels = Record<keyof typeof KERNELS, GPUComputePipeline>;
interface LayerSet {
  key: string;
  /** Packet emission, band spectra with opacities, and light froxels of every layer. */
  emit: GPUBuffer; peak: GPUBuffer; froxel: GPUTexture;
  /** tau and emission per layer. */
  out: GPUTexture;
  bg: GPUBindGroup | null;
}

/** Texels of the march to a texel of the cut map. */
const CUT_TILE = 32;
/** Kiloparsecs to a scene unit. */
const KPC_PER_UNIT = 4.727272727272727;
/** ObsUniform (splat-types.wgsl). */
const OBS_BYTES = 304;
/** Texel of its block (a power of two wide) that a ray visits in frame n: neighbouring frames far apart, every texel once a cycle. */
function raySite(block: number, n: number): [number, number] {
  let x = 0, y = 0;
  for (let b = block / 2, m = n; b >= 1; b /= 2, m >>= 2) { x += b * [0, 1, 1, 0][m & 3]!; y += b * [0, 1, 0, 1][m & 3]!; }
  return [x, y];
}
interface RateSet {
  key: string;
  cuts: GPUTexture;
  /** Per layer: ray spacing, size, planes (knots, tau and light, depth moments) and march bind group. */
  layers: { block: number; w: number; h: number; planes: GPUTexture[]; bg: GPUBindGroup; stripes: { rows: number; bg: GPUBindGroup }[]; buffers: GPUBuffer[] }[];
  /** From the back: puts layer i in front of what lies behind it. */
  compose: { bg: GPUBindGroup; w: number; h: number; planes: GPUTexture[]; grid: GPUBuffer }[];
  /** Cuts placed by recent frames: the averaged light of each thinned layer, then the cut map. */
  auto?: { was: GPUBuffer; aims: GPUBuffer[]; history: { bg: GPUBindGroup; w: number; h: number; from: GPUTexture; to: GPUTexture }[];
    control: GPUBindGroup; next: GPUTexture; mw: number; mh: number };
}

/** ?farRays=2.9,10.5 fixes the cuts; ?farRays=auto,0.05 places them per tile. */
function defaultFarRays(): { cuts: number[]; aim?: number } {
  const v = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('farRays');
  if (!v) return { cuts: [] };
  const n = v.split(',').map(Number).filter(x => x > 0);
  return v.startsWith('auto') ? { cuts: [4.8, 14.4], aim: n[0] ?? 0.05 } : { cuts: n };
}

function defaultKernelSplit(): boolean {
  if (typeof location === 'undefined') return true;
  return new URLSearchParams(location.search).get('kernelSplit') !== '0';
}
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
 * The march's dust filter, as a fraction of the spacing of its dust samples. A
 * narrower one lets too much light through: each sample stands for its whole
 * stretch of ray, and the mean of exp(-tau) over scattered tau is too bright
 * (0.03 on settled frames made the view from the Sun 19% too bright).
 */
export const DV_FILTER = 0.12;
/**
 * The fine dust walk (dust-volume-march.wgsl DvAcc walk): most dust samples a
 * step, the share of the picture's error each may carry, samples a pixel
 * footprint of ray, and its step length against the plain march's.
 */
export const DV_WALK = [64, 0.012, 1, 2] as const;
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
  layers: string;
  rate: string;
}

export class DustVolume {
  private device: GPUDevice | null = null;
  /**
   * Face-on star map (stellar-source.wgsl): the disc's in-plane modulation
   * over the galaxy box, SS_MAP texels a side, box-filtered mips.
   */
  private starMap: GPUTexture | null = null;
  private mapSampler: GPUSampler | null = null;
  /** The map must be refilled (its pattern or extent changed). */
  private mapDirty = true;
  private modelKeys!: GPUBuffer;
  private mapHalf = 0;
  /** Per light-group region and population: volume integral and moments. */
  private basis: GPUBuffer | null = null;
  private partialSums: GPUBuffer | null = null;
  private spectraMergePipe: GPUComputePipeline | null = null;
  private sourcePipes: { check: GPUComputePipeline; map: GPUComputePipeline; mip: GPUComputePipeline; basis: GPUComputePipeline; regions: GPUComputePipeline } | null = null;
  private sourceBgs: { check: GPUBindGroup; map: GPUBindGroup; mips: GPUBindGroup[]; basis: GPUBindGroup; regions: GPUBindGroup } | null = null;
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
  radiation: GPUBuffer | null = null;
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
  /** The march's rate where every ray is marched whole. */
  private wholeRate: GPUBuffer | null = null;
  private ksMaxTiles = 0;
  /** Split the march by work (light / dense-no-prim / prim) via indirect dispatch. ON by default; ?kernelSplit=0 reverts to monolithic. */
  kernelSplit = defaultKernelSplit();
  private spatialPipe: GPUComputePipeline | null = null;
  private composePipe: GPUComputePipeline | null = null;
  private ratePipes: { history: GPUComputePipeline; control: GPUComputePipeline } | null = null;
  /**
   * Depths (kpc along the view axis) from which the march's rays are 2, 4, 8
   * texels apart, on frames that march once; empty marches every ray whole.
   * `fp` and `step` widen a layer's dust filter and lengthen its steps, by layer.
   * `whole` keeps every ray in every layer (the cost of layering alone). `aim` lets
   * recent frames place the cuts per tile (dust-volume-rate.wgsl): the share
   * of the picture's light that detail lost between rays may be.
   */
  farRays: { cuts: number[]; fp?: number[]; step?: number[]; whole?: boolean; aim?: number; rotate?: boolean } = defaultFarRays();
  /** Thinned marches so far: which texel of its block each ray visits next (farRays.rotate). */
  rayFrame = 0;
  private rateSet: RateSet | null = null;
  /** The 3 x 3 tent publishes from mean into the raster's set. */
  private tentBg: GPUBindGroup | null = null;
  /** One march bind group per accumulated frame (its jitter and blend target). */
  private marchBgs: GPUBindGroup[] = [];
  /** First row of each row band (group 1 of the march). Band 0 starts at row 0. */
  private bandBufs: GPUBuffer[] = [];
  private bandBgs: GPUBindGroup[] = [];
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
  private marchCode = '';
  private marchLayout: GPUBindGroupLayout | null = null;
  private bandLayout: GPUBindGroupLayout | null = null;
  private layersLayout: GPUBindGroupLayout | null = null;
  /** Reprojection depth of this frame's march (reconstruction contract; not accumulated). */
  depth: GPUTexture | null = null;
  /**
   * Light froxel (FRAME-ARCH 5; march light_froxel): `cells` across the
   * view (a fixed angular cell, so the cost does not grow with the device
   * pixel ratio), `slices` log-spaced in depth. Budget parameters (phone,
   * raw mode: more cells and slices), one pipeline. `tile` is the resulting
   * cell width in half-resolution texels.
   */
  froxel = { cells: 48, slices: 128, tile: 16 };
  private froxelTex: GPUTexture | null = null;
  private froxelLayout: GPUBindGroupLayout | null = null;
  private froxelPipe: GPUComputePipeline | null = null;
  private froxelBg: GPUBindGroup | null = null;
  /** The froxel must be filled before the next march dispatch (the camera, bands or tree may have changed). */
  private froxelDirty = true;
  private eye: [number, number, number] = [0, 0, 0];
  private velocity: [number, number, number] = [0, 0, 0];
  private eyeAt = -1;
  private obsNow: Float32Array | null = null;
  private volNow: Float32Array | null = null;
  private pendingScene: VtSceneInput | null = null;
  /** Telemetry runs: count spans, samples and step caps (VT_FLAG_COUNT). */
  vtCount = false;
  /** The stellar grid has deposited at least once (its regions light the tree). */
  private radiationValid = false;
  /**
   * The raster reads `half`. The first tent writes the one-sample mean
   * there directly. Phase one consumes it and writes `mean`. Later phases
   * read `mean` and write `half` before saving the updated mean.
   */
  private half: GPUTexture[] = [];
  private mean: GPUTexture[] = [];
  /**
   * With supplementary filters every layer publishes into `half` over levels
   * deposited with its own emission. Each layer (the display pass is -1)
   * keeps a copy of its mean, the march key and the phases it holds.
   */
  private kept = new Map<number, { key: string; frames: number; tex: GPUTexture[] }>();
  /** Layers whose copy the shared march just wrote: good for one read, whatever the tree did since. */
  private fresh = new Set<number>();
  /** Kernels of the march that carries several layers, by layer count ('wait' while they compile). */
  private layerPipes = new Map<number, 'wait' | MarchKernels>();
  /** One slot per layer for what the shared march reads and writes apart from the display's own march. */
  private layerSet: LayerSet | null = null;
  private obsBuffer: GPUBuffer | null = null;
  /** Frames in the running mean since the march inputs last changed. */
  private accFrames = 0;
  /** Display frames since the march inputs last changed. */
  private stillFrames = 0;
  /** Readback captures and snapshots run every accumulated frame in one frame. */
  converge = false;
  /** A per-filter (uncached) march ran since the last cached one. */
  private filtered = false;
  private halfW = 0;
  private halfH = 0;
  dustEmit: GPUBuffer | null = null;
  private emitCap = 0;
  /** DustClip: levels (lv, cfg) then the stellar pattern. */
  private stellarModels: Float32Array[]=[]; private starCount=1; private readonly clipF32 = new Float32Array(28 + STELLAR_PATTERN_FLOATS);
  private armContext?: GalaxyStructureContext;
  private pattern = stellarPattern();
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
   */
  noteInputs(vol: Float32Array | null, obs: Float32Array, optics: Float32Array, eye: readonly number[]): void {
    this.obsNow = obs;
    this.volNow = vol;
    const counts = new Uint32Array(obs.buffer, obs.byteOffset + 240, 4);
    const j = (a: Float32Array) => Array.prototype.join.call(a);
    // Deposit: enable dust (31), supplementary LUT (27), k(lambda) and the
    // provenance filter (36..39), active count, mode and debug word.
    let dep = `${obs[71]}|${obs[27]},${obs[31]}|${j(obs.subarray(36, 40))}|${counts[2]},${counts[3]}`;
    // Not the exposure (reserved0.w) or the noise seed (counts.y).
    this.marchKeyIn = `${vol ? j(vol) : ''}|${j(obs.subarray(0, 32))}|${obs[48]},${obs[49]},${obs[50]}`;
    // Detection uses range and the fixed instrument, independent of
    // orientation, subpixel phase, the live meter and detector noise.
    dep += `|${eye}|${obs[28]},${obs[29]},${obs[49]},${optics[1]}|${j(optics.subarray(16,28))}`;
    this.depKeyIn = dep;
  }

  init(
    device: GPUDevice,
    shaders: DustVolumeShaders,
  ): void {
    this.device = device;
    this.starPeak = device.createBuffer({ size: 512, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
    this.clipBuf = device.createBuffer({ size: 4*this.clipF32.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.sampler = device.createSampler({
      magFilter: 'linear', minFilter: 'linear',
      addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge', addressModeW: 'clamp-to-edge',
    });
    const C = GPUShaderStage.COMPUTE;
    const pipe = (code: string) => device.createComputePipeline({
      layout: 'auto',
      compute: { module: device.createShaderModule({ code }), entryPoint: 'main' },
    });
    const buf = (binding: number, type: GPUBufferBindingType): GPUBindGroupLayoutEntry => ({ binding, visibility: C, buffer: { type } });
    this.spectraLayout = device.createBindGroupLayout({ label: 'stellar spectra', entries: [
      buf(0, 'uniform'), buf(1, 'uniform'), buf(3, 'read-only-storage'), buf(5, 'read-only-storage'),
      buf(6, 'storage'), buf(11, 'storage'), buf(12, 'storage'),
    ] });
    const spectraModule = device.createShaderModule({ code: shaders.spectra, label: 'stellar spectra' });
    const spectraPipe = (entryPoint: string) => device.createComputePipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [this.spectraLayout!] }),
      compute: { module: spectraModule, entryPoint },
    });
    this.spectraPipe = spectraPipe('spectra');
    this.spectraMergePipe = spectraPipe('spectra_merge');
    this.partialSums = device.createBuffer({ size: 4 * SPECTRA_SLICES * 10 * 16, usage: GPUBufferUsage.STORAGE });
    this.radiation = device.createBuffer({ size: 64 * 32, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    // The star map and the light groups' sources (stellar-source.wgsl).
    const mips = Math.log2(SS_MAP) + 1;
    this.starMap = device.createTexture({ label: 'star map', size: [SS_MAP, SS_MAP, 4], format: 'rgba16float', mipLevelCount: mips,
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING });
    this.mapSampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear',
      addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
    this.basis = device.createBuffer({ size: 4 * 16 * 8 * 32, usage: GPUBufferUsage.STORAGE });
    const src = device.createShaderModule({ code: shaders.source, label: 'stellar source' });
    const sp = (entryPoint: string) => device.createComputePipeline({ layout: 'auto', compute: { module: src, entryPoint } });
    const pipes = this.sourcePipes = { check: sp('check_model'), map: sp('star_map'), mip: sp('star_mip'), basis: sp('star_basis'), regions: sp('star_regions') };
    const level = (m: number) => this.starMap!.createView({ baseMipLevel: m, mipLevelCount: 1 });
    // ModelKey per system: two flags, eight vec4s.
    this.modelKeys = device.createBuffer({
      size: 4 * (2 + 8 * 4) * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.sourceBgs = {
      check: device.createBindGroup({ layout: pipes.check.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: this.clipBuf! } }, { binding: 7, resource: { buffer: this.modelKeys } }] }),
      map: device.createBindGroup({ layout: pipes.map.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: this.clipBuf! } }, { binding: 3, resource: level(0) }] }),
      mips: Array.from({ length: mips - 1 }, (_, m) => device.createBindGroup({ layout: pipes.mip.getBindGroupLayout(0), entries: [
        { binding: 3, resource: level(m + 1) }, { binding: 4, resource: level(m) }] })),
      basis: device.createBindGroup({ layout: pipes.basis.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: this.clipBuf! } }, { binding: 7, resource: { buffer: this.modelKeys } },
        { binding: 4, resource: this.starMap.createView() }, { binding: 5, resource: this.mapSampler },
        { binding: 6, resource: { buffer: this.basis } }] }),
      regions: device.createBindGroup({ layout: pipes.regions.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: this.clipBuf! } }, { binding: 1, resource: { buffer: this.starPeak! } },
        { binding: 2, resource: { buffer: this.radiation } },
        { binding: 6, resource: { buffer: this.basis } }] }),
    };
    this.marchCode = shaders.march;
    const tex = (binding: number, sampleType: GPUTextureSampleType, viewDimension: GPUTextureViewDimension): GPUBindGroupLayoutEntry =>
      ({ binding, visibility: C, texture: { sampleType, viewDimension } });
    const store = (binding: number, format: GPUTextureFormat): GPUBindGroupLayoutEntry =>
      ({ binding, visibility: C, storageTexture: { access: 'write-only', format, viewDimension: '2d' } });
    const marchEntries: GPUBindGroupLayoutEntry[] = [
      buf(0, 'uniform'), buf(1, 'uniform'),
      { binding: 9, visibility: C, sampler: { type: 'filtering' } },
      buf(6, 'read-only-storage'), buf(10, 'read-only-storage'),
      store(12, PLANE_FORMATS[0]), store(13, PLANE_FORMATS[1]), store(14, PLANE_FORMATS[2]),
      tex(20, 'float', '2d-array'), { binding: 21, visibility: C, sampler: { type: 'filtering' } },
      buf(26, 'uniform'),
      tex(27, 'unfilterable-float', '2d'), tex(28, 'unfilterable-float', '2d'), tex(29, 'unfilterable-float', '2d'),
      store(30, 'rgba32float'), buf(31, 'uniform'),
      tex(32, 'float', '3d'),
    ];
    this.marchLayout = device.createBindGroupLayout({ label: 'dust march', entries: marchEntries });
    this.layersLayout = device.createBindGroupLayout({ label: 'dust march, layers', entries: marchEntries.map(e => e.binding === 14
      ? { ...e, storageTexture: { ...e.storageTexture!, viewDimension: '2d-array' } } : e) });
    this.froxelLayout = device.createBindGroupLayout({ label: 'light froxel', entries: [
      buf(0, 'uniform'), buf(26, 'uniform'),
      { binding: 33, visibility: C, storageTexture: { access: 'write-only', format: 'rgba16float', viewDimension: '3d' } },
    ] });
    this.bandLayout = device.createBindGroupLayout({ label: 'dust march band', entries: [buf(0, 'uniform')] });
    this.ksBandLayout = device.createBindGroupLayout({ label: 'dust march ks band', entries: [buf(0, 'uniform'), buf(1, 'storage'), buf(2, 'uniform')] });
    this.spatialPipe = pipe(shaders.spatial);
    this.composePipe = pipe(shaders.layers);
    const rateModule = device.createShaderModule({ code: shaders.rate, label: 'march rates' });
    const ratePipe = (entryPoint: string) => device.createComputePipeline({ layout: 'auto', compute: { module: rateModule, entryPoint } });
    this.ratePipes = { history: ratePipe('history'), control: ratePipe('control') };
    this.wholeRate = device.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(this.wholeRate, 0, Float32Array.of(1, 0, 0, CUT_TILE, 1, 1, 0, 0));
    device.queue.writeBuffer(this.wholeRate, 4, Uint32Array.of(0, 1));
    for (let j = 0; j < DV_ACC_FRAMES; j++) {
      const b = device.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      // cfg: the field filter as a fraction of the sample spacing; step scale 1;
      // the light froxel's cell width in half-resolution texels.
      device.queue.writeBuffer(b, 0, Float32Array.of(...dvJitter(j), 1 / (j + 1), DV_FILTER, 1, 0, 0, ...DV_WALK));
      this.accBufs.push(b);
    }
    this.ensureHalf(64, 64);
    // GAMER filter LUT (physics/dust/gamer.ts): ln(G / M) over (|z_r|, sigma_u, alpha).
    this.tile = device.createTexture({
      size: [LUT_N, LUT_N, LUT_NA], dimension: '3d', format: 'r16float', mipLevelCount: 1,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    // Blue-noise ranks that rotate the march's step offset per texel
    // (dv_jitter). A uniform: the march has no sampled-texture slot left.
    const ranks = blueNoiseRanks();
    this.blue = device.createBuffer({ size: ranks.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(this.blue, 0, ranks);
    // Baked at build time (tools/gamer-lut.ts), 128 KiB. Until it arrives the
    // field is flat (unit mean), which is the right image for that moment.
    void fetch(gamerLutUrl).then(r => r.arrayBuffer()).then(buf => {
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
      globalThis.dispatchEvent?.(new Event('rosse:dust-field-ready'));
    }).catch(() => { /* keep the flat field */ });
  }

  /** Resolves once the tree's current scene is built (its gas maps), so the next frame marches it. */
  async whenBuilt(): Promise<void> {
    await this.vt?.whenBuilt();
  }

  /** The scene the tree is built for (asynchronous; the march reads the previous one until it is ready). */
  setScene(inp: VtSceneInput): void {
    this.pendingScene = inp;
    this.vt?.setScene(inp);
  }

  /** The band tables of the display and the supplementary filters (dust IR per table). */
  setLuts(tables: Float32Array[], key: string): void {
    this.vt?.setLuts(tables, key);
    this.lutTables = { tables, key };
    if (tables.length === 1) this.freeLayerSet();
  }
  private lutTables: { tables: Float32Array[]; key: string } | null = null;

  /** Per-splat emission buffer written by the cull. Returns true when reallocated. */
  ensureEmit(cap: number): boolean {
    if (this.dustEmit && this.emitCap >= cap) return false;
    this.dustEmit?.destroy();
    // Two words per packet: emission (and the scattered light, once added), then F and S.
    this.dustEmit = this.device!.createBuffer({ size: Math.max(cap, 1) * 32, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    this.emitCap = cap;
    this.invalidate();
    return true;
  }

  /** Half-resolution march outputs. Returns true when reallocated. */
  ensureHalf(w: number, h: number): boolean {
    if (this.half.length && this.halfW === w && this.halfH === h) return false;
    for (const t of [...this.half, ...this.mean]) t.destroy();
    for (const k of this.kept.values()) for (const t of k.tex) t.destroy();
    this.kept.clear();
    const make = () => PLANE_FORMATS.map(format => this.device!.createTexture({
      size: [w, h, 1],
      format,
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST,
    }));
    this.half = make();
    this.mean = make();
    this.depth?.destroy();
    this.depth = this.device!.createTexture({ size: [w, h, 1], format: 'rgba32float',
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC });
    this.froxelTex?.destroy();
    const T = this.froxel.tile = Math.max(1, Math.ceil(w / this.froxel.cells));
    for (const b of this.accBufs) this.device!.queue.writeBuffer(b, 24, Float32Array.of(T));
    this.froxelTex = this.device!.createTexture({ label: 'light froxel', dimension: '3d', format: 'rgba16float',
      size: [Math.ceil(w / T), Math.ceil(h / T), this.froxel.slices],
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC });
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

  private freeRateSet(): void {
    const s = this.rateSet;
    if (!s) return;
    s.cuts.destroy();
    for (const l of s.layers) { for (const t of l.planes) t.destroy(); for (const b of l.buffers) b.destroy(); }
    for (const c of s.compose) { for (const t of c.planes) t.destroy(); c.grid.destroy(); }
    if (s.auto) {
      s.auto.was.destroy(); s.auto.next.destroy();
      for (const b of s.auto.aims) b.destroy();
      for (const h of s.auto.history) { h.from.destroy(); h.to.destroy(); }
    }
    this.rateSet = null;
  }

  /** The layers of a march whose rays thin out with distance, or null when every ray is marched whole. */
  private rates(): RateSet | null {
    const { cuts, fp = [], step = [], whole = false, aim = 0 } = this.farRays;
    if (!cuts.length || cuts.length > 3) return null;
    const dev = this.device!, w = this.halfW, h = this.halfH;
    const key = `${w}x${h}|${cuts}|${fp}|${step}|${whole}|${aim > 0}|${this.ksMaxTiles}`;
    if (this.rateSet?.key === key) { this.aimRates(this.rateSet, aim); return this.rateSet; }
    this.freeRateSet();
    const usage = GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC;
    const planes = (pw: number, ph: number, label: string) => [...PLANE_FORMATS, 'rgba32float' as const].map(format =>
      dev.createTexture({ label, size: [pw, ph, 1], format, usage }));
    const mw = Math.ceil(w / CUT_TILE), mh = Math.ceil(h / CUT_TILE);
    const map = dev.createTexture({ label: 'march cuts', size: [mw, mh, 1], format: 'rgba32float',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST });
    const cut = aim > 0 ? this.startCuts() : [0, 1, 2, 3].map(i => i < cuts.length ? cuts[i]! / KPC_PER_UNIT : 1e20);
    const data = new Float32Array(4 * mw * mh);
    for (let i = 0; i < mw * mh; i++) data.set(cut, 4 * i);
    dev.queue.writeTexture({ texture: map }, data, { bytesPerRow: 16 * mw }, [mw, mh, 1]);
    const n = cuts.length + 1;
    const layers: RateSet['layers'] = [];
    for (let i = 0; i < n; i++) {
      const block = whole ? 1 : 2 ** i, lw = Math.ceil(w / block), lh = Math.ceil(h / block);
      const out = planes(lw, lh, `march layer ${i}`);
      // The first layer has none in front; the binding still needs a texture other than its own.
      const front = i ? layers[i - 1]!.planes[3]! : this.half[2]!;
      const rate = dev.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      dev.queue.writeBuffer(rate, 0, Float32Array.of(block, 0, 0, CUT_TILE, fp[i] ?? 1, step[i] ?? 1, 0, 0));
      dev.queue.writeBuffer(rate, 4, Uint32Array.of(i, n));
      const buffers = [rate], stripes: { rows: number; bg: GPUBindGroup }[] = [];
      for (let y = 0; y < lh; y += this.ksStripeRows) {
        const rows = Math.min(this.ksStripeRows, lh - y);
        const band = dev.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
        dev.queue.writeBuffer(band, 0, Uint32Array.of(y, rows, this.ksMaxTiles, lw));
        buffers.push(band);
        stripes.push({ rows, bg: dev.createBindGroup({ layout: this.ksBandLayout!, entries: [
          { binding: 0, resource: { buffer: band } }, { binding: 1, resource: { buffer: this.ksWorkBuf! } }, { binding: 2, resource: { buffer: rate } }] }) });
      }
      layers.push({ block, w: lw, h: lh, planes: out, buffers, stripes,
        bg: this.marchBindGroup(this.marchLayout!, this.accBufs[0]!, out.slice(0, 3).map(t => t.createView()), [map, this.half[1]!, front],
          this.dustEmit!, this.starPeak!, this.froxelTex!, out[3]!) });
    }
    const compose: RateSet['compose'] = [];
    let behind = layers[n - 1]!.planes;
    for (let i = n - 2; i >= 0; i--) {
      const l = layers[i]!, made = i ? planes(l.w, l.h, `march behind ${i}`) : [];
      const out = i ? made : [...this.mean, this.depth!];
      const grid = dev.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      compose.push({ w: l.w, h: l.h, planes: made, grid, bg: dev.createBindGroup({ layout: this.composePipe!.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: this.obsBuffer! } },
        ...[...l.planes, ...behind, ...out].map((t, k) => ({ binding: 1 + k, resource: t.createView() })), { binding: 13, resource: { buffer: grid } }] }) });
      behind = out;
    }
    const set: RateSet = { key, cuts: map, layers, compose };
    if (aim > 0) {
      const uni = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST;
      const was = dev.createBuffer({ label: 'last march camera', size: OBS_BYTES, usage: uni });
      const aims = [1, 2].map(() => dev.createBuffer({ size: 32, usage: uni }));
      const tex = (tw: number, th: number, u: number) => dev.createTexture({ label: 'march rates', size: [tw, th, 1], format: 'rgba32float', usage: usage | u });
      const buffer = (b: GPUBuffer) => ({ buffer: b });
      const history = layers.slice(1).map((l, k) => {
        const from = tex(l.w, l.h, GPUTextureUsage.COPY_DST), to = tex(l.w, l.h, 0);
        // Layer i with all that lies behind it: what the layer in front sees through.
        const seen = k + 2 < n ? compose[n - 3 - k]!.planes[2]! : l.planes[2]!;
        return { w: l.w, h: l.h, from, to, bg: dev.createBindGroup({ layout: this.ratePipes!.history.getBindGroupLayout(0), entries: [
          { binding: 0, resource: buffer(this.obsBuffer!) }, { binding: 1, resource: buffer(was) }, { binding: 2, resource: buffer(aims[k]!) },
          ...[map, seen, from].map((t, i) => ({ binding: 3 + i, resource: t.createView() })), { binding: 9, resource: to.createView() }] }) };
      });
      const next = tex(mw, mh, 0), second = Math.min(1, history.length - 1);
      set.auto = { was, aims, history, next, mw, mh, control: dev.createBindGroup({ layout: this.ratePipes!.control.getBindGroupLayout(0), entries: [
        { binding: 0, resource: buffer(this.obsBuffer!) }, { binding: 1, resource: buffer(was) }, { binding: 2, resource: buffer(aims[0]!) },
        ...[map, this.mean[2]!, history[0]!.to, history[second]!.to, layers[0]!.planes[3]!, layers[second]!.planes[3]!, next]
          .map((t, i) => ({ binding: 3 + i, resource: t.createView() }))] }) };
      this.aimRates(set, aim);
    }
    return this.rateSet = set;
  }

  /** Where this frame's rays stand in their blocks: the middle, or a texel that changes by frame. */
  private placeRays(set: RateSet, n: number): void {
    const write = (b: GPUBuffer, at: number, ...v: number[]) => this.device!.queue.writeBuffer(b, at, Float32Array.of(...v));
    const site = set.layers.map(l => this.farRays.rotate ? raySite(l.block, n) : [(l.block - 1) / 2, (l.block - 1) / 2] as [number, number]);
    set.layers.forEach((l, i) => {
      const f = Math.max(i - 1, 0), near = set.layers[f]!;
      const off = [0, 1].map(k => (site[i]![k]! - site[f]![k]!) / near.block);
      write(l.buffers[0]!, 32, ...site[i]!, ...off);
      // The same step seen from the layer in front.
      if (i) write(set.compose[set.layers.length - 1 - i]!.grid, 0, near.block / l.block, -off[0]! * near.block / l.block, -off[1]! * near.block / l.block, 0);
    });
  }

  /** Cuts (scene units) of a tile that has no history: far enough that nothing visible is thinned. */
  private startCuts(): [number, number, number, number] {
    const r = Math.hypot(...this.eye) * KPC_PER_UNIT;
    const first = (4.8 + 3 * Math.max(0, r - 12)) / KPC_PER_UNIT;
    return [first, 3 * first, 1e20, 1e20];
  }

  private aimRates(set: RateSet, aim: number): void {
    set.auto?.aims.forEach((b, k) => this.device!.queue.writeBuffer(b, 0, Float32Array.of(...this.startCuts(), 0.5 / KPC_PER_UNIT, aim, CUT_TILE, k + 1)));
  }

  private ksStripeBg(y0: number, rows: number): GPUBindGroup {
    const key = `${y0}:${rows}`;
    const hit = this.ksStripeBufs.get(key);
    if (hit) return hit.bg;
    const dev = this.device!;
    const buf = dev.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    dev.queue.writeBuffer(buf, 0, Uint32Array.of(y0, rows, this.ksMaxTiles, this.halfW));
    const bg = dev.createBindGroup({
      layout: this.ksBandLayout!,
      entries: [{ binding: 0, resource: { buffer: buf } }, { binding: 1, resource: { buffer: this.ksWorkBuf! } }, { binding: 2, resource: { buffer: this.wholeRate! } }],
    });
    this.ksStripeBufs.set(key, { buf, bg });
    return bg;
  }

  invalidate(): void {
    this.freeRateSet();
    this.lastDeposit = '';
    this.lastMarch = '';
    for (const k of this.kept.values()) k.key = '';
    this.fresh.clear();
    if (this.layerSet) this.layerSet.bg = null;
    this.spectraBg = null;
    this.marchBgs = [];
    this.tentBg = null;
    this.accFrames = 0;
    this.deferred = [];
    this.keepAfter = null;
  }

  /** The march is still accumulating frames: keep drawing until it holds. */
  get accumulating(): boolean {
    return this.enabled && ((this.lastMarch !== '' && this.accFrames < DV_ACC_FRAMES) || (this.vt !== null && !this.vt.settled));
  }

  /** Raster bindings 19..21. */
  rasterEntries(): GPUBindGroupEntry[] {
    return this.half.map((t, i) => ({ binding: 19 + i, resource: t.createView() }));
  }

  bind(obs: GPUBuffer, _vol: GPUBuffer, splats: GPUBuffer, _residuals: GPUBuffer, lodWeights: GPUBuffer,
    turbulence: GPUTextureView, repeat: GPUSampler): void {
    const dev = this.device!;
    if (this.marchBgs.length) return;
    this.obsBuffer = obs;
    if (!this.vt) {
      this.vt = new VtHost(dev, this.tile!, turbulence, repeat);
      if (this.gamerBounds) this.vt.setGamerBounds(this.gamerBounds);
      this.vt.onReady = () => globalThis.dispatchEvent?.(new Event('rosse:vt-ready'));
      if (this.pendingScene) this.vt.setScene(this.pendingScene);
      const module = dev.createShaderModule({ code: this.marchCode, label: 'dust march' });
      this.marchPipe = dev.createComputePipeline({
        layout: dev.createPipelineLayout({ bindGroupLayouts: [this.marchLayout!, this.vt.layout, this.bandLayout!] }),
        compute: { module, entryPoint: 'main' },
      });
      const ksLayout = dev.createPipelineLayout({ bindGroupLayouts: [this.marchLayout!, this.vt.layout, this.ksBandLayout!] });
      const ksPipe = (entryPoint: string) => dev.createComputePipeline({
        layout: ksLayout,
        compute: { module, entryPoint },
      });
      const prepMod = dev.createShaderModule({ code: KS_PREP_WGSL, label: 'ks prep' });
      const prepLayout = dev.createBindGroupLayout({ label: 'ks prep', entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
      ] });
      const prepPL = dev.createPipelineLayout({ bindGroupLayouts: [prepLayout] });
      const prepPipe = (entryPoint: string) => dev.createComputePipeline({ layout: prepPL, compute: { module: prepMod, entryPoint } });
      this.ksPipes = {
        prepScan: prepPipe('prep_scan'),
        ...Object.fromEntries(Object.entries(KERNELS).map(([k, entry]) => [k, ksPipe(entry)])) as MarchKernels,
      };
      this.froxelPipe = dev.createComputePipeline({
        layout: dev.createPipelineLayout({ bindGroupLayouts: [this.froxelLayout!, this.vt.layout] }),
        compute: { module, entryPoint: 'light_froxel' },
      });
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
        ...this.mean.map((t, i) => ({ binding: i, resource: t.createView() })),
        ...this.half.map((t, i) => ({ binding: 3 + i, resource: t.createView() })),
      ],
    });
    this.froxelBg = dev.createBindGroup({ layout: this.froxelLayout!, entries: [
      { binding: 0, resource: { buffer: obs } },
      { binding: 26, resource: { buffer: this.accBufs[0]! } },
      { binding: 33, resource: this.froxelTex!.createView() },
    ] });
    this.froxelDirty = true;
    this.marchBgs = this.accBufs.map((acc, phase) => {
      const [out, prev] = phase < 2 ? [this.mean, this.half] : [this.half, this.mean];
      return this.marchBindGroup(this.marchLayout!, acc, out.map(t => t.createView()), prev, this.dustEmit!, this.starPeak!, this.froxelTex!);
    });
  }

  private marchBindGroup(layout: GPUBindGroupLayout, acc: GPUBuffer, out: GPUTextureView[], prev: GPUTexture[],
    emit: GPUBuffer, peak: GPUBuffer, froxel: GPUTexture, depth = this.depth!): GPUBindGroup {
    return this.device!.createBindGroup({ layout, entries: [
      { binding: 0, resource: { buffer: this.obsBuffer! } },
      { binding: 1, resource: { buffer: this.clipBuf! } },
      { binding: 9, resource: this.sampler! },
      ...out.map((view, i) => ({ binding: 12 + i, resource: view })),
      { binding: 6, resource: { buffer: emit } },
      { binding: 10, resource: { buffer: peak } },
      { binding: 20, resource: this.starMap!.createView() },
      { binding: 21, resource: this.mapSampler! },
      { binding: 26, resource: { buffer: acc } },
      ...prev.map((t, i) => ({ binding: 27 + i, resource: t.createView() })),
      { binding: 31, resource: { buffer: this.blue! } },
      { binding: 30, resource: depth.createView() },
      { binding: 32, resource: froxel.createView() },
    ] });
  }

  private freeLayerSet(): void {
    const s = this.layerSet;
    if (!s) return;
    s.emit.destroy(); s.peak.destroy(); s.froxel.destroy(); s.out.destroy();
    this.layerSet = null;
  }

  /** The buffers and kernels of an n-layer march, or null while they compile or where they cannot fit. */
  private layersReady(n: number): { set: LayerSet; pipes: MarchKernels } | null {
    const dev = this.device!, fx = this.froxelTex!;
    if (n > MAX_LIGHT_LAYERS || n * this.emitCap * 32 > dev.limits.maxStorageBufferBindingSize
      || n * fx.depthOrArrayLayers > dev.limits.maxTextureDimension3D) return null;
    const pipes = this.layerPipes.get(n);
    if (!pipes) {
      this.layerPipes.set(n, 'wait');
      // A shader this device refuses must not take the frame down: the layers can march alone.
      dev.pushErrorScope('validation');
      const module = dev.createShaderModule({ code: lightLayers(this.marchCode, n), label: `dust march, ${n} layers` });
      void dev.popErrorScope();
      const layout = dev.createPipelineLayout({ bindGroupLayouts: [this.layersLayout!, this.vt!.layout, this.ksBandLayout!] });
      void Promise.all(Object.entries(KERNELS).map(async ([k, entryPoint]) =>
        [k, await dev.createComputePipelineAsync({ layout, compute: { module, entryPoint } })] as const))
        .then(all => { this.layerPipes.set(n, Object.fromEntries(all) as MarchKernels); })
        .catch((e: unknown) => console.error('The march for several filter layers did not compile; each layer marches alone.', e));
    }
    if (!pipes || pipes === 'wait') return null;
    const key = `${n}|${this.emitCap}|${this.halfW}x${this.halfH}|${fx.width}x${fx.height}x${fx.depthOrArrayLayers}`;
    if (this.layerSet?.key !== key) {
      this.freeLayerSet();
      this.layerSet = {
        key, bg: null,
        emit: dev.createBuffer({ label: 'layer emission', size: n * Math.max(this.emitCap, 1) * 32, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }),
        peak: dev.createBuffer({ label: 'layer spectra', size: n * LAYER_PEAK_WORDS * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }),
        froxel: dev.createTexture({ label: 'layer light froxels', dimension: '3d', format: 'rgba16float',
          size: [fx.width, fx.height, n * fx.depthOrArrayLayers], usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST }),
        out: dev.createTexture({ label: 'layer light', format: 'rgba32float', size: [this.halfW, this.halfH, n],
          usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC }),
      };
    }
    const set = this.layerSet!;
    set.bg ??= this.marchBindGroup(this.layersLayout!, this.accBufs[0]!,
      [this.mean[0]!.createView(), this.mean[1]!.createView(), set.out.createView({ dimension: '2d-array' })],
      this.half, set.emit, set.peak, set.froxel);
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
    const ready = this.layersReady(layers.length);
    if (!ready) return false;
    const { set, pipes } = ready, fx = this.froxelTex!, size = [this.halfW, this.halfH, 1];
    const keys = layers.map((layer, i) => {
      const depKey = this.depositKey(activeSlots, layer), key = this.marchKey(depKey);
      source(layer);
      this.prepare(enc, layer, true, i === 0 ? depositTimestamps : undefined);
      this.lastDeposit = depKey;
      const p = enc.beginComputePass();
      this.fillFroxel(p);
      p.end();
      enc.copyTextureToTexture({ texture: fx }, { texture: set.froxel, origin: [0, 0, i * fx.depthOrArrayLayers] },
        [fx.width, fx.height, fx.depthOrArrayLayers]);
      if (activeSlots) enc.copyBufferToBuffer(this.dustEmit!, 0, set.emit, i * this.emitCap * 32, activeSlots * 32);
      const words = 4 * i * LAYER_PEAK_WORDS;
      enc.copyBufferToBuffer(this.starPeak!, 0, set.peak, words, 4 * LAYER_SPECTRA_WORDS);
      enc.copyBufferToBuffer(this.obsBuffer!, 36 * 4, set.peak, words + 4 * LAYER_SPECTRA_WORDS, 16);
      return key;
    });
    this.froxelDirty = false;
    const plan = this.planBands();
    this.timedFrame = this.lastFrame = 0;
    this.accFrames = 1;
    this.stillFrames = 0;
    this.encodeMarches(enc, marchGroups(0, 1, plan), marchTimestamps, true, cut, false, { pipes, bg: set.bg! });
    layers.forEach((layer, i) => {
      enc.copyTextureToTexture({ texture: set.out, origin: [0, 0, i] }, { texture: this.mean[2]! }, size);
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
  writeUniforms(queue: GPUQueue, camera: CameraState, vol: Float32Array, enabled: boolean, ctx?: GalaxyStructureContext): void {
    const eye = cameraEye(camera);
    // Residency prefetches along the camera's velocity (BRICKS 6.2).
    const now = performance.now() / 1000;
    if (this.eyeAt >= 0 && now > this.eyeAt) {
      const dt = Math.max(now - this.eyeAt, 1 / 240);
      this.velocity = [0, 1, 2].map(k => (eye[k]! - this.eye[k]!) / dt) as [number, number, number];
    }
    this.eye = [eye[0], eye[1], eye[2]];
    this.eyeAt = now;
    const u = this.clipF32;
    const galE = 1 / Math.max(vol[15] ?? 0.2, 1e-6);
    const e0 = 2 ** Math.ceil(Math.log2(galE * 1.05)) / 2 ** (DV_LEVELS - 1);
    u.fill(0, 0, 28);
    for (let l = 0; l < DV_LEVELS; l++) u[l * 4 + 3] = (2 * e0 * 2 ** l) / DV_N;
    u[24] = DV_LEVELS;
    u[25] = enabled && (vol[15] ?? 0) > 0 ? 1 : 0;
    u[26] = 1;
    // The star map's half-size: the outermost stellar level's xy half-span.
    u[27] = (DV_N / 2) * u[(DV_LEVELS - 1) * 4 + 3]!;
    if (u[27] !== this.mapHalf) { this.mapHalf = u[27]!; this.mapDirty = true; }
    if (this.armContext !== ctx) {
      this.armContext = ctx;
      this.markInputsChanged();
      this.pattern = stellarPattern(ctx); this.stellarModels=[];
      this.mapDirty = true;
    }
    u.set(this.pattern, 28);
    this.enabled = u[25] === 1;
    const systems=this.pendingScene?.galaxies.filter(g=>g.ctx.gas).slice(0,4)??[];
    this.starCount=Math.max(1,systems.length);
    u[26]=this.starCount;
    for(let i=0;i<this.starCount;i++){
      const g=systems[i],c=g?.place;
      const r=c?.rotation??[1,0,0,0,1,0,0,0,1];
      for(let j=0;j<3;j++)u.set(r.slice(j*3,j*3+3).map(x=>x/(c?.scale??1)),4*j);
      u.set(c?.centre??[0,0,0],12);
      if(g && systems.length>1){
        u[27]=8;
        for(let l=0;l<DV_LEVELS;l++)u[4*l+3]=16/DV_N/2**(DV_LEVELS-1-l);
        u.set(this.stellarModels[i]??=stellarPattern(g.ctx),28);
      }
      queue.writeBuffer(this.clipBuf!,i*u.byteLength,u);
    }
  }

  private depositKey(slots: number, layer: number): string {
    return `${String(this.lutKey)}|${this.dataVersion}|${slots}|${this.enabled}|${Array.prototype.join.call(this.clipF32.subarray(0, 28))}|${this.depKeyIn}|${layer}`;
  }

  private marchKey(depKey: string): string {
    return `${depKey}|${this.marchKeyIn}|${this.tileReady}|${this.halfW}x${this.halfH}|${Object.values(this.farRays).join('|')}|${this.vt?.version ?? ''}`;
  }

  /** A layer's light: its spectra and light-group sources, then the tree's fills. Returns whether it deposited. */
  private prepare(enc: GPUCommandEncoder, layer: number, deposit: boolean,
    depositTimestamps: GPUComputePassTimestampWrites | undefined): boolean {
    // Disabled: the march writes an empty volume without reading the levels.
    const deposited = this.enabled && deposit;
    if (deposited) {
      if (this.mapDirty) enc.clearBuffer(this.modelKeys);
      // The populations' band SEDs, then (once per pattern) the star map,
      // then the light groups' sources from the same field.
      const d = enc.beginComputePass({ timestampWrites: depositTimestamps });
      d.setBindGroup(0, this.spectraBg!);
      d.setPipeline(this.spectraPipe!);
      d.dispatchWorkgroups(SPECTRA_SLICES,this.starCount);
      d.setPipeline(this.spectraMergePipe!);
      d.dispatchWorkgroups(1,this.starCount);
      const P = this.sourcePipes!, B = this.sourceBgs!;
      if (this.mapDirty) {
        this.mapDirty = false;
        d.setPipeline(P.map);
        d.setBindGroup(0, B.map);
        d.dispatchWorkgroups(SS_MAP / 8, SS_MAP / 8,this.starCount);
        d.setPipeline(P.mip);
        B.mips.forEach((bg, m) => {
          const n = Math.max(1, SS_MAP >> (m + 1));
          d.setBindGroup(0, bg);
          d.dispatchWorkgroups(Math.ceil(n / 8), Math.ceil(n / 8),this.starCount);
        });
      }
      d.setPipeline(P.check);
      d.setBindGroup(0, B.check);
      d.dispatchWorkgroups(this.starCount);
      d.setPipeline(P.basis);
      d.setBindGroup(0, B.basis);
      d.dispatchWorkgroups(16,this.starCount);
      d.setPipeline(P.regions);
      d.setBindGroup(0, B.regions);
      d.dispatchWorkgroups(this.starCount);
      d.end();
    }
    // The tree: residency, fills and light groups, before any march reads it.
    if (this.vt) {
      if (this.lutTables) this.vt.setLuts(this.lutTables.tables, this.lutTables.key);
      const obs = this.obsNow;
      if (obs) {
        const mode = new Uint32Array(obs.buffer, obs.byteOffset + 240, 4)[2] ?? 0;
        this.vt.writeFrame([obs[36]!, obs[37]!, obs[38]!], obs[31]! > 0 || mode === 2 ? 1 : 0, this.volNow ?? new Float32Array(48));
      }
      const focal = obs?.[49] ?? 1000;
      if (deposited) this.radiationValid = true;
      this.vt.encode(enc, this.eye, this.velocity, 2 / Math.max(focal, 1e-6), this.radiation, deposited, this.radiationValid, this.vtCount);
      this.vt.selectIr(enc, layer < 0 ? 0 : layer + 1);
    }
    return deposited;
  }

  private useKernels(): boolean {
    return !!(this.kernelSplit && this.ksPipes && this.ksWorkBuf && this.ksIndirectBuf && !(globalThis as { __dispatch11?: unknown }).__dispatch11);
  }

  private fillFroxel(p: GPUComputePassEncoder): void {
    const fx = this.froxelTex!;
    p.setPipeline(this.froxelPipe!);
    p.setBindGroup(0, this.froxelBg!);
    p.setBindGroup(1, this.vt!.bindGroup()!);
    p.dispatchWorkgroups(Math.ceil(fx.width / 8), Math.ceil(fx.height / 8), fx.depthOrArrayLayers);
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
        enc.copyTextureToTexture({ texture: kept.tex[i]! }, { texture: this.mean[i]! }, [this.halfW, this.halfH, 1]);
        enc.copyTextureToTexture({ texture: kept.tex[i]! }, { texture: this.half[i]! }, [this.halfW, this.halfH, 1]);
      }
      // A partial mean reaches the raster through the tent (encodeUnits);
      // a one-frame mean is frame 0's tent already.
      if (kept.frames > 1 && kept.frames < DV_ACC_FRAMES && this.tentBg) {
        const t = enc.beginComputePass();
        this.tent(t);
        t.end();
      }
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
    const deposited = this.prepare(enc, layer, deposit, depositTimestamps);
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
    // The light froxel for this camera, bands and tree: once, in the first march pass encoded next.
    this.froxelDirty = true;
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

  private keepAfter: { layer: number; key: string; frames: number } | null = null;
  private keep(enc: GPUCommandEncoder, layer: number, key: string, frames: number): void {
    let k = this.kept.get(layer);
    if (!k) {
      k = { key: '', frames: 0, tex: PLANE_FORMATS.map(format => this.device!.createTexture({
        size: [this.halfW, this.halfH, 1],
        format,
        usage: GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST,
      })) };
      this.kept.set(layer, k);
    }
    const source = frames === 1 ? this.half : this.mean;
    for (let i = 0; i < 3; i++) {
      enc.copyTextureToTexture({ texture: source[i]! }, { texture: k.tex[i]! }, [this.halfW, this.halfH, 1]);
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
    const dev = this.device!;
    const rows = bands > 1 ? bandRows(this.halfH, bands) : this.halfH;
    while (this.bandBufs.length < bands) {
      const buffer = dev.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      this.bandBufs.push(buffer);
      this.bandBgs.push(dev.createBindGroup({
        layout: this.bandLayout!,
        entries: [{ binding: 0, resource: { buffer } }],
      }));
      this.bandHeight = -1;
    }
    this.bandCount = bands;
    if (rows === this.bandHeight) return;
    // Written before the submits that read them; earlier submits keep theirs.
    this.bandBufs.forEach((b, k) => dev.queue.writeBuffer(b, 0, Uint32Array.of(k * rows, 0, 0, 0)));
    this.bandHeight = rows;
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
    for (const [j, b] of units) {
      const last = b === bands - 1;
      const first = j === this.timedFrame;
      const ts = !first || !marchTimestamps ? undefined : bands === 1 ? marchTimestamps : {
        querySet: marchTimestamps.querySet,
        beginningOfPassWriteIndex: b === 0 ? marchTimestamps.beginningOfPassWriteIndex : undefined,
        endOfPassWriteIndex: last ? marchTimestamps.endOfPassWriteIndex : undefined,
      };
      const p = enc.beginComputePass({ timestampWrites: ts && (ts.beginningOfPassWriteIndex !== undefined || ts.endOfPassWriteIndex !== undefined) ? ts : undefined });
      const y0 = b * this.bandHeight;
      const rows = bands > 1 ? Math.min(this.bandHeight, this.halfH - y0) : this.halfH;
      if (this.froxelDirty && this.froxelPipe && this.froxelTex) {
        // Inside the march's (timed) pass: the froxel is part of the march's cost.
        this.froxelDirty = false;
        this.fillFroxel(p);
      }
      let placed: RateSet | null = null;
      if (this.useKernels()) {
        const kp = { ...this.ksPipes!, ...layers?.pipes };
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
        const kernels = (mBg: GPUBindGroup, sBg: GPUBindGroup, w: number, h: number) => {
          const gx = Math.ceil(w / 16), gy = Math.ceil(h / 2);
          p.setPipeline(kp.classify);
          p.setBindGroup(0, mBg);
          p.setBindGroup(1, vBg);
          p.setBindGroup(2, sBg);
          p.dispatchWorkgroups(Math.ceil(gx / 8), gy, 1);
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
        };
        // Frame 0 stands alone, so its far rays can thin out; averaged frames march every ray.
        // Such a march is one unit: its layers need each other's neighbouring rows.
        const thin = j === 0 && !layers ? this.rates() : null;
        if (thin) {
          if (last) {
            this.placeRays(thin, this.rayFrame++);
            for (const l of thin.layers) for (const q of l.stripes) kernels(l.bg, q.bg, l.w, q.rows);
            p.setPipeline(this.composePipe!);
            for (const c of thin.compose) {
              p.setBindGroup(0, c.bg);
              p.dispatchWorkgroups(Math.ceil(c.w / 8), Math.ceil(c.h / 8), 1);
            }
            // Marches for one filter layer after another would mix their light.
            if (thin.auto && !this.filtered) {
              placed = thin;
              p.setPipeline(this.ratePipes!.history);
              for (const q of thin.auto.history) {
                p.setBindGroup(0, q.bg);
                p.dispatchWorkgroups(Math.ceil(q.w / 8), Math.ceil(q.h / 8), 1);
              }
              p.setPipeline(this.ratePipes!.control);
              p.setBindGroup(0, thin.auto.control);
              p.dispatchWorkgroups(Math.ceil(thin.auto.mw / 4), Math.ceil(thin.auto.mh / 4), 1);
            }
          }
        } else {
          const sStep = Math.max(this.ksStripeRows, 2);
          for (let sy = 0; sy < rows; sy += sStep) {
            const sRows = Math.min(sStep, rows - sy);
            kernels(layers?.bg ?? this.marchBgs[j]!, this.ksStripeBg(y0 + sy, sRows), this.halfW, sRows);
          }
        }
      } else {
        p.setPipeline(this.marchPipe!);
        p.setBindGroup(0, this.marchBgs[j]!);
        p.setBindGroup(1, this.vt!.bindGroup()!);
        p.setBindGroup(2, this.bandBgs[b]!);
        p.dispatchWorkgroups(Math.ceil(this.halfW / 16), Math.ceil(rows / 2), 1);
      }
      // Several layers go through the tent one at a time (encodeLayers).
      if (j === 0 && last && !layers) {
        this.tent(p);
      }
      p.end();
      if (placed?.auto) {
        const { was, history, next, mw, mh } = placed.auto;
        enc.copyBufferToBuffer(this.obsBuffer!, 0, was, 0, OBS_BYTES);
        enc.copyTextureToTexture({ texture: next }, { texture: placed.cuts }, [mw, mh, 1]);
        for (const q of history) enc.copyTextureToTexture({ texture: q.to }, { texture: q.from }, [q.w, q.h, 1]);
      }
      if (!last) continue;
      // Phase zero already published the tent. Phase one reads that
      // result even across submit boundaries, then leaves the mean in place.
      if (j === 0) continue;
      if (j > 1) {
        for (let i = 0; i < 3; i++) {
          enc.copyTextureToTexture({ texture: this.half[i]! }, { texture: this.mean[i]! }, [this.halfW, this.halfH, 1]);
        }
      }
      if (j === this.lastFrame && j < DV_ACC_FRAMES - 1) {
        const t = enc.beginComputePass();
        this.tent(t);
        t.end();
      }
    }
  }
}
