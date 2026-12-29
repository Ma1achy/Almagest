/**
 * Closure pages (FRAME-ARCH: reuse along the ray). While a distant camera
 * moves, the dust planes are read from a page: the light and optical depth of
 * CLOSURE_K depth segments along every half-resolution ray, marched for one
 * nearby camera and averaged over a few points. The next page is marched a
 * slice a frame, for the camera predicted at the middle of its use, so a
 * frame pays a small fixed part of a march. Shaders: dust-closure*.wgsl.
 *
 * Storing light and opacity per depth segment of each ray for reuse from new
 * views follows volumetric depth images (Frey, Sadlo and Ertl 2013).
 *
 * Inside a galaxy near dust outruns any page, so the part of each ray within
 * `near` of the page's eye is marched every frame and only the rest is read.
 */
import { cameraFocalPx, cameraFrame, cameraRotationMatrix, type CameraState } from '../../rosse-core/camera';

/** The march's planes: depths at each seventh of the column (two planes), then tau and emission. */
export const PLANE_FORMATS = ['rgba16float', 'rgba16float', 'rgba32float'] as const;

const PLANES = 4;            // depth segments (dust-closure.wgsl CL_K)
const POINTS = 32;           // jitter points in the uniform
const CUTS = [1.4, 0, -1.4]; // planes facing the page's camera, scene units about its origin, front first: for a disc seen edge-on
const RIM = 6;               // inside: joins in equal ratios from `near` to here
const DEPTH = 4;             // half-depth of the content, for what the page covers
const BOX = 8;               // half-width of a galaxy's box in its own units (dust-volume.ts): light lies no deeper
const LIGHT = 1e-3;          // store scale of the light (rgba16float)
const HISTORY = 8;
const MAX_LEAD = 6;          // most frames a page's light, and the fade from the page before, take
// Pages of fewer slices are shown so briefly that the grain of one point flickers: they are read through the 3 x 3
// tent a moving frame without pages is drawn through (always so inside a galaxy).
const SHORT = 16;
const STILL = 16;            // frames a held camera takes to prepare its page

export interface ClosureOptions {
  on: boolean;
  /** Also use pages inside a galaxy (shells.ts). */
  inside: boolean;
  /** Frames a page takes to march, and is then shown for. */
  minFrames: number;
  maxFrames: number;
  /** Whole-march equivalents a frame may spend on the next page. */
  share: number;
  maxPoints: number;
  /** Inside a galaxy: radius marched every frame (scene units), and the eye's travel, as a fraction of it, at which a page is no longer read. */
  near: number;
  maxTravel: number;
  /** View-axis turn in degrees, and log change of image scale, at which a page is no longer read. */
  maxTurnDeg: number;
  maxZoom: number;
  /** Average optical depth over a page's points instead of transmittance. */
  meanDepth: boolean;
  /** Half-thickness of a disc's dust layer, for the planes a page's segments join at (0: planes facing the camera). */
  slab: number;
  /** Weight of smooth starlight in a segment's depth, against 1 for dust, clusters and nebulae. */
  smooth: number;
  /** Most texels a page may extend past each edge of the frame; it marches only those its use needs. */
  margin: number;
  /** Inside a galaxy: depth shells a page holds beyond `near`, and a page's image scale: below 1 it is wider than the frame. */
  shells: number;
  /** The shells' edges lie in equal ratios from `near` to this (scene units); the last shell runs to infinity. */
  farthest: number;
  /** Radius of the host galaxy in its own units, at which the last shell ends; 0: at infinity, until something else draws what lies beyond. */
  edge: number;
  shellScale: number;
  /** The same in the fastest turns. */
  minScale: number;
  /** Length of a march step against today's: in the part marched every frame, and in each shell from the nearest out (the last value serves the rest). */
  nearStep: number;
  shellSteps: number[];
  /** Most a frame may spend on a shell's copy, in marches of that shell at today's step: a copy soon replaced takes longer steps. */
  shellWork: number;
  /** The fine dust walk's four numbers (DvAcc walk) in the shells' copies and in the part marched every frame. Empty: the plain march. */
  walkFill: number[];
  walkNear: number[];
  /** Weight of the middle ray of the 3 x 3 a copy's texel is made from, across, against 1 for each neighbour. */
  packTent: number;
  /** Shells, counted from the nearest of `shells`, that are cut in two at the middle distance: less parallax inside each. */
  splitShells: number[];
  /** Copies are drawn with the column and light that the frame's ray finds in the disc's smooth layers, not the copy's own. */
  slant: boolean;
  /** Fewest frames the nearest shell in use lasts, and the travel against its distance that may take in fast flight (maxTravel otherwise). */
  shellFrames: number;
  fastTravel: number;
  /** Above `easeStep` (the eye's motion in a frame against `near`) fastTravel grows with the speed to this power, up to mostTravel. */
  easeStep: number; easePower: number; mostTravel: number;
  /** Copies are read through a cubic instead of between two texels. */
  cubic: boolean;
  /** Distances tried in a copy for a nebula that lies elsewhere than the dust before it; 0 draws all light at its dust. */
  lightDepths: number;
  /** Most frames a shell's copy is shown for. */
  shellLife: number;
}
export const CLOSURE_DEFAULTS: ClosureOptions = {
  on: true, inside: true, minFrames: 2, maxFrames: 64, share: 1 / 56, maxPoints: 16, maxTurnDeg: 8, maxZoom: 0.15, margin: 96, near: 0.0635, maxTravel: 0.042, meanDepth: false, slab: 0.08, smooth: 0.1,
  shells: 6, farthest: 6, edge: 0, shellScale: 0.9, minScale: 0.6, nearStep: 0.5, shellSteps: [1], shellWork: 1, walkFill: [64, 0.012, 1, 1], walkNear: [], packTent: 2, splitShells: [], slant: true, shellFrames: 4, fastTravel: 0.07, easeStep: 0.02, easePower: 0.5, mostTravel: 0.28, cubic: true, lightDepths: 5, shellLife: 256,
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

const distant = (c: CameraState) => { const f = cameraFrame(c); return f.shift === f.axial; };
/** The camera uses pages: distant, or (with `inside`) well inside; not on the way between the two parametrisations. */
export const usable = (c: CameraState, o: ClosureOptions) => distant(c) || (o.inside && cameraFrame(c).shift === 0);

/** Turn of the view axis and change of image scale between two cameras, as a fraction of what a page allows. */
export function closureAge(a: CameraState, b: CameraState, o: ClosureOptions, axes: readonly (readonly number[])[] = []): number {
  const p = cameraRotationMatrix(a), q = cameraRotationMatrix(b);
  const turn = Math.hypot(p[6]! - q[6]!, p[7]! - q[7]!, p[8]! - q[8]!) * 180 / Math.PI;
  if (!distant(b)) {
    if (distant(a)) return Infinity;
    const x = cameraFrame(a).eye, y = cameraFrame(b).eye;
    // Turning costs only the rays that enter; past 30 degrees too little is left.
    return Math.max(Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) / (o.maxTravel * o.near), turn / 30, Math.abs(Math.log(cameraFocalPx(a) / cameraFocalPx(b))) / o.maxZoom);
  }
  // A ray's content spreads along it as 1 / cos of a disc's inclination, and so does the parallax inside a segment.
  // A quarter is left edge-on, where the segments bound the spread.
  const cos = Math.min(1, ...axes.map(n => Math.abs(n[0]! * p[6]! + n[1]! * p[7]! + n[2]! * p[8]!)));
  const allow = o.maxTurnDeg * Math.max(0.25, cos);
  const scale = (c: CameraState) => cameraFocalPx(c) / Math.max(cameraFrame(c).shift, 1e-6);
  return Math.max(turn / allow, Math.abs(Math.log(scale(a) / scale(b))) / o.maxZoom);
}

/** The camera's part of the observation uniform (view_projection.wgsl ObsUniform). */
export function writeObsCamera(f: Float32Array, camera: CameraState): void {
  const r = cameraRotationMatrix(camera), { origin, shift, eye } = cameraFrame(camera), focal = cameraFocalPx(camera);
  f.set([r[0]!, r[1]!, r[2]!, camera.width * 0.5, r[3]!, r[4]!, r[5]!, camera.height * 0.5, r[6]!, r[7]!, r[8]!, focal / Math.max(shift, 1e-6),
    r[0]!, r[3]!, r[6]!, origin[0], r[1]!, r[4]!, r[7]!, origin[1], r[2]!, r[5]!, r[8]!, origin[2], camera.width, camera.height, shift]);
  f[48] = Math.hypot(...eye); f[49] = focal;
}

export interface Disc { rotation: readonly number[]; scale: number; centre: readonly number[];
  /** Rms heights of its dust and its stars at a distance from its centre, all in its own units. */ heights?: (r: number) => [number, number] }

/**
 * Where a page's segments join. Dust lies in a thin layer and starlight in a thick one, and they shift differently
 * as the view turns: planes along the disc give the layer's two halves, and the light either side, their own depths.
 */
export function pageJoins(camera: CameraState, discs: readonly Disc[], slab: number): { plane: number[]; cuts: number[] } {
  const r = cameraRotationMatrix(camera), axis = [r[6]!, r[7]!, r[8]!], d = discs[0], o = cameraFrame(camera).origin;
  const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  if (d && slab > 0 && distant(camera)) {
    const m = d.rotation.slice(6, 9), k = Math.sign(dot(m, axis)) / Math.hypot(m[0]!, m[1]!, m[2]!), n = m.map(x => x * k), at = dot(n, d.centre) - dot(n, o);
    const flat = discs.every(e => Math.abs(dot(n, e.rotation.slice(6, 9))) > 0.999 && Math.abs(dot(n, e.centre) - dot(n, o) - at) < 0.02);
    // Every ray of the frame must cross them from the same side.
    if (flat && dot(n, axis) > 0.15 + Math.hypot(camera.width, camera.height) / (2 * cameraFocalPx(camera))) return { plane: n, cuts: [1, 0, -1].map(j => at + j * slab * d.scale) };
  }
  return { plane: axis, cuts: CUTS };
}

/** Greatest distance along any view of light from the camera's origin. */
export function sceneReach(camera: CameraState, discs: readonly Disc[]): number {
  const o = cameraFrame(camera).origin;
  return Math.max(DEPTH, ...(discs.length ? discs : [{ scale: 1, centre: [0, 0, 0] }]).map(d => Math.hypot(...d.centre.map((x, i) => x - o[i]!)) + Math.sqrt(3) * BOX * d.scale));
}

interface Page {
  camera: CameraState | null;
  key: string;
  points: number; slices: number; done: number;
  /** Frames before the first slice, which march the light froxel a few layers at a time. */
  lead: number;
  need: number[];
  /** Normal and offsets of the planes its segments join at, about its origin. */
  plane: number[]; cuts: number[];
  /** View axis at the end of its use, for the turn of the dust's light. */
  end: number[];
  /** Image scale relative to its camera's: below 1 when its use needs more than the margin holds. */
  scale: number;
  obs: GPUBuffer; acc: GPUBuffer; u: GPUBuffer;
  froxel: GPUTexture; seg: GPUTexture; dist: GPUTexture; turn: GPUTexture;
  froxelBg: GPUBindGroup; buildBg: GPUBindGroup; buildU: GPUBindGroup; readBg: GPUBindGroup; fillU: GPUBindGroup;
  /** Draws this page into the scratch planes. */
  oldBg: GPUBindGroup;
}
/** What the reader needs of a page. */
type Shown = Pick<Page, 'camera' | 'need' | 'scale' | 'points' | 'slices' | 'plane' | 'cuts' | 'end'>;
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
  /** Scratch planes for the part marched every frame. */
  nearPlanes: GPUTexture[];
  /** Scratch planes for the page shown before, while the new one fades in. */
  oldPlanes: GPUTexture[];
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
    out(12, 'r32float'), out(30, 'rgba16float'), out(34, 'rgba16float'), tex(20, '2d-array'), smp(21), buf(26, 'uniform'), buf(31, 'uniform'), tex(32, '3d')] });
  const uL = dev.createBindGroupLayout({ label: 'closure page', entries: [buf(2, 'uniform')] });
  const module = dev.createShaderModule({ code: host.code, label: 'closure march' });
  const constants = { DV_SEGMENTED: 1 };
  const layout = (g: GPUBindGroupLayout) => dev.createPipelineLayout({ bindGroupLayouts: [g, host.vtLayout, uL] });
  const buildPipe = dev.createComputePipeline({ layout: layout(buildL), compute: { module, entryPoint: 'cl_build', constants } });
  const turnPipe = dev.createComputePipeline({ layout: layout(buildL), compute: { module, entryPoint: 'cl_turn', constants } });
  const fillPipe = dev.createComputePipeline({ layout: layout(host.marchLayout), compute: { module, entryPoint: 'cl_fill', constants } });
  const nearPipe = dev.createComputePipeline({ layout: layout(host.marchLayout), compute: { module, entryPoint: 'cl_near', constants } });
  const readPipe = dev.createComputePipeline({ layout: 'auto', compute: { module: dev.createShaderModule({ code: host.readCode, label: 'closure read' }), entryPoint: 'main' } });
  return { buildL, uL, buildPipe, turnPipe, fillPipe, nearPipe, readPipe };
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
  private readonly turnPipe: GPUComputePipeline;
  private readonly fillPipe: GPUComputePipeline;
  private readonly nearPipe: GPUComputePipeline;
  private readonly readPipe: GPUComputePipeline;
  private history: CameraState[] = [];
  /** The page shown before, whose texels are still in the back page, and how far the new one has faded in. */
  private old: Shown | null = null;
  private fade = 0;
  private fades = 0;
  /** The front page was predicted from the motion under way. */
  private moving = false;
  /** The scene's discs: rotation (rows, the last its normal), scale and centre. */
  discs: Disc[] = [];
  private get axes(): number[][] { return this.discs.map(d => d.rotation.slice(6, 9)); }
  private readonly jitter = new Float32Array(4 * POINTS);
  /** Counters for tests and timing: whole pages marched at once, pages swapped in, frames with entering rays. */
  readonly stats = { frames: 0, whole: 0, pages: 0, fills: 0, points: 0, slices: 0 };

  constructor(dev: GPUDevice, w: number, h: number, host: ClosureHost, scene: ClosureScene, pipes: ClosurePipes, readonly options: ClosureOptions) {
    this.dev = dev; this.w = w; this.h = h;
    this.pw = w + 2 * options.margin; this.ph = h + 2 * options.margin;
    for (let i = 0; i < POINTS; i++) this.jitter.set([host.halton(i + 1, 5), host.halton(i + 1, 2), host.halton(i + 1, 3)], 4 * i);
    const usage = GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING;
    this.shown = PLANE_FORMATS.map((format, i) => dev.createTexture({ label: `dust planes ${i}`, size: [w, h], format, usage: usage | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC }));
    const { buildL, uL } = pipes;
    this.buildPipe = pipes.buildPipe; this.turnPipe = pipes.turnPipe; this.fillPipe = pipes.fillPipe; this.nearPipe = pipes.nearPipe; this.readPipe = pipes.readPipe;
    const linear = dev.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    const uniform = (size: number) => dev.createBuffer({ size, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const T = scene.froxelTile, arr = { dimension: '2d-array' as const };
    const page = (): Page => {
      const obs = uniform(304), acc = uniform(80), u = uniform(U_FLOATS * 4);
      dev.queue.writeBuffer(acc, 0, Float32Array.of(0, 0, 0, 1, 0.12, 1, T, 0));
      const froxel = dev.createTexture({ label: 'page froxel', dimension: '3d', format: 'rgba16float', size: [Math.ceil(this.pw / T), Math.ceil(this.ph / T), scene.froxelSlices], usage });
      const seg = dev.createTexture({ label: 'closure light', size: [this.pw, this.ph, PLANES], format: 'rgba16float', usage: usage | GPUTextureUsage.COPY_SRC });
      const dist = dev.createTexture({ label: 'closure depth', size: [this.pw, this.ph, PLANES], format: 'r32float', usage: usage | GPUTextureUsage.COPY_SRC });
      const turn = dev.createTexture({ label: 'page light turn', size: [froxel.width, froxel.height, PLANES], format: 'rgba16float', usage });
      const bg = (l: GPUBindGroupLayout, e: [number, GPUBindingResource][]) => dev.createBindGroup({ layout: l, entries: e.map(([binding, resource]) => ({ binding, resource })) });
      const read = (out: GPUTexture[], old: GPUTexture[]) => bg(this.readPipe.getBindGroupLayout(0), [[0, { buffer: u }], [1, seg.createView(arr)], [2, dist.createView(arr)], [3, linear], [12, turn.createView(arr)],
        [7, scene.nearPlanes[0]!.createView()], [8, scene.nearPlanes[1]!.createView()],
        ...out.map((t, i): [number, GPUBindingResource] => [4 + i, t.createView()]), ...old.map((t, i): [number, GPUBindingResource] => [9 + i, t.createView()])]);
      const group2 = bg(uL, [[2, { buffer: u }]]);
      return {
        camera: null, key: '', points: 0, slices: 1, done: 0, lead: 0, need: [0, 0, 0, 0], plane: [0, 0, 1], cuts: CUTS, end: [0, 0, 1], scale: 1, obs, acc, u, froxel, seg, dist, turn,
        froxelBg: bg(host.froxelLayout, [[0, { buffer: obs }], [26, { buffer: acc }], [33, froxel.createView()]]),
        buildBg: bg(buildL, [[0, { buffer: obs }], [1, { buffer: scene.clip }], [6, { buffer: scene.emit }], [9, scene.sampler], [10, { buffer: scene.peak }],
          [12, dist.createView(arr)], [30, seg.createView(arr)], [34, turn.createView(arr)], [20, scene.starMap.createView()], [21, scene.mapSampler], [26, { buffer: acc }], [31, { buffer: scene.blue }], [32, froxel.createView()]]),
        buildU: group2, fillU: group2,
        readBg: read(this.shown, scene.oldPlanes), oldBg: read(scene.oldPlanes, this.shown),
      };
    };
    this.front = page(); this.back = page();
    this.froxelPipe = host.froxelPipe;
  }
  private readonly froxelPipe: GPUComputePipeline;

  destroy(): void {
    for (const t of this.shown) t.destroy();
    for (const p of [this.front, this.back]) { for (const t of [p.froxel, p.seg, p.dist, p.turn]) t.destroy(); for (const b of [p.obs, p.acc, p.u]) b.destroy(); }
  }
  /** Bytes of the pages and planes. */
  get bytes(): number { return 2 * PLANES * this.pw * this.ph * 12 + 32 * this.w * this.h; }

  /** The scene, bands or camera jumped: nothing held describes them. */
  reset(): void { this.front.camera = this.back.camera = null; this.old = null; this.history = []; this.moving = false; }

  private cameraRow(c: CameraState, origin: readonly number[], margin: number, scale = 1): number[] {
    const r = cameraRotationMatrix(c), f = cameraFrame(c);
    return [r[0]!, r[1]!, r[2]!, c.width / 2 + 2 * margin, r[3]!, r[4]!, r[5]!, c.height / 2 + 2 * margin, r[6]!, r[7]!, r[8]!, cameraFocalPx(c) * scale,
      ...f.origin.map((x, i) => x - origin[i]!), f.shift];
  }
  /** `old`: weight of the page shown before, or -1 to draw that page; `p` describes the texels of `to`. */
  private writePage(p: Shown, now: CameraState, obs: Float32Array, slice: number, old = 0, to = p as Page): void {
    const f = new Float32Array(U_FLOATS), origin = cameraFrame(p.camera!).origin;
    f.set(this.cameraRow(now, origin, 0)); f.set(this.cameraRow(p.camera!, origin, this.options.margin, p.scale), 16);
    const R = distant(p.camera!) ? 0 : this.options.near;
    f.set(R ? [1, 2, 3].map(i => R * (RIM / R) ** (i / PLANES)) : p.cuts, 32); f[35] = R;
    const reach = R ? 0 : sceneReach(p.camera!, this.discs);
    f.set([R ? 1e-5 : -reach, R ? 40 : reach, +((R > 0 || p.slices > 1 && p.slices < SHORT) && p.points < 4), LIGHT, this.pw, this.ph, DEPTH, this.options.meanDepth ? 1 : 0, ...p.need, obs[36]!, obs[37]!, obs[38]!, obs[29]!], 36);
    new Uint32Array(f.buffer).set([slice, p.slices, 0, p.points], 52);
    f.set(p.plane, 56); f[59] = this.options.smooth; f.set(this.jitter, 64); f[67] = old;
    const axis = (c: CameraState) => [...cameraRotationMatrix(c)].slice(6), a = axis(p.camera!), n = axis(now), e = p.end.map((x, i) => x - a[i]!), l = e.reduce((s, x) => s + x * x, 0);
    f.set(p.end, 60); f[63] = R || l < 1e-10 ? 0 : Math.max(-1.25, Math.min(1.25, e.reduce((s, x, i) => s + x * (n[i]! - a[i]!), 0) / l));
    this.dev.queue.writeBuffer(to.u, 0, f);
  }
  private start(p: Page, camera: CameraState, key: string, points: number, slices: number, obs: Float32Array, uses: CameraState[] = [], lead = 0): void {
    let need = [0, 0, this.pw, this.ph], scale = 1;
    if (uses.length) {
      const fit = (k: number) => uses.map(c => this.bounds(c, camera, k)).reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
      let b = fit(1);
      if (b.every(Number.isFinite)) {
        const reach = Math.max((this.pw / 2 - b[0]) / this.pw, (b[2] - this.pw / 2) / this.pw, (this.ph / 2 - b[1]) / this.ph, (b[3] - this.ph / 2) / this.ph);
        scale = Math.max(0.85, Math.min(1, (0.5 - 5 / this.ph) / reach));
        if (scale < 1) b = fit(scale);
        need = [Math.max(0, Math.floor(b[0]) - 3), Math.max(0, Math.floor(b[1]) - 3), Math.min(this.pw, Math.ceil(b[2]) + 4), Math.min(this.ph, Math.ceil(b[3]) + 4)];
      }
    }
    const o = obs.slice(), m = 2 * this.options.margin;
    writeObsCamera(o, camera);
    o[3]! += m; o[7]! += m; o[24]! += 2 * m; o[25]! += 2 * m; o[11]! *= scale; o[49]! *= scale;
    this.dev.queue.writeBuffer(p.obs, 0, o.buffer as ArrayBuffer, o.byteOffset, o.byteLength);
    this.dev.queue.writeBuffer(p.acc, 16, Float32Array.of(points > 1 ? 0.03 : 0.12)); // the field filter, as in the production march
    Object.assign(p, { camera, key, points, slices, done: 0, need, scale, lead, end: [...cameraRotationMatrix(uses.at(-1) ?? camera)].slice(6), ...pageJoins(camera, this.discs, this.options.slab) });
  }
  private build(pass: GPUComputePassEncoder, p: Page, vt: GPUBindGroup): void {
    const parts = Math.max(1, p.lead);
    if (p.done < parts) {
      const layer = (i: number) => Math.round(i * p.froxel.depthOrArrayLayers / parts), first = layer(p.done);
      this.dev.queue.writeBuffer(p.acc, 28, Float32Array.of(first));
      pass.setPipeline(this.froxelPipe);
      pass.setBindGroup(0, p.froxelBg); pass.setBindGroup(1, vt);
      pass.dispatchWorkgroups(Math.ceil(p.froxel.width / 8), Math.ceil(p.froxel.height / 8), layer(p.done + 1) - first);
      if (p.lead) { p.done++; return; }
    }
    pass.setBindGroup(0, p.buildBg); pass.setBindGroup(1, vt); pass.setBindGroup(2, p.buildU);
    if (p.done === p.lead) {
      pass.setPipeline(this.turnPipe);
      pass.dispatchWorkgroups(Math.ceil(p.turn.width / 8), Math.ceil(p.turn.height / 8));
    }
    pass.setPipeline(this.buildPipe);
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
  frame(enc: GPUCommandEncoder, camera: CameraState, obs: Float32Array, key: string, vt: GPUBindGroup, froxelBg: GPUBindGroup, froxel: GPUTexture, fillBg: GPUBindGroup, nearBg: GPUBindGroup,
    timestampWrites?: GPUComputePassTimestampWrites): boolean {
    const o = this.options, last = this.history.at(-1), first = this.history[0];
    if (!last || !first || !usable(camera, o) || last.width !== camera.width || last.height !== camera.height) { this.reset(); this.note(camera); return false; }
    const jump = closureAge(last, camera, o, this.axes);
    const before = this.history.length;
    this.note(camera);
    if (jump > 0.5) { this.reset(); this.note(camera); return false; }
    // Motion per frame, over the last few frames.
    const ahead = (n: number) => extrapolateCamera(first, camera, n / before);
    this.stats.frames++;
    const pass = enc.beginComputePass({ timestampWrites });
    if (this.front.key !== key) this.front.camera = null;
    if (this.back.key !== key) this.back.camera = null;
    if (!this.front.camera || closureAge(this.front.camera, camera, o, this.axes) > 1) {
      // Nothing usable: one whole page of one point, what a moving frame costs without pages.
      const p = this.front;
      this.start(p, structuredClone(camera), key, 1, 1, obs, [camera, ahead(o.maxFrames)]);
      this.writePage(p, camera, obs, 0);
      this.build(pass, p, vt);
      this.stats.whole++;
      this.moving = false;
      this.back.camera = null; this.old = null;
    } else {
      const speed = closureAge(ahead(1), camera, o, this.axes);
      const b = this.back;
      // Abandon a page whose camera the motion no longer passes.
      if (b.camera && closureAge(b.camera, ahead(b.lead + b.slices - b.done), o, this.axes) > 1) b.camera = null;
      if (!b.camera) {
        // A page is shown while the next is marched, `span` frames: its camera is the one in the middle of them.
        const span = Math.round(Math.min(o.maxFrames, Math.max(o.minFrames, 1 / Math.max(speed, 1e-9))));
        // The first page of a move takes half as long: the one shown meanwhile was not made for it.
        // And no longer than the one shown will last: past that a whole page is marched at once.
        const left = Math.floor((1 - closureAge(this.front.camera, camera, o, this.axes)) / Math.max(speed, 1e-9));
        const total = Math.max(1, Math.min(this.moving ? span : Math.round(span / 2), left));
        // Its first frames march only its light, and leave the page before it readable to fade from.
        const lead = distant(camera) && total >= 8 ? Math.min(MAX_LEAD, Math.round(total / 8)) : 0, slices = total - lead;
        const points = Math.min(o.maxPoints, Math.max(1, Math.round(slices * o.share)));
        // Shown from the frame that marches its last slice.
        this.start(b, ahead(total - 1 + span / 2), key, points, slices, obs, [ahead(total - 1), ahead(total - 1 + span / 2), ahead(total + span)], lead);
        this.stats.points = points; this.stats.slices = total;
      }
      const swap = b.done + 1 === b.lead + b.slices;
      if (swap) {
        const { camera: c, need, scale, points, slices, plane, cuts, end } = this.front;
        this.old = distant(camera) && b.lead ? { camera: c, need, scale, points, slices, plane, cuts, end } : null;
        this.fade = 0; this.fades = b.lead + 1;
      }
      // The page before stays readable until the next one writes its first texel.
      const fading = this.old && this.fade < this.fades && (swap || b.done < b.lead);
      const weight = fading ? 1 - ++this.fade / (this.fades + 1) : 0;
      if (b.done >= b.lead) this.writePage(b, camera, obs, b.done - b.lead, swap ? weight : 0);
      if (b.done >= b.lead && !swap) this.old = null;
      this.build(pass, b, vt);
      if (swap) {
        this.back = this.front; this.front = b; this.back.camera = null;
        this.stats.pages++;
        this.moving = true;
      } else this.writePage(this.front, camera, obs, 0, weight);
      if (fading) {
        this.writePage(this.old!, camera, obs, 0, -1, this.back);
        pass.setPipeline(this.readPipe);
        pass.setBindGroup(0, this.back.oldBg);
        pass.dispatchWorkgroups(Math.ceil(this.w / 8), Math.ceil(this.h / 8));
      }
    }
    const inside = !distant(this.front.camera!), fills = !this.covers(camera);
    if (inside || fills) {
      pass.setPipeline(this.froxelPipe);
      pass.setBindGroup(0, froxelBg); pass.setBindGroup(1, vt);
      pass.dispatchWorkgroups(Math.ceil(froxel.width / 8), Math.ceil(froxel.height / 8), froxel.depthOrArrayLayers);
    }
    if (inside) {
      pass.setPipeline(this.nearPipe);
      pass.setBindGroup(0, nearBg); pass.setBindGroup(1, vt); pass.setBindGroup(2, this.front.fillU);
      pass.dispatchWorkgroups(Math.ceil(this.w / 16), Math.ceil(this.h / 2));
    }
    pass.setPipeline(this.readPipe);
    pass.setBindGroup(0, this.front.readBg);
    pass.dispatchWorkgroups(Math.ceil(this.w / 8), Math.ceil(this.h / 8));
    if (fills) {
      this.stats.fills++;
      pass.setPipeline(this.fillPipe);
      pass.setBindGroup(0, fillBg); pass.setBindGroup(1, vt); pass.setBindGroup(2, this.front.fillU);
      pass.dispatchWorkgroups(Math.ceil(this.w / 16), Math.ceil(this.h / 2));
    }
    pass.end();
    return true;
  }

  /** A held camera has a page of its own, so the next move starts without a whole march. */
  ready(camera: CameraState, key: string): boolean {
    return !usable(camera, this.options) || (this.front.key === key && !!this.front.camera && closureAge(this.front.camera, camera, this.options, this.axes) < 0.05);
  }
  /** March a slice of the held camera's page, once its own mean is whole. */
  still(enc: GPUCommandEncoder, camera: CameraState, obs: Float32Array, key: string, vt: GPUBindGroup): void {
    if (this.ready(camera, key)) return;
    const b = this.back, o = this.options;
    if (!b.camera || b.key !== key || b.slices !== STILL || closureAge(b.camera, camera, o, this.axes) > 0.01) this.start(b, structuredClone(camera), key, Math.min(o.maxPoints, Math.max(1, Math.round(o.maxFrames * o.share))), STILL, obs, [], 1);
    this.old = null;
    if (b.done >= b.lead) this.writePage(b, camera, obs, b.done - b.lead);
    const pass = enc.beginComputePass();
    this.build(pass, b, vt);
    pass.end();
    if (b.done === b.lead + b.slices) { this.back = this.front; this.front = b; this.back.camera = null; this.moving = false; }
  }

  /** March texels of `page` that a camera's frame corners fall on, over the depth of the content. */
  private bounds(camera: CameraState, page: CameraState, scale: number): [number, number, number, number] {
    const origin = cameraFrame(page).origin, far = distant(page), depths = far ? [-DEPTH, DEPTH] : [this.options.near, 40];
    const n = this.cameraRow(camera, origin, 0), p = this.cameraRow(page, origin, this.options.margin, scale), out: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const x of [0, this.w - 1]) for (const y of [0, this.h - 1]) for (const t of depths) {
      const ax = (2 * x + 1 - n[3]!) / n[11]!, ay = (2 * y + 1 - n[7]!) / n[11]!;
      const q = [0, 1, 2].map(i => { const s = n[i]! * ax + n[4 + i]! * ay; return n[12 + i]! + s * n[15]! + t * (s - n[8 + i]!); });
      const dot = (r: number) => q[0]! * p[r]! + q[1]! * p[r + 1]! + q[2]! * p[r + 2]!;
      const z = p[15]! - dot(8);
      if (z <= 0) return [-Infinity, -Infinity, Infinity, Infinity];
      const u = 0.5 * (p[3]! + p[11]! * dot(0) / z) - 0.5, v = 0.5 * (p[7]! + p[11]! * dot(4) / z) - 0.5;
      out[0] = Math.min(out[0], u); out[1] = Math.min(out[1], v); out[2] = Math.max(out[2], u); out[3] = Math.max(out[3], v);
    }
    return out;
  }
  /** The front page holds every ray of this camera (the corners decide: both maps are projective). */
  private covers(camera: CameraState): boolean {
    const p = this.front, b = this.bounds(camera, p.camera!, p.scale);
    // Inside a galaxy each ray decides (cl_covered).
    return distant(p.camera!) && b[0] >= p.need[0]! + 1.01 && b[1] >= p.need[1]! + 1.01 && b[2] <= p.need[2]! - 2.01 && b[3] <= p.need[3]! - 2.01;
  }
}
// now, page, cuts, lim, size, need, k_ext, grid, plane, turn, jitter
const U_FLOATS = 64 + 4 * POINTS;
