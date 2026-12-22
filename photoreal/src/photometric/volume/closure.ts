/**
 * Closure pages (FRAME-ARCH: reuse along the ray). While a distant camera
 * moves, the dust planes are read from a page: the light and optical depth of
 * CLOSURE_K depth segments along every half-resolution ray, marched for one
 * nearby camera and averaged over a few points. The next page is marched a
 * slice a frame, for the camera predicted at the middle of its use, so a
 * frame pays a small fixed part of a march. Shaders: dust-closure*.wgsl.
 *
 * Only distant cameras: from inside the disc a segment outlives a frame or
 * two at most (the experiment's lifetime tables), and the march stays.
 */
import { cameraFocalPx, cameraFrame, cameraRotationMatrix, type CameraState } from '../../rosse-core/camera';

const PLANES = 4;            // depth segments (dust-closure.wgsl CL_K)
const POINTS = 32;           // jitter points in the uniform
const CUTS = [1.4, 0, -1.4]; // planes facing the page's camera, scene units about its origin, front first
const NEAR = -60, FAR = 60;  // axial range about the origin
const DEPTH = 4;             // half-depth of the content, for what the page covers
const LIGHT = 1e-3;          // store scale of the light (rgba16float)
const HISTORY = 8;

export interface ClosureOptions {
  on: boolean;
  /** Frames a page takes to march, and is then shown for. */
  minFrames: number;
  maxFrames: number;
  /** Whole-march equivalents a frame may spend on the next page. */
  share: number;
  maxPoints: number;
  /** View-axis turn in degrees, and log change of image scale, at which a page is no longer read. */
  maxTurnDeg: number;
  maxZoom: number;
  /** Texels a page extends past each edge of the frame. */
  margin: number;
}
export const CLOSURE_DEFAULTS: ClosureOptions = {
  on: false, minFrames: 8, maxFrames: 64, share: 1 / 24, maxPoints: 16, maxTurnDeg: 8, maxZoom: 0.15, margin: 32,
};

type Quat = [number, number, number, number];
const mul = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];

/** The camera `n` times the change from `a` to `b` past `b`: angles and positions linear, scales geometric. */
export function extrapolateCamera(a: CameraState, b: CameraState, n: number): CameraState {
  const c = { ...b, panGal: [...b.panGal] as CameraState['panGal'] };
  for (const k of ['azDeg', 'inclDeg', 'paDeg', 'galacticLatitudeDeg', 'flyBankRad'] as const) {
    const x = a[k], y = b[k];
    if (x === undefined || y === undefined) continue;
    c[k] = y + n * (k === 'flyBankRad' ? y - x : y - x - 360 * Math.round((y - x) / 360));
  }
  for (const k of ['zoom', 'baseScale256', 'orbitDistance', 'focalLength_mm', 'fovYDeg'] as const) {
    const x = a[k], y = b[k];
    if (x && y && x > 0 && y > 0) c[k] = y * (y / x) ** n;
  }
  for (let i = 0; i < 3; i++) c.panGal[i] = b.panGal[i]! + n * (b.panGal[i]! - a.panGal[i]!);
  if (a.flyPos && b.flyPos) c.flyPos = b.flyPos.map((x, i) => x + n * (x - a.flyPos![i]!)) as typeof b.flyPos;
  if (a.flyQuat && b.flyQuat) {
    let q = mul(b.flyQuat, [-a.flyQuat[0], -a.flyQuat[1], -a.flyQuat[2], a.flyQuat[3]]);
    if (q[3] < 0) q = q.map(x => -x) as Quat;
    const s = Math.hypot(q[0], q[1], q[2]);
    if (s > 1e-12) {
      const half = Math.atan2(s, q[3]) * n, r = Math.sin(half) / s;
      c.flyQuat = mul([q[0] * r, q[1] * r, q[2] * r, Math.cos(half)], b.flyQuat);
    }
  }
  return c;
}

/** Turn of the view axis and change of image scale between two cameras, as a fraction of what a page allows. */
export function closureAge(a: CameraState, b: CameraState, o: ClosureOptions): number {
  const p = cameraRotationMatrix(a), q = cameraRotationMatrix(b);
  const turn = Math.hypot(p[6]! - q[6]!, p[7]! - q[7]!, p[8]! - q[8]!) * 180 / Math.PI;
  const scale = (c: CameraState) => cameraFocalPx(c) / Math.max(cameraFrame(c).shift, 1e-6);
  return Math.max(turn / o.maxTurnDeg, Math.abs(Math.log(scale(a) / scale(b))) / o.maxZoom);
}

/** The camera's part of the observation uniform (view_projection.wgsl ObsUniform). */
export function writeObsCamera(f: Float32Array, camera: CameraState): void {
  const r = cameraRotationMatrix(camera), { origin, shift, eye } = cameraFrame(camera), focal = cameraFocalPx(camera);
  f.set([r[0]!, r[1]!, r[2]!, camera.width * 0.5, r[3]!, r[4]!, r[5]!, camera.height * 0.5, r[6]!, r[7]!, r[8]!, focal / Math.max(shift, 1e-6),
    r[0]!, r[3]!, r[6]!, origin[0], r[1]!, r[4]!, r[7]!, origin[1], r[2]!, r[5]!, r[8]!, origin[2], camera.width, camera.height, shift]);
  f[48] = Math.hypot(...eye); f[49] = focal;
}

interface Page {
  camera: CameraState | null;
  key: string;
  points: number; slices: number; done: number;
  obs: GPUBuffer; acc: GPUBuffer; u: GPUBuffer;
  froxel: GPUTexture; seg: GPUTexture; dist: GPUTexture;
  froxelBg: GPUBindGroup; buildBg: GPUBindGroup; buildU: GPUBindGroup; readBg: GPUBindGroup; fillU: GPUBindGroup;
}
/** What the march host lends: its scene bindings and pipelines. */
export interface ClosureHost {
  code: string;
  readCode: string;
  marchLayout: GPUBindGroupLayout; vtLayout: GPUBindGroupLayout;
  froxelLayout: GPUBindGroupLayout; froxelPipe: GPUComputePipeline;
  halton: (i: number, b: number) => number;
}
export interface ClosureScene {
  clip: GPUBuffer; emit: GPUBuffer; sampler: GPUSampler; peak: GPUBuffer; starMap: GPUTexture; mapSampler: GPUSampler; blue: GPUBuffer;
  froxelTile: number; froxelSlices: number;
}

export type ClosurePipes = ReturnType<typeof closurePipes>;
export function closurePipes(dev: GPUDevice, host: ClosureHost) {
  const V = GPUShaderStage.COMPUTE;
  const buf = (binding: number, type: GPUBufferBindingType): GPUBindGroupLayoutEntry => ({ binding, visibility: V, buffer: { type } });
  const tex = (binding: number, viewDimension: GPUTextureViewDimension): GPUBindGroupLayoutEntry => ({ binding, visibility: V, texture: { sampleType: 'float', viewDimension } });
  const smp = (binding: number): GPUBindGroupLayoutEntry => ({ binding, visibility: V, sampler: { type: 'filtering' } });
  const out = (binding: number, format: GPUTextureFormat): GPUBindGroupLayoutEntry => ({ binding, visibility: V, storageTexture: { access: 'write-only', format, viewDimension: '2d-array' } });
  const buildL = dev.createBindGroupLayout({ label: 'closure build', entries: [buf(0, 'uniform'), buf(1, 'uniform'), buf(6, 'read-only-storage'), smp(9), buf(10, 'read-only-storage'),
    out(12, 'r32float'), out(30, 'rgba16float'), tex(20, '2d-array'), smp(21), buf(26, 'uniform'), buf(31, 'uniform'), tex(32, '3d')] });
  const uL = dev.createBindGroupLayout({ label: 'closure page', entries: [buf(2, 'uniform')] });
  const module = dev.createShaderModule({ code: host.code, label: 'closure march' });
  const layout = (g: GPUBindGroupLayout) => dev.createPipelineLayout({ bindGroupLayouts: [g, host.vtLayout, uL] });
  const buildPipe = dev.createComputePipeline({ layout: layout(buildL), compute: { module, entryPoint: 'cl_build' } });
  const fillPipe = dev.createComputePipeline({ layout: layout(host.marchLayout), compute: { module, entryPoint: 'cl_fill' } });
  const readPipe = dev.createComputePipeline({ layout: 'auto', compute: { module: dev.createShaderModule({ code: host.readCode, label: 'closure read' }), entryPoint: 'main' } });
  return { buildL, uL, buildPipe, fillPipe, readPipe };
}

export class ClosurePages {
  /** The planes the raster reads while pages are on. */
  readonly shown: GPUTexture[];
  private readonly dev: GPUDevice;
  private readonly w: number;
  private readonly h: number;
  private readonly pw: number;
  private readonly ph: number;
  private front: Page;
  private back: Page;
  private readonly buildPipe: GPUComputePipeline;
  private readonly fillPipe: GPUComputePipeline;
  private readonly readPipe: GPUComputePipeline;
  private history: CameraState[] = [];
  private readonly jitter = new Float32Array(4 * POINTS);
  /** Counters for tests and timing: whole pages marched at once, pages swapped in, frames with entering rays. */
  readonly stats = { frames: 0, whole: 0, pages: 0, fills: 0, points: 0, slices: 0 };

  constructor(dev: GPUDevice, w: number, h: number, host: ClosureHost, scene: ClosureScene, pipes: ClosurePipes, readonly options: ClosureOptions) {
    this.dev = dev; this.w = w; this.h = h;
    this.pw = w + 2 * options.margin; this.ph = h + 2 * options.margin;
    for (let i = 0; i < POINTS; i++) this.jitter.set([host.halton(i + 1, 5), host.halton(i + 1, 2), host.halton(i + 1, 3)], 4 * i);
    const usage = GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING;
    this.shown = [0, 1, 2].map(i => dev.createTexture({ label: `dust planes ${i}`, size: [w, h], format: 'rgba32float', usage: usage | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC }));
    const { buildL, uL } = pipes;
    this.buildPipe = pipes.buildPipe; this.fillPipe = pipes.fillPipe; this.readPipe = pipes.readPipe;
    const linear = dev.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    const uniform = (size: number) => dev.createBuffer({ size, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const T = scene.froxelTile, arr = { dimension: '2d-array' as const };
    const page = (): Page => {
      const obs = uniform(304), acc = uniform(32), u = uniform(U_FLOATS * 4);
      dev.queue.writeBuffer(acc, 0, Float32Array.of(0, 0, 0, 1, 0.12, 1, T, 0));
      const froxel = dev.createTexture({ label: 'page froxel', dimension: '3d', format: 'rgba16float', size: [Math.ceil(this.pw / T), Math.ceil(this.ph / T), scene.froxelSlices], usage });
      const seg = dev.createTexture({ label: 'closure light', size: [this.pw, this.ph, PLANES], format: 'rgba16float', usage: usage | GPUTextureUsage.COPY_SRC });
      const dist = dev.createTexture({ label: 'closure depth', size: [this.pw, this.ph, PLANES], format: 'r32float', usage: usage | GPUTextureUsage.COPY_SRC });
      const bg = (l: GPUBindGroupLayout, e: [number, GPUBindingResource][]) => dev.createBindGroup({ layout: l, entries: e.map(([binding, resource]) => ({ binding, resource })) });
      const group2 = bg(uL, [[2, { buffer: u }]]);
      return {
        camera: null, key: '', points: 0, slices: 1, done: 0, obs, acc, u, froxel, seg, dist,
        froxelBg: bg(host.froxelLayout, [[0, { buffer: obs }], [26, { buffer: acc }], [33, froxel.createView()]]),
        buildBg: bg(buildL, [[0, { buffer: obs }], [1, { buffer: scene.clip }], [6, { buffer: scene.emit }], [9, scene.sampler], [10, { buffer: scene.peak }],
          [12, dist.createView(arr)], [30, seg.createView(arr)], [20, scene.starMap.createView()], [21, scene.mapSampler], [26, { buffer: acc }], [31, { buffer: scene.blue }], [32, froxel.createView()]]),
        buildU: group2, fillU: group2,
        readBg: bg(this.readPipe.getBindGroupLayout(0), [[0, { buffer: u }], [1, seg.createView(arr)], [2, dist.createView(arr)], [3, linear],
          ...this.shown.map((t, i): [number, GPUBindingResource] => [4 + i, t.createView()])]),
      };
    };
    this.front = page(); this.back = page();
    this.froxelPipe = host.froxelPipe;
  }
  private readonly froxelPipe: GPUComputePipeline;

  destroy(): void {
    for (const t of this.shown) t.destroy();
    for (const p of [this.front, this.back]) { for (const t of [p.froxel, p.seg, p.dist]) t.destroy(); for (const b of [p.obs, p.acc, p.u]) b.destroy(); }
  }
  /** Bytes of the pages and planes. */
  get bytes(): number { return 2 * PLANES * this.pw * this.ph * 12 + 3 * this.w * this.h * 16; }

  /** The scene, bands or camera jumped: nothing held describes them. */
  reset(): void { this.front.camera = this.back.camera = null; this.history = []; }

  private cameraRow(c: CameraState, origin: readonly number[], margin: number): number[] {
    const r = cameraRotationMatrix(c), f = cameraFrame(c);
    return [r[0]!, r[1]!, r[2]!, c.width / 2 + 2 * margin, r[3]!, r[4]!, r[5]!, c.height / 2 + 2 * margin, r[6]!, r[7]!, r[8]!, cameraFocalPx(c),
      ...f.origin.map((x, i) => x - origin[i]!), f.shift];
  }
  private writePage(p: Page, now: CameraState, obs: Float32Array, slice: number): void {
    const f = new Float32Array(U_FLOATS), origin = cameraFrame(p.camera!).origin;
    f.set(this.cameraRow(now, origin, 0)); f.set(this.cameraRow(p.camera!, origin, this.options.margin), 16);
    f.set(CUTS, 32); f.set([NEAR, FAR, p.points > 1 ? 0.03 : 0.12, LIGHT, this.pw, this.ph, DEPTH, 0, obs[36]!, obs[37]!, obs[38]!, obs[29]!], 36);
    new Uint32Array(f.buffer).set([slice, p.slices, 0, p.points], 48);
    f.set(this.jitter, 52);
    this.dev.queue.writeBuffer(p.u, 0, f);
  }
  private start(p: Page, camera: CameraState, key: string, points: number, slices: number, obs: Float32Array): void {
    const o = obs.slice(), m = 2 * this.options.margin;
    writeObsCamera(o, camera);
    o[3]! += m; o[7]! += m; o[24]! += 2 * m; o[25]! += 2 * m;
    this.dev.queue.writeBuffer(p.obs, 0, o.buffer as ArrayBuffer, o.byteOffset, o.byteLength);
    Object.assign(p, { camera, key, points, slices, done: 0 });
  }
  private build(pass: GPUComputePassEncoder, p: Page, vt: GPUBindGroup): void {
    if (p.done === 0) {
      pass.setPipeline(this.froxelPipe);
      pass.setBindGroup(0, p.froxelBg); pass.setBindGroup(1, vt);
      pass.dispatchWorkgroups(Math.ceil(p.froxel.width / 8), Math.ceil(p.froxel.height / 8), p.froxel.depthOrArrayLayers);
    }
    pass.setPipeline(this.buildPipe);
    pass.setBindGroup(0, p.buildBg); pass.setBindGroup(1, vt); pass.setBindGroup(2, p.buildU);
    pass.dispatchWorkgroups(Math.ceil(this.pw / 16), Math.ceil(Math.ceil(this.ph / 2) / p.slices));
    p.done++;
  }

  /** The camera of a frame that does not use pages: motion is judged from it. */
  note(camera: CameraState): void {
    this.history.push(structuredClone(camera));
    if (this.history.length > HISTORY + 1) this.history.shift();
  }

  /**
   * Draw this frame's planes from the front page and march the next slice.
   * False when the camera did not move from a known one, or is too close:
   * the caller marches, as it does with pages off.
   */
  frame(enc: GPUCommandEncoder, camera: CameraState, obs: Float32Array, key: string, vt: GPUBindGroup, froxelBg: GPUBindGroup, froxel: GPUTexture, fillBg: GPUBindGroup,
    timestampWrites?: GPUComputePassTimestampWrites): boolean {
    const o = this.options, last = this.history.at(-1), first = this.history[0];
    const { shift, axial } = cameraFrame(camera);
    if (!last || !first || shift !== axial || last.width !== camera.width || last.height !== camera.height) { this.reset(); this.note(camera); return false; }
    const jump = closureAge(last, camera, o);
    const before = this.history.length;
    this.note(camera);
    if (jump > 0.5) { this.reset(); this.note(camera); return false; }
    // Motion per frame, over the last few frames.
    const ahead = (n: number) => extrapolateCamera(first, camera, n / before);
    this.stats.frames++;
    const pass = enc.beginComputePass({ timestampWrites });
    if (this.front.key !== key) this.front.camera = null;
    if (this.back.key !== key) this.back.camera = null;
    if (!this.front.camera || closureAge(this.front.camera, camera, o) > 1) {
      // Nothing usable: one whole page of one point, what a moving frame costs without pages.
      const p = this.front;
      this.start(p, structuredClone(camera), key, 1, 1, obs);
      this.writePage(p, camera, obs, 0);
      this.build(pass, p, vt);
      this.stats.whole++;
      this.back.camera = null;
    } else {
      const speed = closureAge(ahead(1), camera, o);
      const b = this.back;
      // Abandon a page whose camera the motion no longer passes.
      if (b.camera && closureAge(b.camera, ahead(b.slices - b.done), o) > 1) b.camera = null;
      if (!b.camera) {
        // Shown from half its span before its camera to half after, within half the allowance each way.
        const slices = Math.round(Math.min(o.maxFrames, Math.max(o.minFrames, 1 / Math.max(speed, 1e-9))));
        const points = Math.min(o.maxPoints, Math.max(1, Math.round(slices * o.share)));
        this.start(b, ahead(1.5 * slices), key, points, slices, obs);
        this.stats.points = points; this.stats.slices = slices;
      }
      this.writePage(b, camera, obs, b.done);
      this.build(pass, b, vt);
      if (b.done === b.slices) {
        this.back = this.front; this.front = b; this.back.camera = null;
        this.stats.pages++;
      } else this.writePage(this.front, camera, obs, 0);
    }
    pass.setPipeline(this.readPipe);
    pass.setBindGroup(0, this.front.readBg);
    pass.dispatchWorkgroups(Math.ceil(this.w / 8), Math.ceil(this.h / 8));
    if (!this.covers(camera)) {
      this.stats.fills++;
      pass.setPipeline(this.froxelPipe);
      pass.setBindGroup(0, froxelBg); pass.setBindGroup(1, vt);
      pass.dispatchWorkgroups(Math.ceil(froxel.width / 8), Math.ceil(froxel.height / 8), froxel.depthOrArrayLayers);
      pass.setPipeline(this.fillPipe);
      pass.setBindGroup(0, fillBg); pass.setBindGroup(1, vt); pass.setBindGroup(2, this.front.fillU);
      pass.dispatchWorkgroups(Math.ceil(this.w / 16), Math.ceil(this.h / 2));
    }
    pass.end();
    return true;
  }

  /** The front page holds every ray of this camera (the corners decide: both maps are projective). */
  private covers(camera: CameraState): boolean {
    const page = this.front.camera!, origin = cameraFrame(page).origin;
    const n = this.cameraRow(camera, origin, 0), p = this.cameraRow(page, origin, this.options.margin);
    for (const x of [0, this.w - 1]) for (const y of [0, this.h - 1]) for (const t of [-DEPTH, DEPTH]) {
      const ax = (2 * x + 1 - n[3]!) / n[11]!, ay = (2 * y + 1 - n[7]!) / n[11]!;
      const q = [0, 1, 2].map(i => { const s = n[i]! * ax + n[4 + i]! * ay; return n[12 + i]! + s * n[15]! + t * (s - n[8 + i]!); });
      const dot = (r: number) => q[0]! * p[r]! + q[1]! * p[r + 1]! + q[2]! * p[r + 2]!;
      const z = p[15]! - dot(8), u = 0.5 * (p[3]! + p[11]! * dot(0) / z) - 0.5, v = 0.5 * (p[7]! + p[11]! * dot(4) / z) - 0.5;
      if (u < 1.01 || v < 1.01 || u > this.pw - 2.01 || v > this.ph - 2.01) return false;
    }
    return true;
  }
}
// now, page, cuts, lim, size, k_ext, grid, jitter
const U_FLOATS = 52 + 4 * POINTS;
