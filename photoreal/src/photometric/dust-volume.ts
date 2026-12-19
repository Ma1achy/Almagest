/**
 * The gas clipmap follows the camera. The stellar grids share its xy
 * spacing and stay centred on the galaxy to resolve the inner bulge.
 * One march integrates both and records transmittance for point stars.
 */
import { cameraEye, cameraRotationMatrix, type CameraState } from '../rosse-core/camera';
import { inverseWeight, defaultDustFieldParams, dustFieldUniform, DUST_FIELD_FLOATS } from './physics/dust/field';
import { LUT_N, LUT_NA } from './physics/dust/gamer';
import { blueNoiseRanks } from './generated/blue-noise';
import gamerLutUrl from './physics/data/gamer-lut.r16f?url';
import { stellarPattern, STELLAR_PATTERN_FLOATS } from './stellar-volume';
import { MYR_PER_KPC_PER_KMS } from './physics/units';
import type { GalaxyStructureContext } from './subsystems/galaxy-field';
import { params as gasPriors } from './physics/data/params';
import { columnSigma, fieldStretch } from './physics/gas/turbulence';
import { localCavity, localClouds } from './subsystems/local-ism';
import { GpuClock, bandRows, marchGroups, marchPlan } from './gpu/submit-budget';
import { VtHost, type VtSceneInput } from './volume/host';

export const DV_N = 128;
export const DV_NZ = 64;
export const DV_LEVELS = 6;
/** Named clouds the march integrates analytically (DV_CLOUDS in dust-volume-common.wgsl). */
export const DV_CLOUDS = 68;
// z voxel / xy voxel per level (DV_ZR in dust-volume-common.wgsl).
const DV_ZR = [0.25, 0.25, 0.25, 0.25, 0.125, 0.0625] as const;
/**
 * Frames in the march's running mean. Each samples every segment at a
 * jittered point and the ray at a jittered point of its 2x2 pixel block
 * (an R3 low-discrepancy sequence, frame 0 centred); then the march holds.
 */
export const DV_ACC_FRAMES = 16;
/**
 * Still frames before the running mean starts. A drag that updates the
 * camera every second or third display frame then shows frame 0 every
 * frame, instead of alternating frame 0 with a two-frame mean (flicker).
 */
export const DV_ACC_DELAY = 3;
/** Jitter of accumulated frame j: (step, x, y) in [0, 1), frame 0 centred (0.5). */
export function dvJitter(j: number): [number, number, number] {
  // Roberts' R3 sequence: powers of the inverse plastic-number generalisation.
  const g = 1.2207440846057596;
  const a = [1 / g, 1 / (g * g), 1 / (g * g * g)];
  return a.map((x) => (0.5 + j * x) % 1) as [number, number, number];
}

export interface DustVolumeShaders {
  deposit: string;
  resolve: string;
  march: string;
  spatial: string;
}

export class DustVolume {
  private device: GPUDevice | null = null;
  private levels: GPUTexture[] = [];
  private storageViews: GPUTextureView[] = [];
  private sampledViews: GPUTextureView[] = [];
  /** Per level: the scattered light's direction moment F and luminance S. */
  private momentLevels: GPUTexture[] = [];
  private accum: GPUBuffer | null = null;
  /** Ping-pong of the coarse-only field (G) the resolve pulls down level by level. */
  private gTex: GPUTexture[] = [];
  private gMomentTex: GPUTexture[] = [];
  private clipBuf: GPUBuffer | null = null;
  private occupancy: GPUBuffer | null = null;
  private levelBufs: GPUBuffer[] = [];
  private sampler: GPUSampler | null = null;
  private fieldBuf: GPUBuffer | null = null;
  private tile: GPUTexture | null = null;
  private blue: GPUBuffer | null = null;
  /** The field is flat (unit) until the worker's bake arrives. */
  private tileReady = false;
  private depositPipe: GPUComputePipeline | null = null;
  private measurePipe: GPUComputePipeline | null = null;
  private clearPipe: GPUComputePipeline | null = null;
  private depositLayout: GPUBindGroupLayout | null = null;
  private peak: GPUBuffer | null = null;
  radiation: GPUBuffer | null = null;
  private illuminatePipe: GPUComputePipeline | null = null;
  private illuminateBg: GPUBindGroup | null = null;
  private starPeak: GPUBuffer | null = null;
  private resolvePipe: GPUComputePipeline | null = null;
  private marchPipe: GPUComputePipeline | null = null;
  private spatialPipe: GPUComputePipeline | null = null;
  private spatialBg: GPUBindGroup | null = null;
  private depositBgs: GPUBindGroup[] = [];
  private resolveBgs: GPUBindGroup[] = [];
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
  /** Half-resolution pixels of one whole march (the timed one). */
  get timedPixels(): number {
    return this.halfW * this.halfH;
  }
  /** March pixels encoded into the frame's own submit (not cut away) since the last take. */
  private frameMarchPixels = 0;
  takeFrameMarchPixels(): number {
    const n = this.frameMarchPixels;
    this.frameMarchPixels = 0;
    return n;
  }
  private accBufs: GPUBuffer[] = [];
  /** The sparse brick tree the march reads dust, gas and their light through (group 1). */
  vt: VtHost | null = null;
  private marchCode = '';
  private marchLayout: GPUBindGroupLayout | null = null;
  private bandLayout: GPUBindGroupLayout | null = null;
  /** Reprojection depth of this frame's march (reconstruction contract; not accumulated). */
  depth: GPUTexture | null = null;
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
  /** The raster reads `half`; frames after the first march into `scratch`, then copy. */
  private half: GPUTexture[] = [];
  private scratch: GPUTexture[] = [];
  /**
   * With supplementary filters every layer marches into `half` over levels
   * deposited with its own emission. Each layer (the display pass is -1)
   * keeps a copy of its result, the march key and the phases it holds.
   */
  private kept = new Map<number, { key: string; frames: number; tex: GPUTexture[] }>();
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
  private readonly clipF32 = new Float32Array(36 + 4 * 4 * DV_CLOUDS + 12 + STELLAR_PATTERN_FLOATS);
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
  private fieldKey = '';
  private lodCopy = new Float32Array(0);
  /** Extinction cascade centres the levels were deposited with. */
  private cascRef: number[] = [];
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
  noteLodWeights(w: Float32Array, n: number): void {
    if (this.lodCopy.length < n) this.lodCopy = new Float32Array(Math.max(n, this.lodCopy.length * 2));
    let same = n === this.lodCount;
    for (let i = 0; i < n; i++) {
      if (this.lodCopy[i] !== w[i]) { same = false; this.lodCopy[i] = w[i]!; }
    }
    this.lodCount = n;
    if (!same) this.dataVersion++;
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
    if (vol) {
      // Cascade centres within a quarter of a cascade-1 voxel of the ones
      // deposited with count as unmoved (hysteresis, so no boundary flicker).
      const q = Math.max(vol[23] ?? 0, 1e-9) / 4;
      const now = Array.from(vol.subarray(12, 24));
      const moved = this.cascRef.length !== 12 ||
        now.some((x, i) => (i % 4 === 3 || i >= 8 ? x !== this.cascRef[i] : Math.abs(x - this.cascRef[i]!) > q));
      if (moved) this.cascRef = now;
      const cas = this.cascRef;
      // Scatter strength, multiple-scatter boost, albedo, light count, cascades, AGN cone.
      dep += `|${[0, 1, 2, 3, 4, 5, 6, 11, 35, 36, 37, 38, 39].map((i) => vol[i])}|${cas.join()}|${j(vol.subarray(24, 28))}`;
    }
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
    for (let l = 0; l < DV_LEVELS; l++) {
      const tex = device.createTexture({
        // The coarse dust atlas also holds two 32-slice halo fields.
        size: [DV_N, DV_N, l === DV_LEVELS - 1 ? DV_NZ * 2 : DV_NZ],
        dimension: '3d',
        format: 'rgba16float',
        usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
      });
      this.levels.push(tex);
      this.momentLevels.push(device.createTexture({
        size: [DV_N, DV_N, 2 * DV_NZ], dimension: '3d', format: 'rgba16float',
        usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
      }));
      this.storageViews.push(tex.createView({ dimension: '3d' }));
      this.sampledViews.push(tex.createView({ dimension: '3d' }));
      // One uniform per level and z half: (level, first z slice of the half).
      for (let h = 0; h < 4; h++) {
        const buf = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
        device.queue.writeBuffer(buf, 0, Uint32Array.of(l, (h % 2) * DV_NZ / 2, h >> 1, 0));
        this.levelBufs.push(buf);
      }
    }
    for (let k = 0; k < 4; k++) {
      (k < 2 ? this.gTex : this.gMomentTex).push(device.createTexture({
        size: [DV_N, DV_N, DV_NZ], dimension: '3d', format: 'rgba16float',
        usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
      }));
    }
    // Sixteen counters per voxel: own-level packets (mass, J rgb, F xyz, S),
    // then finer packets. Each level deposits and resolves in two z halves,
    // so the accumulator holds half a level (32 MB, not 64).
    this.accum = device.createBuffer({
      size: DV_N * DV_N * (DV_NZ / 2) * 64,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
    });
    this.occupancy = device.createBuffer({ size: DV_LEVELS * 2048 * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
    this.starPeak = device.createBuffer({ size: 128, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.peak = device.createBuffer({ size: 128, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.clipBuf = device.createBuffer({ size: this.clipF32.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.sampler = device.createSampler({
      magFilter: 'linear', minFilter: 'linear',
      addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge', addressModeW: 'clamp-to-edge',
    });
    const pipe = (code: string) => device.createComputePipeline({
      layout: 'auto',
      compute: { module: device.createShaderModule({ code }), entryPoint: 'main' },
    });
    // The measure and deposit entry points share one explicit layout.
    const C = GPUShaderStage.COMPUTE;
    const buf = (binding: number, type: GPUBufferBindingType): GPUBindGroupLayoutEntry => ({ binding, visibility: C, buffer: { type } });
    this.depositLayout = device.createBindGroupLayout({
      entries: [
        buf(0, 'uniform'), buf(1, 'uniform'), buf(2, 'uniform'),
        buf(3, 'read-only-storage'), buf(4, 'read-only-storage'), buf(5, 'read-only-storage'),
        buf(6, 'storage'), buf(7, 'storage'), buf(8, 'uniform'),
        { binding: 9, visibility: C, texture: { sampleType: 'float', viewDimension: '3d' } },
        { binding: 10, visibility: C, sampler: { type: 'filtering' } },
        buf(11, 'storage'), buf(12, 'storage'),
        { binding: 15, visibility: C, texture: { sampleType: 'float', viewDimension: '3d' } },
        { binding: 16, visibility: C, sampler: { type: 'filtering' } },
      ],
    });
    const depositModule = device.createShaderModule({ code: shaders.deposit });
    const layout = device.createPipelineLayout({ bindGroupLayouts: [this.depositLayout] });
    this.radiation = device.createBuffer({ size: 16 * 32, usage: GPUBufferUsage.STORAGE });
    this.illuminatePipe = device.createComputePipeline({
      layout: 'auto', compute: { module: depositModule, entryPoint: 'illuminate' },
    });
    this.illuminateBg = device.createBindGroup({
      layout: this.illuminatePipe.getBindGroupLayout(0),
      entries: [
        { binding: 1, resource: { buffer: this.clipBuf! } },
        { binding: 11, resource: { buffer: this.starPeak! } },
        { binding: 12, resource: { buffer: this.radiation } },
        { binding: 13, resource: this.momentLevels[DV_LEVELS - 1]!.createView() },
      ],
    });
    this.depositPipe = device.createComputePipeline({ layout, compute: { module: depositModule, entryPoint: 'main' } });
    this.spectraPipe = device.createComputePipeline({ layout, compute: { module: depositModule, entryPoint: 'spectra' } });
    this.measurePipe = device.createComputePipeline({ layout, compute: { module: depositModule, entryPoint: 'measure' } });
    this.clearPipe = device.createComputePipeline({ layout, compute: { module: depositModule, entryPoint: 'clear_accum' } });
    this.resolvePipe = pipe(shaders.resolve);
    this.marchCode = shaders.march;
    const tex = (binding: number, sampleType: GPUTextureSampleType, viewDimension: GPUTextureViewDimension): GPUBindGroupLayoutEntry =>
      ({ binding, visibility: C, texture: { sampleType, viewDimension } });
    const store = (binding: number): GPUBindGroupLayoutEntry =>
      ({ binding, visibility: C, storageTexture: { access: 'write-only', format: 'rgba32float', viewDimension: '2d' } });
    this.marchLayout = device.createBindGroupLayout({ label: 'dust march', entries: [
      buf(0, 'uniform'), buf(1, 'uniform'),
      { binding: 9, visibility: C, sampler: { type: 'filtering' } },
      buf(10, 'read-only-storage'),
      store(12), store(13), store(14),
      ...[20, 21, 22, 23, 24, 25].map(b => tex(b, 'float', '3d')),
      buf(26, 'uniform'),
      tex(27, 'unfilterable-float', '2d'), tex(28, 'unfilterable-float', '2d'), tex(29, 'unfilterable-float', '2d'),
      buf(30, 'uniform'), store(31),
    ] });
    this.bandLayout = device.createBindGroupLayout({ label: 'dust march band', entries: [buf(0, 'uniform')] });
    this.spatialPipe = pipe(shaders.spatial);
    for (let j = 0; j < DV_ACC_FRAMES; j++) {
      const b = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      // cfg: the field filter as a fraction of the step (an eighth on the
      // resolved first frame, a thirty-third on averaged frames); step scale 1.
      device.queue.writeBuffer(b, 0, Float32Array.of(...dvJitter(j), 1 / (j + 1), j === 0 ? 0.12 : 0.03, 1, 0, 0));
      this.accBufs.push(b);
    }
    this.ensureHalf(64, 64);
    this.fieldBuf = device.createBuffer({ size: 4 * DUST_FIELD_FLOATS, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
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
      device.queue.writeTexture({ texture: this.tile! }, new Uint16Array(buf), { bytesPerRow: LUT_N * 2, rowsPerImage: LUT_N }, [LUT_N, LUT_N, LUT_NA]);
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
  }
  private lutTables: { tables: Float32Array[]; key: string } | null = null;

  /** Per-splat emission buffer written by the cull. Returns true when reallocated. */
  ensureEmit(cap: number): boolean {
    if (this.dustEmit && this.emitCap >= cap) return false;
    this.dustEmit?.destroy();
    // Two words per packet: emission (and the scattered light, once added), then F and S.
    this.dustEmit = this.device!.createBuffer({ size: Math.max(cap, 1) * 32, usage: GPUBufferUsage.STORAGE });
    this.emitCap = cap;
    this.invalidate();
    return true;
  }

  /** Half-resolution march outputs. Returns true when reallocated. */
  ensureHalf(w: number, h: number): boolean {
    if (this.half.length && this.halfW === w && this.halfH === h) return false;
    for (const t of [...this.half, ...this.scratch]) t.destroy();
    for (const k of this.kept.values()) for (const t of k.tex) t.destroy();
    this.kept.clear();
    const make = () => [0, 1, 2].map(() => this.device!.createTexture({
      size: [w, h, 1],
      format: 'rgba32float',
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST,
    }));
    this.half = make();
    this.scratch = make();
    this.depth?.destroy();
    this.depth = this.device!.createTexture({ size: [w, h, 1], format: 'rgba32float',
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC });
    this.halfW = w;
    this.halfH = h;
    this.invalidate();
    return true;
  }

  invalidate(): void {
    this.lastDeposit = '';
    this.lastMarch = '';
    for (const k of this.kept.values()) k.key = '';
    this.depositBgs = [];
    this.resolveBgs = [];
    this.marchBgs = [];
    this.spatialBg = null;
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

  bind(obs: GPUBuffer, vol: GPUBuffer, splats: GPUBuffer, residuals: GPUBuffer, lodWeights: GPUBuffer,
    ext3d: GPUTextureView, ext3dSampler: GPUSampler, turbulence: GPUTextureView, repeat: GPUSampler): void {
    const dev = this.device!;
    if (this.marchBgs.length) return;
    if (!this.vt) {
      this.vt = new VtHost(dev, this.tile!, turbulence, repeat);
      this.vt.onReady = () => globalThis.dispatchEvent?.(new Event('rosse:vt-ready'));
      if (this.pendingScene) this.vt.setScene(this.pendingScene);
      this.marchPipe = dev.createComputePipeline({
        layout: dev.createPipelineLayout({ bindGroupLayouts: [this.marchLayout!, this.vt.layout, this.bandLayout!] }),
        compute: { module: dev.createShaderModule({ code: this.marchCode, label: 'dust march' }), entryPoint: 'main' },
      });
    }
    for (let lh = 0; lh < 4 * DV_LEVELS; lh++) {
      const l = lh >> 2;
      const peak = (lh & 2) ? this.starPeak! : this.peak!;
      this.depositBgs.push(dev.createBindGroup({
        layout: this.depositLayout!,
        entries: [
          { binding: 0, resource: { buffer: obs } },
          { binding: 1, resource: { buffer: this.clipBuf! } },
          { binding: 2, resource: { buffer: this.levelBufs[lh]! } },
          { binding: 3, resource: { buffer: splats } },
          { binding: 4, resource: { buffer: residuals } },
          { binding: 5, resource: { buffer: lodWeights } },
          { binding: 6, resource: { buffer: this.dustEmit! } },
          { binding: 7, resource: { buffer: this.accum! } },
          { binding: 8, resource: { buffer: vol } },
          { binding: 9, resource: ext3d },
          { binding: 10, resource: ext3dSampler },
          { binding: 11, resource: { buffer: peak } },
          { binding: 12, resource: { buffer: this.radiation! } },
          { binding: 15, resource: turbulence },
          { binding: 16, resource: repeat },
        ],
      }));
      this.resolveBgs.push(dev.createBindGroup({
        layout: this.resolvePipe!.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.clipBuf! } },
          { binding: 1, resource: { buffer: this.levelBufs[lh]! } },
          { binding: 2, resource: { buffer: this.accum! } },
          // G of the next coarser level (the coarsest level reads nothing).
          { binding: 3, resource: this.gTex[(l + 1) % 2]!.createView({ dimension: '3d' }) },
          { binding: 4, resource: this.sampler! },
          { binding: 5, resource: this.storageViews[l]! },
          { binding: 6, resource: { buffer: this.occupancy! } },
          { binding: 7, resource: { buffer: peak } },
          { binding: 8, resource: this.gTex[l % 2]!.createView({ dimension: '3d' }) },
          { binding: 9, resource: this.gMomentTex[(l + 1) % 2]!.createView({ dimension: '3d' }) },
          { binding: 10, resource: this.momentLevels[l]!.createView({ dimension: '3d' }) },
          { binding: 11, resource: this.gMomentTex[l % 2]!.createView({ dimension: '3d' }) },
        ],
      }));
    }
    // Every frame marches into the scratch set. Frame 0 (blend weight 1,
    // reads nothing) is resolved into the raster's set by a 3 x 3 tent;
    // later frames blend the raster's set with themselves, then copy back.
    this.spatialBg = dev.createBindGroup({
      layout: this.spatialPipe!.getBindGroupLayout(0),
      entries: [
        ...this.scratch.map((t, i) => ({ binding: i, resource: t.createView() })),
        ...this.half.map((t, i) => ({ binding: 3 + i, resource: t.createView() })),
      ],
    });
    this.marchBgs = this.accBufs.map((acc) => {
      const [out, prev] = [this.scratch, this.half];
      return dev.createBindGroup({
        layout: this.marchLayout!,
        entries: [
          { binding: 0, resource: { buffer: obs } },
          { binding: 1, resource: { buffer: this.clipBuf! } },
          { binding: 9, resource: this.sampler! },
          ...out.map((t, i) => ({ binding: 12 + i, resource: t.createView() })),
          { binding: 10, resource: { buffer: this.starPeak! } },
          ...this.momentLevels.map((t, i) => ({ binding: 20 + i, resource: t.createView({ dimension: '3d' }) })),
          { binding: 26, resource: { buffer: acc } },
          ...prev.map((t, i) => ({ binding: 27 + i, resource: t.createView() })),
          { binding: 30, resource: { buffer: this.blue! } },
          { binding: 31, resource: this.depth!.createView() },
        ],
      });
    });
  }

  /**
   * Place the clipmap. `vol` is the compiled volumetric uniform (galaxy box at floats 12..15
   * and 20). Each level centre follows the camera's pivot,
   * stays inside the galaxy box and snaps to two of its own voxels, so the deposit is identical
   * from frame to frame while the camera moves within a voxel pair.
   */
  writeUniforms(queue: GPUQueue, camera: CameraState, vol: Float32Array, enabled: boolean, kpcPerUnit = 1,
    ism: { alfvenMach?: number; drivingB?: number; localIsm?: number; localBubble?: number } = {}, ctx?: GalaxyStructureContext): void {
    const gas = ctx?.gas;
    const fp = defaultDustFieldParams(kpcPerUnit, camera.winding);
    // Shear comes from the raster's table, which already carries the winding.
    // The ISM parameters act on the field as they did on the packets
    // (volumetric-lighting.ts): b scales the log-column width relative to
    // the calibrated default, and a sub-Alfvenic field moves more octaves
    // to the field-aligned (filament) mix. Both are smooth in the parameter
    // and keep every channel's unit mean. (Scaling the shear instead would
    // rotate the far disc by many radians per percent.)
    const b = ism.drivingB ?? gasPriors.drivingB;
    const ma = ism.alfvenMach ?? gasPriors.alfvenMach;
    // The packet envelopes already carry vertical structure. Reserve
    // part of the shear and flattening for the sub-packet cascade.
    // External discs mix over a cloud lifetime. Inside the measured
    // solar cavity the phase mixture is reconstructed separately.
    const external = gas && !gas.tables.profiles.ring;
    // Planck/Edenhofer high-pass gradients at |b| = 3..30 deg have
    // mean gx²/gy² = .846: structure about 9% flatter than wide. GAMER
    // has one global anisotropy (no per-octave factors), and coordinate
    // scaling enters the gradient energy quadratically, so z is scaled by
    // 1 / sqrt(.846) for every octave.
    fp.vertical = 1 / Math.sqrt(.846);
    // Calibrate the unresolved log-density contrast jointly with
    // sheet-normal mixing, which smooths the packet-scale gradients.
    if (external) fp.strength *= 1.4;
    // The eddy backtrace supplies the angle and local strain. Twirl
    // multiplier from the GAMER Milky Way calibration (gamer.ts).
    fp.shear = 1.3;
    if (gas) {
      const g = gas.tables.profiles;
      fp.regime += inverseWeight(g.masses.stars, g.r25) ?? 0;
    }
    fp.regime *= fieldStretch(ma) / fieldStretch(gasPriors.alfvenMach);
    fp.strength *= columnSigma(10, b) / columnSigma(10, gasPriors.drivingB);
    if (!this.tileReady) fp.strength = 0;
    this.fieldKey = '';
    const fieldU = dustFieldUniform(fp);
    this.fieldKey = Array.prototype.join.call(fieldU);
    queue.writeBuffer(this.fieldBuf!, 0, fieldU);
    const u = this.clipF32;
    const galC = [vol[12] ?? 0, vol[13] ?? 0, vol[14] ?? 0];
    const galE = 1 / Math.max(vol[15] ?? 0.2, 1e-6);
    const galEz = 1 / Math.max(vol[20] ?? 0.6, 1e-6);
    const eye = cameraEye(camera);
    // Residency prefetches along the camera's velocity (BRICKS 6.2).
    const now = performance.now() / 1000;
    if (this.eyeAt >= 0 && now > this.eyeAt) {
      const dt = Math.max(now - this.eyeAt, 1 / 240);
      this.velocity = [0, 1, 2].map(k => (eye[k]! - this.eye[k]!) / dt) as [number, number, number];
    }
    this.eye = [eye[0], eye[1], eye[2]];
    this.eyeAt = now;
    const r = cameraRotationMatrix(camera);
    const fwd = [-(r[6] ?? 0), -(r[7] ?? 0), -(r[8] ?? 1)];
    // The pivot depends on the pose alone (Orbit and Fly at one pose render
    // the same frame): the eye inside the galaxy box, otherwise where the
    // view axis meets the mid-plane, or its closest approach to the centre.
    const inBox = Math.abs(eye[0] - galC[0]!) < galE && Math.abs(eye[1] - galC[1]!) < galE && Math.abs(eye[2] - galC[2]!) < galEz;
    let along = (galC[0]! - eye[0]) * fwd[0]! + (galC[1]! - eye[1]) * fwd[1]! + (galC[2]! - eye[2]) * fwd[2]!;
    if (Math.abs(fwd[2]!) > 1e-6) {
      const hit = (galC[2]! - eye[2]) / fwd[2]!;
      const hx = eye[0] + fwd[0]! * hit - galC[0]!;
      const hy = eye[1] + fwd[1]! * hit - galC[1]!;
      if (hit > 0 && Math.hypot(hx, hy) < galE) along = hit;
    }
    along = Math.max(along, 0);
    const pivot: [number, number, number] = inBox ? [eye[0], eye[1], eye[2]] : [eye[0] + fwd[0]! * along, eye[1] + fwd[1]! * along, eye[2] + fwd[2]! * along];
    const dEye = Math.hypot(eye[0] - pivot[0], eye[1] - pivot[1], eye[2] - pivot[2]);
    // The coarsest level spans the galaxy box (within a factor of two);
    // the finer levels follow the camera. Sizes do not change with zoom,
    // so zooming never re-voxelises the field.
    const e0 = 2 ** Math.ceil(Math.log2(galE * 1.05)) / 2 ** (DV_LEVELS - 1);
    // Coarse to fine: each level centres ahead of the pivot, keeps the
    // galaxy mid-plane inside its middle (dust lives there), and nests in
    // the level above with a two-voxel margin so the pull-down chain is
    // unbroken. Then it snaps to two of its own voxels.
    let parentLo: number[] | null = null;
    let parentHi: number[] | null = null;
    for (let l = DV_LEVELS - 1; l >= 0; l--) {
      const e = e0 * 2 ** l;
      const ez = e * DV_ZR[l]! * (DV_NZ / DV_N);
      const v = (2 * e) / DV_N;
      const vz = v * DV_ZR[l]!;
      const ahead = Math.max(0.6 * e - dEye, 0);
      const half = [e, e, ez];
      const reach = [Math.max(galE - e, 0), Math.max(galE - e, 0), Math.max(galEz - ez, 0)];
      const lo: number[] = [];
      for (let k = 0; k < 3; k++) {
        let c = pivot[k]! + fwd[k]! * ahead;
        if (k === 2) c = Math.min(Math.max(c, galC[2]! - 0.5 * ez), galC[2]! + 0.5 * ez);
        c = Math.min(Math.max(c, galC[k]! - reach[k]!), galC[k]! + reach[k]!);
        const pitch = 2 * (k < 2 ? v : vz);
        if (parentLo && parentHi) {
          const margin = 2 * pitch;
          c = Math.min(Math.max(c, parentLo[k]! + half[k]! + margin), parentHi[k]! - half[k]! - margin);
        }
        lo.push(Math.round((c - half[k]!) / pitch) * pitch);
        u[l * 4 + k] = lo[k]!;
      }
      u[l * 4 + 3] = v;
      parentLo = lo;
      parentHi = lo.map((x, k) => x + 2 * half[k]!);
    }
    u[24] = DV_LEVELS;
    u[25] = enabled && (vol[15] ?? 0) > 0 ? 1 : 0;
    u[26] = 1;
    // Packet kernels and voxel filtering can extend back into the Bubble.
    // Reconstruct the same boundary instead of applying the legacy 400 pc mask.
    u.set(localCavity(kpcPerUnit, ism.localIsm ?? 0, ism.localBubble), 28);
    // Per cloud: centre and tau_V0 / s_min, then its axes over their sigmas
    // (rows of the map to unit-variance coordinates).
    const clouds = localClouds(kpcPerUnit, ism.localIsm ?? 0).slice(0, DV_CLOUDS);
    u.fill(0, 36);
    clouds.forEach((c, i) => {
      const o = 36 + 16 * i;
      const [x, y, z, w] = c.quat;
      const axes = [
        [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)],
        [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)],
        [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)],
      ];
      u.set([...c.pos, c.tauV0 / Math.min(...c.scale)], o);
      axes.forEach((a, k) => u.set(a.map(v => v / c.scale[k]!), o + 4 + 4 * k));
    });
    u[27] = clouds.length;
    if (gas?.solarLayer) u.set(gas.solarLayer, 36 + 16 * DV_CLOUDS);
    // Unresolved cloud dispersal normal to the sheet. One cold-gas
    // crossing distance over the cloud lifetime, in scene units.
    if (external) u[36 + 16 * DV_CLOUDS + 10] = gasPriors.sigmaCold * gasPriors.lifetime / (MYR_PER_KPC_PER_KMS * kpcPerUnit);
    if (this.armContext !== ctx) {
      this.armContext = ctx;
      this.markInputsChanged();
      this.pattern = stellarPattern(ctx);
    }
    u.set(this.pattern, 36 + 16 * DV_CLOUDS + 12);
    this.enabled = u[25] === 1;
    queue.writeBuffer(this.clipBuf!, 0, u);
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
    cut?: (kind: 'deposit' | 'march', estimateMs: number, marchPixels: number) => void,
    defer = false,
  ): { deposited: boolean; marched: boolean } {
    const slots = activeSlots;
    const depKey = `${String(this.lutKey)}|${this.dataVersion}|${slots}|${this.enabled}|${Array.prototype.join.call(this.clipF32.subarray(0, 36 + 16 * DV_CLOUDS + 12))}|${this.depKeyIn}|${layer}`;
    const marchKey = `${depKey}|${this.marchKeyIn}|${this.fieldKey}|${this.halfW}x${this.halfH}|${this.vt?.version ?? ''}`;
    // Supplementary layers and the display march after them share the
    // levels and `half`. A layer whose inputs hold restores its own copy, so
    // a refining frame redoes neither the deposits nor the marches.
    const shared = this.enabled && (layer >= 0 || this.filtered);
    const kept = shared ? this.kept.get(layer) : undefined;
    const need = layer < 0 && this.converge ? DV_ACC_FRAMES : 1;
    if (kept && kept.key === marchKey && kept.frames >= need) {
      for (let i = 0; i < 3; i++) {
        enc.copyTextureToTexture({ texture: kept.tex[i]! }, { texture: this.half[i]! }, [this.halfW, this.halfH, 1]);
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
    // Disabled: the march writes an empty volume without reading the levels.
    if (this.enabled && deposit) {
      enc.clearBuffer(this.occupancy!);
      enc.clearBuffer(this.peak!);
      enc.clearBuffer(this.starPeak!);
      // Dispatches in one pass see each other's writes, level by level.
      const groups = Math.ceil(Math.max(slots, 1) / 64);
      const d = enc.beginComputePass({ timestampWrites: depositTimestamps });
      d.setBindGroup(0, this.depositBgs[2]!);
      d.setPipeline(this.spectraPipe!);
      d.dispatchWorkgroups(8);
      // Reuse the fixed-point scratch and coarse pull-down textures.
      // Each field completes its whole chain before the next field starts.
      // Stellar levels only: dust, gas and their light are in the tree.
      for (let pass = 0; pass < 2 * DV_LEVELS; pass++) {
        const half = 2 * DV_LEVELS - 1 - pass % (2 * DV_LEVELS);
        const lh = 4 * (half >> 1) + (pass < 2 * DV_LEVELS ? 2 : 0) + (half & 1);
        // Lower half last: the measure (whole level) runs once, before the first half.
        const first = (lh & 1) === 1;
        d.setBindGroup(0, this.depositBgs[lh]!);
        d.setPipeline(this.clearPipe!);
        d.dispatchWorkgroups((DV_N * DV_N * (DV_NZ / 2) * 16) / 512);
        if (first) {
          d.setPipeline(this.measurePipe!);
          d.dispatchWorkgroups(groups);
        }
        d.setPipeline(this.depositPipe!);
        d.dispatchWorkgroups(groups);
        d.setPipeline(this.resolvePipe!);
        d.setBindGroup(0, this.resolveBgs[lh]!);
        d.dispatchWorkgroups(DV_N / 4, DV_N / 4, DV_NZ / 8);
      }
      // The light groups' sources: the stellar grid's regions.
      d.setPipeline(this.illuminatePipe!);
      d.setBindGroup(0, this.illuminateBg!);
      d.dispatchWorkgroups(16);
      d.end();
    }
    const deposited = this.enabled && deposit;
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
    const plan = marchPlan(this.clock.marchMs(this.halfW * this.halfH));
    // Bands are whole march rows: no more than the height has.
    plan.bands = Math.ceil(this.halfH / bandRows(this.halfH, plan.bands));
    const batch = this.converge ? DV_ACC_FRAMES : this.accFrames ? plan.perSubmit : 1;
    const frames = cacheable ? Math.min(batch, DV_ACC_FRAMES - this.accFrames) : 1;
    const groups = marchGroups(this.accFrames, frames, plan);
    this.timedFrame = this.accFrames;
    this.accFrames += frames;
    this.ensureBands(plan.bands);
    // One group fits the budget with the deposit and the rest of the frame
    // (a fast device): one submit, as before. Otherwise each group is its own.
    const split = groups.length > 1 && (cut !== undefined || defer);
    if (split && deposited) cut?.('deposit', this.clock.estimate('deposit'), 0);
    for (let g = 0; g < groups.length; g++) {
      if (split && !cut && g > 0) {
        this.deferred = groups.slice(g);
        this.deferredTs = marchTimestamps;
        break;
      }
      this.encodeUnits(enc, groups[g]!, marchTimestamps);
      const pixels = this.groupPixels(groups[g]!);
      if (split) cut?.('march', pixels * this.clock.msPerPixel, pixels);
      else this.frameMarchPixels += pixels;
    }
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
      k = { key: '', frames: 0, tex: [0, 1, 2].map(() => this.device!.createTexture({
        size: [this.halfW, this.halfH, 1],
        format: 'rgba32float',
        usage: GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST,
      })) };
      this.kept.set(layer, k);
    }
    for (let i = 0; i < 3; i++) {
      enc.copyTextureToTexture({ texture: this.half[i]! }, { texture: k.tex[i]! }, [this.halfW, this.halfH, 1]);
    }
    k.key = key;
    k.frames = frames;
  }

  /** A caller that waits between submits encodes the deferred march groups one at a time. */
  get pendingGroups(): number {
    return this.deferred.length;
  }

  /** Encode the next deferred march group; returns its march pixels (for the submit's estimate). */
  encodeGroup(enc: GPUCommandEncoder): number {
    const group = this.deferred.shift();
    if (!group) return 0;
    this.encodeUnits(enc, group, this.deferredTs);
    if (!this.deferred.length) {
      this.deferredTs = undefined;
      const k = this.keepAfter;
      this.keepAfter = null;
      if (k) this.keep(enc, k.layer, k.key, k.frames);
    }
    return this.groupPixels(group);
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
   * last); each completed march after the first copies into the mean.
   */
  private encodeUnits(enc: GPUCommandEncoder, units: [number, number][],
    marchTimestamps: GPUComputePassTimestampWrites | undefined): void {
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
      p.setPipeline(this.marchPipe!);
      p.setBindGroup(0, this.marchBgs[j]!);
      p.setBindGroup(1, this.vt!.bindGroup()!);
      p.setBindGroup(2, this.bandBgs[b]!);
      p.dispatchWorkgroups(Math.ceil(this.halfW / 16), Math.ceil(rows / 2), 1);
      if (j === 0 && last) {
        p.setPipeline(this.spatialPipe!);
        p.setBindGroup(0, this.spatialBg!);
        p.dispatchWorkgroups(Math.ceil(this.halfW / 8), Math.ceil(this.halfH / 8), 1);
      }
      p.end();
      if (j > 0 && last) {
        for (let i = 0; i < 3; i++) {
          enc.copyTextureToTexture({ texture: this.scratch[i]! }, { texture: this.half[i]! }, [this.halfW, this.halfH, 1]);
        }
      }
    }
  }
}
