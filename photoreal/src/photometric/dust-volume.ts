/**
 * Dust as one continuous volume. Dust packets are deposited (smooth envelopes only) into a
 * camera-centred clipmap of nested 3D grids, then one half-resolution march per pixel integrates
 * extinction and emission with detail from a single world-space field F(x) (dust-field.wgsl).
 * The raster no longer shades dust packets; every other splat takes the march's transmittance
 * at its own depth. See the dust-volume-*.wgsl shaders.
 */
import { cameraEye, cameraRotationMatrix, type CameraState } from '../rosse-core/camera';

export const DV_N = 128;
export const DV_NZ = 64;
export const DV_LEVELS = 6;
// z voxel / xy voxel: a level spans E/8 above and below the mid-plane, so
// the coarse levels a distant column passes through still resolve the dust layer.
const DV_ZRATIO = 0.25;
// Scale of the per-octave lognormal sigma of dust_field (1 = shader defaults).
export const DV_FIELD_SIGMA = 0.7;
// The volume replaces dust chords in the full scene. Development A/B only.
export const DUST_VOLUME = true;
// Development switches (?dvdebug=nodeposit|nomarch|...), never set by the product.
const DEBUG = new URLSearchParams(globalThis.location?.search ?? '').get('dvdebug') ?? '';

export interface DustVolumeShaders {
  deposit: string;
  resolve: string;
  march: string;
}

export class DustVolume {
  private device: GPUDevice | null = null;
  private levels: GPUTexture[] = [];
  private storageViews: GPUTextureView[] = [];
  private sampledViews: GPUTextureView[] = [];
  private accum: GPUBuffer | null = null;
  private clipBuf: GPUBuffer | null = null;
  private occupancy: GPUBuffer | null = null;
  private levelBufs: GPUBuffer[] = [];
  private sampler: GPUSampler | null = null;
  private noiseView: GPUTextureView | null = null;
  private noiseSampler: GPUSampler | null = null;
  private hasNoise = false;
  private depositPipe: GPUComputePipeline | null = null;
  private measurePipe: GPUComputePipeline | null = null;
  private clearPipe: GPUComputePipeline | null = null;
  private depositLayout: GPUBindGroupLayout | null = null;
  private peak: GPUBuffer | null = null;
  private resolvePipe: GPUComputePipeline | null = null;
  private marchPipe: GPUComputePipeline | null = null;
  private depositBgs: GPUBindGroup[] = [];
  private resolveBgs: GPUBindGroup[] = [];
  private marchBg: GPUBindGroup | null = null;
  private half: GPUTexture[] = [];
  private halfW = 0;
  private halfH = 0;
  dustEmit: GPUBuffer | null = null;
  private emitCap = 0;
  private readonly clipF32 = new Float32Array(28);
  enabled = false;

  init(
    device: GPUDevice,
    shaders: DustVolumeShaders,
    noise: { view: GPUTextureView; sampler: GPUSampler } | null,
    fallbackNoise: { view: GPUTextureView; sampler: GPUSampler },
  ): void {
    this.device = device;
    for (let l = 0; l < DV_LEVELS; l++) {
      const tex = device.createTexture({
        size: [DV_N, DV_N, DV_NZ],
        dimension: '3d',
        format: 'rgba16float',
        usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
      });
      this.levels.push(tex);
      this.storageViews.push(tex.createView({ dimension: '3d' }));
      this.sampledViews.push(tex.createView({ dimension: '3d' }));
      const buf = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      device.queue.writeBuffer(buf, 0, Uint32Array.of(l, DEBUG.includes('noscatter') ? 1 : 0, 0, 0));
      this.levelBufs.push(buf);
    }
    this.accum = device.createBuffer({
      size: DV_N * DV_N * DV_NZ * 16,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
    });
    this.occupancy = device.createBuffer({ size: DV_LEVELS * 2048 * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
    this.peak = device.createBuffer({ size: 32, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.clipBuf = device.createBuffer({ size: 112, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.sampler = device.createSampler({
      magFilter: 'linear', minFilter: 'linear',
      addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge', addressModeW: 'clamp-to-edge',
    });
    this.hasNoise = noise !== null;
    this.noiseView = (noise ?? fallbackNoise).view;
    this.noiseSampler = (noise ?? fallbackNoise).sampler;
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
        buf(11, 'storage'),
      ],
    });
    const depositModule = device.createShaderModule({ code: shaders.deposit });
    const layout = device.createPipelineLayout({ bindGroupLayouts: [this.depositLayout] });
    this.depositPipe = device.createComputePipeline({ layout, compute: { module: depositModule, entryPoint: 'main' } });
    this.measurePipe = device.createComputePipeline({ layout, compute: { module: depositModule, entryPoint: 'measure' } });
    this.clearPipe = device.createComputePipeline({ layout, compute: { module: depositModule, entryPoint: 'clear_accum' } });
    this.resolvePipe = pipe(shaders.resolve);
    this.marchPipe = pipe(shaders.march);
    this.ensureHalf(64, 64);
  }

  /** Per-splat emission buffer written by the cull. Returns true when reallocated. */
  ensureEmit(cap: number): boolean {
    if (this.dustEmit && this.emitCap >= cap) return false;
    this.dustEmit?.destroy();
    this.dustEmit = this.device!.createBuffer({ size: Math.max(cap, 1) * 16, usage: GPUBufferUsage.STORAGE });
    this.emitCap = cap;
    this.invalidate();
    return true;
  }

  /** Half-resolution march outputs. Returns true when reallocated. */
  ensureHalf(w: number, h: number): boolean {
    if (this.half.length && this.halfW === w && this.halfH === h) return false;
    for (const t of this.half) t.destroy();
    this.half = [0, 1, 2].map(() => this.device!.createTexture({
      size: [w, h, 1],
      format: 'rgba32float',
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC,
    }));
    this.halfW = w;
    this.halfH = h;
    this.invalidate();
    return true;
  }

  /** Development readback: occupancy per level and the march's total tau_V (row-major, half res). */
  async debugRead(): Promise<{ occupied: number[]; tau: Float32Array; w: number; h: number }> {
    const dev = this.device!;
    const occ = dev.createBuffer({ size: this.occupancy!.size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const bpr = Math.ceil((this.halfW * 16) / 256) * 256;
    const img = dev.createBuffer({ size: bpr * this.halfH, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = dev.createCommandEncoder();
    enc.copyBufferToBuffer(this.occupancy!, 0, occ, 0, this.occupancy!.size);
    enc.copyTextureToBuffer({ texture: this.half[2]! }, { buffer: img, bytesPerRow: bpr }, [this.halfW, this.halfH, 1]);
    dev.queue.submit([enc.finish()]);
    await Promise.all([occ.mapAsync(GPUMapMode.READ), img.mapAsync(GPUMapMode.READ)]);
    const o = new Uint32Array(occ.getMappedRange());
    const occupied = Array.from({ length: DV_LEVELS }, (_, l) => o.subarray(l * 2048, (l + 1) * 2048).reduce((a, b) => a + b, 0));
    const raw = new Float32Array(img.getMappedRange());
    const tau = new Float32Array(this.halfW * this.halfH);
    for (let y = 0; y < this.halfH; y++) for (let x = 0; x < this.halfW; x++) tau[y * this.halfW + x] = raw[(y * bpr) / 4 + x * 4]!;
    const c = ((this.halfH >> 1) * bpr) / 4 + (this.halfW >> 1) * 4;
    (globalThis as { dvCentre?: number[] }).dvCentre = Array.from(raw.subarray(c, c + 4));
    occ.destroy(); img.destroy();
    return { occupied, tau, w: this.halfW, h: this.halfH };
  }

  invalidate(): void {
    this.depositBgs = [];
    this.resolveBgs = [];
    this.marchBg = null;
  }

  /** Raster bindings 19..21. */
  rasterEntries(): GPUBindGroupEntry[] {
    return this.half.map((t, i) => ({ binding: 19 + i, resource: t.createView() }));
  }

  bind(obs: GPUBuffer, vol: GPUBuffer, splats: GPUBuffer, residuals: GPUBuffer, lodWeights: GPUBuffer,
    ext3d: GPUTextureView, ext3dSampler: GPUSampler): void {
    const dev = this.device!;
    if (this.marchBg) return;
    for (let l = 0; l < DV_LEVELS; l++) {
      this.depositBgs.push(dev.createBindGroup({
        layout: this.depositLayout!,
        entries: [
          { binding: 0, resource: { buffer: obs } },
          { binding: 1, resource: { buffer: this.clipBuf! } },
          { binding: 2, resource: { buffer: this.levelBufs[l]! } },
          { binding: 3, resource: { buffer: splats } },
          { binding: 4, resource: { buffer: residuals } },
          { binding: 5, resource: { buffer: lodWeights } },
          { binding: 6, resource: { buffer: this.dustEmit! } },
          { binding: 7, resource: { buffer: this.accum! } },
          { binding: 8, resource: { buffer: vol } },
          { binding: 9, resource: ext3d },
          { binding: 10, resource: ext3dSampler },
          { binding: 11, resource: { buffer: this.peak! } },
        ],
      }));
      this.resolveBgs.push(dev.createBindGroup({
        layout: this.resolvePipe!.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.clipBuf! } },
          { binding: 1, resource: { buffer: this.levelBufs[l]! } },
          { binding: 2, resource: { buffer: this.accum! } },
          // The coarsest level reads nothing; bind any other level.
          { binding: 3, resource: this.sampledViews[l + 1 < DV_LEVELS ? l + 1 : 0]! },
          { binding: 4, resource: this.sampler! },
          { binding: 5, resource: this.storageViews[l]! },
          { binding: 6, resource: { buffer: this.occupancy! } },
          { binding: 7, resource: { buffer: this.peak! } },
        ],
      }));
    }
    this.marchBg = dev.createBindGroup({
      layout: this.marchPipe!.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: obs } },
        { binding: 1, resource: { buffer: this.clipBuf! } },
        { binding: 2, resource: { buffer: vol } },
        ...this.sampledViews.map((v, i) => ({ binding: 3 + i, resource: v })),
        { binding: 9, resource: this.sampler! },
        { binding: 10, resource: this.noiseView! },
        { binding: 11, resource: this.noiseSampler! },
        ...this.half.map((t, i) => ({ binding: 12 + i, resource: t.createView() })),
        { binding: 15, resource: { buffer: this.occupancy! } },
        { binding: 16, resource: { buffer: this.peak! } },
      ],
    });
  }

  /**
   * Place the clipmap. `vol` is the compiled volumetric uniform (galaxy box at floats 12..15
   * and 20). Each level centre follows the camera's pivot,
   * stays inside the galaxy box and snaps to two of its own voxels, so the deposit is identical
   * from frame to frame while the camera moves within a voxel pair.
   */
  writeUniforms(queue: GPUQueue, camera: CameraState, vol: Float32Array, enabled: boolean): void {
    const u = this.clipF32;
    const galC = [vol[12] ?? 0, vol[13] ?? 0, vol[14] ?? 0];
    const galE = 1 / Math.max(vol[15] ?? 0.2, 1e-6);
    const galEz = 1 / Math.max(vol[20] ?? 0.6, 1e-6);
    const eye = cameraEye(camera);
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
      const ez = e * DV_ZRATIO * (DV_NZ / DV_N);
      const v = (2 * e) / DV_N;
      const vz = v * DV_ZRATIO;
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
    u[25] = enabled && DUST_VOLUME && (vol[15] ?? 0) > 0 ? 1 : 0;
    u[26] = 1;
    u[27] = DEBUG.includes('nonoise') ? 0 : this.hasNoise ? Number(/sig([\d.]+)/.exec(DEBUG)?.[1] ?? DV_FIELD_SIGMA) : 0;
    this.enabled = u[25] === 1;
    queue.writeBuffer(this.clipBuf!, 0, u);
  }

  /** Deposit and resolve every level (coarsest first) in one timed pass, then march in another. */
  encode(
    enc: GPUCommandEncoder,
    activeSlots: number,
    depositTimestamps: GPUComputePassTimestampWrites | undefined,
    marchTimestamps: GPUComputePassTimestampWrites | undefined,
  ): void {
    // Disabled: the march writes an empty volume without reading the levels.
    if (this.enabled) {
      enc.clearBuffer(this.occupancy!);
      enc.clearBuffer(this.peak!);
      // Dispatches in one pass see each other's writes, level by level.
      const groups = Math.ceil(Math.max(activeSlots, 1) / 64);
      const d = enc.beginComputePass({ timestampWrites: depositTimestamps });
      for (let l = DV_LEVELS - 1; l >= 0; l--) {
        d.setBindGroup(0, this.depositBgs[l]!);
        d.setPipeline(this.clearPipe!);
        d.dispatchWorkgroups((DV_N * DV_N * DV_NZ * 4) / 256);
        d.setPipeline(this.measurePipe!);
        d.dispatchWorkgroups(groups);
        d.setPipeline(this.depositPipe!);
        d.dispatchWorkgroups(groups);
        d.setPipeline(this.resolvePipe!);
        d.setBindGroup(0, this.resolveBgs[l]!);
        d.dispatchWorkgroups(DV_N / 4, DV_N / 4, DV_NZ / 4);
      }
      d.end();
    } else if (depositTimestamps) {
      enc.beginComputePass({ timestampWrites: depositTimestamps }).end();
    }
    const p = enc.beginComputePass({ timestampWrites: marchTimestamps });
    p.setPipeline(this.marchPipe!);
    p.setBindGroup(0, this.marchBg!);
    p.dispatchWorkgroups(Math.ceil(this.halfW / 8), Math.ceil(this.halfH / 8), 1);
    p.end();
  }
}
