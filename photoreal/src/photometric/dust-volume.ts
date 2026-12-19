/**
 * The volume march. Dust, gas, their scattered light and IR are read through
 * the sparse brick tree (volume/host.ts, VolumeSampler); unresolved
 * starlight still comes from the stellar grids (concentric on the galaxy)
 * until S3. One march integrates both and records transmittance for point
 * stars.
 */
import { cameraEye, type CameraState } from '../rosse-core/camera';
import { LUT_N, LUT_NA } from './physics/dust/gamer';
import { blueNoiseRanks } from './generated/blue-noise';
import gamerLutUrl from './physics/data/gamer-lut.r16f?url';
import { stellarPattern, STELLAR_PATTERN_FLOATS } from './stellar-volume';
import type { GalaxyStructureContext } from './subsystems/galaxy-field';
import { GpuClock, bandRows, marchGroups, marchPlan, type BandPart, type SubmitCut } from './gpu/submit-budget';
import { VtHost, type VtSceneInput } from './volume/host';

export const DV_N = 128;
export const DV_NZ = 64;
export const DV_LEVELS = 6;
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
  deposit: string;
  resolve: string;
  march: string;
  spatial: string;
}

export class DustVolume {
  private device: GPUDevice | null = null;
  /** Per level: the scattered light's direction moment F and luminance S. */
  private momentLevels: GPUTexture[] = [];
  private accum: GPUBuffer | null = null;
  /** Ping-pong of the coarse-only field (G) the resolve pulls down level by level. */
  private gTex: GPUTexture[] = [];
  private clipBuf: GPUBuffer | null = null;
  private levelBufs: GPUBuffer[] = [];
  private sampler: GPUSampler | null = null;
  private tile: GPUTexture | null = null;
  private blue: GPUBuffer | null = null;
  /** The field is flat (unit) until the worker's bake arrives. */
  private tileReady = false;
  private depositPipe: GPUComputePipeline | null = null;
  private measurePipe: GPUComputePipeline | null = null;
  private clearPipe: GPUComputePipeline | null = null;
  private depositLayout: GPUBindGroupLayout | null = null;
  radiation: GPUBuffer | null = null;
  private illuminatePipe: GPUComputePipeline | null = null;
  private illuminateBg: GPUBindGroup | null = null;
  private starPeak: GPUBuffer | null = null;
  private resolvePipe: GPUComputePipeline | null = null;
  private marchPipe: GPUComputePipeline | null = null;
  private spatialPipe: GPUComputePipeline | null = null;
  /** The 3 x 3 tent: frame 0 from the march into the mean, and the mean into the raster's set. */
  private tentBgs: { frame0: GPUBindGroup; publish: GPUBindGroup } | null = null;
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
  /** Reprojection depth of this frame's march (reconstruction contract; not accumulated). */
  depth: GPUTexture | null = null;
  /**
   * Light froxel (FRAME-ARCH 5; march light_froxel): `tile` half-resolution
   * texels per cell across, `slices` log-spaced in depth. Budget parameters
   * (phone, raw mode: tile 1 and more slices), one pipeline.
   */
  froxel = { tile: 16, slices: 128 };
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
   * The raster reads `half`. Every march writes `half` and blends the running
   * mean held in `mean`, then copies back; until the mean holds every frame,
   * the raster's set shows it through the first frame's tent.
   */
  private half: GPUTexture[] = [];
  private mean: GPUTexture[] = [];
  /**
   * With supplementary filters every layer marches into `half` over levels
   * deposited with its own emission. Each layer (the display pass is -1)
   * keeps a copy of its mean, the march key and the phases it holds.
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
  /** DustClip: levels (lv, cfg) then the stellar pattern. */
  private readonly clipF32 = new Float32Array(28 + STELLAR_PATTERN_FLOATS);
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
      this.momentLevels.push(device.createTexture({
        size: [DV_N, DV_N, DV_NZ], dimension: '3d', format: 'rgba16float',
        usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
      }));
      // One uniform per level and z half: (level, first z slice of the half).
      for (let h = 0; h < 4; h++) {
        const buf = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
        device.queue.writeBuffer(buf, 0, Uint32Array.of(l, (h % 2) * DV_NZ / 2, h >> 1, 0));
        this.levelBufs.push(buf);
      }
    }
    for (let k = 0; k < 2; k++) {
      this.gTex.push(device.createTexture({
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
    this.starPeak = device.createBuffer({ size: 128, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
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
        buf(6, 'storage'), buf(7, 'storage'),
        buf(11, 'storage'), buf(12, 'storage'),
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
      store(30), buf(31, 'uniform'),
      tex(32, 'float', '3d'),
    ] });
    this.froxelLayout = device.createBindGroupLayout({ label: 'light froxel', entries: [
      buf(0, 'uniform'), buf(26, 'uniform'),
      { binding: 33, visibility: C, storageTexture: { access: 'write-only', format: 'rgba16float', viewDimension: '3d' } },
    ] });
    this.bandLayout = device.createBindGroupLayout({ label: 'dust march band', entries: [buf(0, 'uniform')] });
    this.spatialPipe = pipe(shaders.spatial);
    for (let j = 0; j < DV_ACC_FRAMES; j++) {
      const b = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      // cfg: the field filter as a fraction of the step (an eighth on the
      // resolved first frame, a thirty-third on averaged frames); step scale 1;
      // the light froxel's cell width in half-resolution texels.
      device.queue.writeBuffer(b, 0, Float32Array.of(...dvJitter(j), 1 / (j + 1), j === 0 ? 0.12 : 0.03, 1, this.froxel.tile, 0));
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
    for (const t of [...this.half, ...this.mean]) t.destroy();
    for (const k of this.kept.values()) for (const t of k.tex) t.destroy();
    this.kept.clear();
    const make = () => [0, 1, 2].map(() => this.device!.createTexture({
      size: [w, h, 1],
      format: 'rgba32float',
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST,
    }));
    this.half = make();
    this.mean = make();
    this.depth?.destroy();
    this.depth = this.device!.createTexture({ size: [w, h, 1], format: 'rgba32float',
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC });
    this.froxelTex?.destroy();
    const T = this.froxel.tile;
    this.froxelTex = this.device!.createTexture({ label: 'light froxel', dimension: '3d', format: 'rgba16float',
      size: [Math.ceil(w / T), Math.ceil(h / T), this.froxel.slices],
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING });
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
    this.tentBgs = null;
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

  bind(obs: GPUBuffer, _vol: GPUBuffer, splats: GPUBuffer, residuals: GPUBuffer, lodWeights: GPUBuffer,
    turbulence: GPUTextureView, repeat: GPUSampler): void {
    const dev = this.device!;
    if (this.marchBgs.length) return;
    if (!this.vt) {
      this.vt = new VtHost(dev, this.tile!, turbulence, repeat);
      this.vt.onReady = () => globalThis.dispatchEvent?.(new Event('rosse:vt-ready'));
      if (this.pendingScene) this.vt.setScene(this.pendingScene);
      const module = dev.createShaderModule({ code: this.marchCode, label: 'dust march' });
      this.marchPipe = dev.createComputePipeline({
        layout: dev.createPipelineLayout({ bindGroupLayouts: [this.marchLayout!, this.vt.layout, this.bandLayout!] }),
        compute: { module, entryPoint: 'main' },
      });
      this.froxelPipe = dev.createComputePipeline({
        layout: dev.createPipelineLayout({ bindGroupLayouts: [this.froxelLayout!, this.vt.layout] }),
        compute: { module, entryPoint: 'light_froxel' },
      });
    }
    for (let lh = 0; lh < 4 * DV_LEVELS; lh++) {
      const l = lh >> 2;
      const peak = this.starPeak!;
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
          { binding: 11, resource: { buffer: peak } },
          { binding: 12, resource: { buffer: this.radiation! } },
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
          { binding: 7, resource: { buffer: peak } },
          { binding: 8, resource: this.gTex[l % 2]!.createView({ dimension: '3d' }) },
          { binding: 10, resource: this.momentLevels[l]!.createView({ dimension: '3d' }) },
        ],
      }));
    }
    // Every frame marches into the raster's set. Frame 0 (blend weight 1,
    // reads nothing) is resolved into the mean by a 3 x 3 tent; later frames
    // blend the mean with themselves, then copy back. A mean of fewer than
    // all frames reaches the raster through the same tent (encodeUnits).
    const tent = (from: GPUTexture[], to: GPUTexture[]) => dev.createBindGroup({
      layout: this.spatialPipe!.getBindGroupLayout(0),
      entries: [
        ...from.map((t, i) => ({ binding: i, resource: t.createView() })),
        ...to.map((t, i) => ({ binding: 3 + i, resource: t.createView() })),
      ],
    });
    this.tentBgs = { frame0: tent(this.half, this.mean), publish: tent(this.mean, this.half) };
    this.froxelBg = dev.createBindGroup({ layout: this.froxelLayout!, entries: [
      { binding: 0, resource: { buffer: obs } },
      { binding: 26, resource: { buffer: this.accBufs[0]! } },
      { binding: 33, resource: this.froxelTex!.createView() },
    ] });
    this.froxelDirty = true;
    this.marchBgs = this.accBufs.map((acc) => {
      const [out, prev] = [this.half, this.mean];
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
          { binding: 31, resource: { buffer: this.blue! } },
          { binding: 30, resource: this.depth!.createView() },
          { binding: 32, resource: this.froxelTex!.createView() },
        ],
      });
    });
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
    if (this.armContext !== ctx) {
      this.armContext = ctx;
      this.markInputsChanged();
      this.pattern = stellarPattern(ctx);
    }
    u.set(this.pattern, 28);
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
    cut?: SubmitCut,
    defer = false,
  ): { deposited: boolean; marched: boolean } {
    const slots = activeSlots;
    const depKey = `${String(this.lutKey)}|${this.dataVersion}|${slots}|${this.enabled}|${Array.prototype.join.call(this.clipF32.subarray(0, 28))}|${this.depKeyIn}|${layer}`;
    const marchKey = `${depKey}|${this.marchKeyIn}|${this.tileReady}|${this.halfW}x${this.halfH}|${this.vt?.version ?? ''}`;
    // Supplementary layers and the display march after them share the
    // levels and `half`. A layer whose inputs hold restores its own copy, so
    // a refining frame redoes neither the deposits nor the marches.
    const shared = this.enabled && (layer >= 0 || this.filtered);
    const kept = shared ? this.kept.get(layer) : undefined;
    const need = layer < 0 && this.converge ? DV_ACC_FRAMES : 1;
    if (kept && kept.key === marchKey && kept.frames >= need) {
      for (let i = 0; i < 3; i++) {
        enc.copyTextureToTexture({ texture: kept.tex[i]! }, { texture: this.mean[i]! }, [this.halfW, this.halfH, 1]);
        enc.copyTextureToTexture({ texture: kept.tex[i]! }, { texture: this.half[i]! }, [this.halfW, this.halfH, 1]);
      }
      // A partial mean reaches the raster through the tent (encodeUnits);
      // a one-frame mean is frame 0's tent already.
      if (kept.frames > 1 && kept.frames < DV_ACC_FRAMES && this.tentBgs) {
        const t = enc.beginComputePass();
        t.setPipeline(this.spatialPipe!);
        t.setBindGroup(0, this.tentBgs.publish);
        t.dispatchWorkgroups(Math.ceil(this.halfW / 8), Math.ceil(this.halfH / 8), 1);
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
    // Disabled: the march writes an empty volume without reading the levels.
    if (this.enabled && deposit) {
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
    this.lastFrame = this.accFrames - 1;
    this.ensureBands(plan.bands);
    // The light froxel for this camera, bands and tree: once, in the first march pass encoded next.
    this.froxelDirty = true;
    // One group fits the budget with the deposit and the rest of the frame
    // (a fast device): one submit, as before. Otherwise each group is its own,
    // as is a march the clock asks to measure.
    const split = (groups.length > 1 || this.clock.probe) && (cut !== undefined || defer);
    if (split && deposited) cut?.('deposit', this.clock.estimate('deposit'), 0);
    for (let g = 0; g < groups.length; g++) {
      if (split && !cut && g > 0) {
        this.deferred = groups.slice(g);
        this.deferredTs = marchTimestamps;
        break;
      }
      this.encodeUnits(enc, groups[g]!, marchTimestamps);
      const pixels = this.groupPixels(groups[g]!);
      if (split && cut) cut('march', pixels * this.clock.msPerPixel, pixels, this.groupBand(groups[g]!));
      else this.frameMarch = { pixels: this.frameMarch.pixels + pixels, band: this.groupBand(groups[g]!) };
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
      enc.copyTextureToTexture({ texture: this.mean[i]! }, { texture: k.tex[i]! }, [this.halfW, this.halfH, 1]);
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
   * last); each completed march copies into the mean. The frame's last march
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
      if (this.froxelDirty && this.froxelPipe && this.froxelTex) {
        // Inside the march's (timed) pass: the froxel is part of the march's cost.
        this.froxelDirty = false;
        p.setPipeline(this.froxelPipe);
        p.setBindGroup(0, this.froxelBg!);
        p.setBindGroup(1, this.vt!.bindGroup()!);
        p.dispatchWorkgroups(Math.ceil(this.froxelTex.width / 8), Math.ceil(this.froxelTex.height / 8), this.froxelTex.depthOrArrayLayers);
      }
      p.setPipeline(this.marchPipe!);
      p.setBindGroup(0, this.marchBgs[j]!);
      p.setBindGroup(1, this.vt!.bindGroup()!);
      p.setBindGroup(2, this.bandBgs[b]!);
      p.dispatchWorkgroups(Math.ceil(this.halfW / 16), Math.ceil(rows / 2), 1);
      if (j === 0 && last) {
        p.setPipeline(this.spatialPipe!);
        p.setBindGroup(0, this.tentBgs!.frame0);
        p.dispatchWorkgroups(Math.ceil(this.halfW / 8), Math.ceil(this.halfH / 8), 1);
      }
      p.end();
      if (!last) continue;
      // Frame 0's tent wrote the mean; the raster shows it too. Later frames
      // marched the mean into the raster's set.
      const [from, to] = j === 0 ? [this.mean, this.half] : [this.half, this.mean];
      for (let i = 0; i < 3; i++) {
        enc.copyTextureToTexture({ texture: from[i]! }, { texture: to[i]! }, [this.halfW, this.halfH, 1]);
      }
      if (j > 0 && j === this.lastFrame && j < DV_ACC_FRAMES - 1) {
        const t = enc.beginComputePass();
        t.setPipeline(this.spatialPipe!);
        t.setBindGroup(0, this.tentBgs!.publish);
        t.dispatchWorkgroups(Math.ceil(this.halfW / 8), Math.ceil(this.halfH / 8), 1);
        t.end();
      }
    }
  }
}
