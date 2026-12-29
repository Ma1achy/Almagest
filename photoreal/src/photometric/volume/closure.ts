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
const WHOLE = 16;            // submits a page marched at once is spread over: one long submit can cost the device
const STILL = 16;            // frames a held camera takes to prepare its page
const FIRST = 0.75;          // of a page's life, for which the first page of a move is marched
const STRIP = 5;             // the strip holds one row in so many (framePlan never gives the lead more)
// Estimated work of a row pair, in ms on an M3 Pro (only the ratios count): fitted to 40 bands of rows each of four views
// timed by GPU stamps (tools/closure-cache/rows.js; correlation .97 edge on, .85 triple, .62 close, .35 face on, where rows differ little).
const COST_RAYS = 24;
const COST_EMPTY = 0.02;
const COST_DISC = 0.214;     // of a ray through one scale length of a disc's gas and dust, growing as its length to the .75
const LIGHT_COST = 2;        // of a page's light, for each disc
const DUST = [15.8, 1.3];    // radius and half-height of what costs, in the disc's scale lengths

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
  /** Inside a galaxy: depth shells a page holds beyond `near`, how many of the nearest are stored at the march's own resolution (the rest at half), and a page's image scale: below 1 it is wider than the frame. */
  shells: number;
  /** The shells' edges lie in equal ratios from `near` to this (scene units); the last shell runs to infinity. */
  farthest: number;
  fullShells: number;
  /** How many of the farthest have two copies instead of three: one shown, one under way. With a fade they wait with the next until the last has faded out. */
  twoCopies: number;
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
  /** Fewest frames the nearest shell in use lasts, and the travel against its distance that may take in fast flight (maxTravel otherwise). */
  shellFrames: number;
  fastTravel: number;
  /** Dust and light close to the eye fade in behind the near plane instead of being cut by it. */
  openNear: boolean;
  /** Above `easeStep` (the eye's motion in a frame against `near`) fastTravel grows with the speed to this power, up to mostTravel. */
  easeStep: number; easePower: number; mostTravel: number;
  /** Copies are read through a cubic instead of between two texels. */
  cubic: boolean;
  /** Distances tried in a copy for a nebula that lies elsewhere than the dust before it; 0 draws all light at its dust. */
  lightDepths: number;
  /** Frames over which new copies take over from the old; 0 swaps them. A mix of two copies made in different places is softer than either. Needs three copies of a shell, or longer lives. */
  fade: number;
  /** Most frames a shell's copy is shown for. */
  shellLife: number;
}
export const CLOSURE_DEFAULTS: ClosureOptions = {
  on: true, inside: true, minFrames: 2, maxFrames: 64, share: 1 / 56, maxPoints: 16, maxTurnDeg: 8, maxZoom: 0.15, margin: 96, near: 0.0635, maxTravel: 0.07, meanDepth: false, slab: 0.08, smooth: 0.1,
  shells: 6, farthest: 6, fullShells: 6, twoCopies: 6, shellScale: 0.9, minScale: 0.6, nearStep: 0.5, shellSteps: [1], shellWork: 1, walkFill: [64, 0.012, 1, 1], walkNear: [], shellFrames: 4, fastTravel: 0.07, easeStep: 0.02, easePower: 0.5, mostTravel: 0.28, openNear: true, cubic: true, lightDepths: 5, fade: 0, shellLife: 1024,
};

/** Options from a query value: 0 or 1, or a JSON object of them. What is malformed, unknown or of another type is left at its default. */
export function closureOptions(q: string | null): Partial<ClosureOptions> {
  if (q === '0' || q === '1') return { on: q === '1' };
  if (!q) return {};
  let given: unknown;
  try { given = JSON.parse(q); } catch { return {}; }
  if (typeof given !== 'object' || given === null || Array.isArray(given)) return {};
  const known = Object.entries(given).filter(([k, x]) => Object.hasOwn(CLOSURE_DEFAULTS, k)
    && typeof x === typeof CLOSURE_DEFAULTS[k as keyof ClosureOptions] && (typeof x !== 'number' || (x >= 0 && Number.isFinite(x))));
  return Object.fromEntries(known);
}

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

/**
 * Frames to spread a page over: `want`, or fewer if the page shown, made for camera `shown`, is too old before that.
 * Its age falls until the motion passes its camera, then grows.
 */
export function buildFrames(want: number, shown: CameraState, ahead: (n: number) => CameraState, o: ClosureOptions, axes: readonly (readonly number[])[] = []): number {
  let n = Math.max(1, want);
  while (n > 1 && closureAge(shown, ahead(n), o, axes) > 1) n--;
  return n;
}

/** Where in a camera history the motion under way began: still frames before it would make it look slower than it is. */
export function moveStart(h: readonly CameraState[], o: ClosureOptions): number {
  let i = h.length - 1;
  while (i > 0 && closureAge(h[i - 1]!, h[i]!, o) > 0) i--;
  return i;
}

/** The camera's part of the observation uniform (view_projection.wgsl ObsUniform). */
export function writeObsCamera(f: Float32Array, camera: CameraState): void {
  const r = cameraRotationMatrix(camera), { origin, shift, eye } = cameraFrame(camera), focal = cameraFocalPx(camera);
  f.set([r[0]!, r[1]!, r[2]!, camera.width * 0.5, r[3]!, r[4]!, r[5]!, camera.height * 0.5, r[6]!, r[7]!, r[8]!, focal / Math.max(shift, 1e-6),
    r[0]!, r[3]!, r[6]!, origin[0], r[1]!, r[4]!, r[7]!, origin[1], r[2]!, r[5]!, r[8]!, origin[2], camera.width, camera.height, shift]);
  f[48] = Math.hypot(...eye); f[49] = focal;
}

export interface Disc { rotation: readonly number[]; scale: number; centre: readonly number[] }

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

/** Length of a ray inside a disc's dust, in the disc's units. */
export function chord(o: readonly number[], d: readonly number[], disc: Disc): number {
  const at = (v: readonly number[], c?: readonly number[]) => [0, 1, 2].map(i => [0, 1, 2].reduce((a, j) => a + disc.rotation[3 * i + j]! * (v[j]! - (c?.[j] ?? 0)), 0) / disc.scale / DUST[+(i === 2)]!);
  const p = at(o, disc.centre), q = at(d), dot = (a: number[], b: number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  const a = dot(q, q), b = dot(p, q), h = b * b - a * (dot(p, p) - 1);
  return h > 0 ? 2 * Math.sqrt(h) / a * Math.hypot(...d) / disc.scale : 0;
}
/** Stride through `n` row pairs that spreads any run of them over the page: n's golden section, coprime to it. */
export function pairStep(n: number): number {
  const gcd = (a: number, b: number): number => b ? gcd(b, a % b) : a;
  let s = Math.max(1, Math.round(n * 0.6180339887));
  while (gcd(s, n) !== 1) s++;
  return s;
}
/**
 * Spread a page's light and its row pairs, of these costs in marching order, evenly over `frames`: the part of the light
 * and the number of pairs done after each. The first `lead` frames march at most `cap` pairs.
 */
export function framePlan(costs: readonly number[], frames: number, light: number, lead = 0, cap = Infinity): { light: number[]; rows: number[] } {
  const all = costs.reduce((a, b) => a + b, light), out = { light: [] as number[], rows: [] as number[] };
  let q = 0, done = light;
  for (let i = 1; i <= frames; i++) {
    const goal = all * i / frames;
    while (q < costs.length && (i === frames || done + costs[q]! / 2 <= goal) && (i > lead || q < cap)) done += costs[q++]!;
    // Rows are marched only once the light is whole.
    out.light.push(q || i === frames ? 1 : Math.min(1, goal / light));
    out.rows.push(q);
  }
  return out;
}

/** Greatest distance along any view of light from the camera's origin. */
export function sceneReach(camera: CameraState, discs: readonly Disc[]): number {
  const o = cameraFrame(camera).origin;
  return Math.max(DEPTH, ...(discs.length ? discs : [{ scale: 1, centre: [0, 0, 0] }]).map(d => Math.hypot(...d.centre.map((x, i) => x - o[i]!)) + Math.sqrt(3) * BOX * d.scale));
}

interface Page {
  camera: CameraState | null;
  key: string;
  points: number; done: number;
  /** What each of its frames marches: the part of its light done after it, then its row pairs in marching order (pairRow). */
  light: number[]; rows: number[]; pairs: number;
  /** First frames, whose rows wait in the strip while the page before fades out of this one's texels. */
  lead: number;
  /** Read through a 3 x 3 tent: a short page's few points are grain. */
  tent: boolean;
  need: number[];
  /** Normal and offsets of the planes its segments join at, about its origin. */
  plane: number[]; cuts: number[];
  /** Image scale relative to its camera's: below 1 when its use needs more than the margin holds. */
  scale: number;
  obs: GPUBuffer; acc: GPUBuffer; u: GPUBuffer;
  froxel: GPUTexture; seg: GPUTexture; dist: GPUTexture;
  froxelBg: GPUBindGroup; buildBg: GPUBindGroup; buildU: GPUBindGroup; readBg: GPUBindGroup; fillU: GPUBindGroup;
  /** Draws this page into the scratch planes. */
  oldBg: GPUBindGroup;
  /** Marches into the strip. */
  stripBg: GPUBindGroup;
}
/** What the reader needs of a page. */
type Shown = Pick<Page, 'camera' | 'need' | 'scale' | 'points' | 'tent' | 'plane' | 'cuts'>;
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
    out(12, 'r32float'), out(30, 'rgba16float'), tex(20, '2d-array'), smp(21), buf(26, 'uniform'), buf(31, 'uniform'), tex(32, '3d')] });
  const uL = dev.createBindGroupLayout({ label: 'closure page', entries: [buf(2, 'uniform')] });
  const module = dev.createShaderModule({ code: host.code, label: 'closure march' });
  const constants = { DV_SEGMENTED: 1 };
  const layout = (g: GPUBindGroupLayout) => dev.createPipelineLayout({ bindGroupLayouts: [g, host.vtLayout, uL] });
  const buildPipe = dev.createComputePipeline({ layout: layout(buildL), compute: { module, entryPoint: 'cl_build', constants } });
  const fillPipe = dev.createComputePipeline({ layout: layout(host.marchLayout), compute: { module, entryPoint: 'cl_fill', constants } });
  const nearPipe = dev.createComputePipeline({ layout: layout(host.marchLayout), compute: { module, entryPoint: 'cl_near', constants } });
  const readPipe = dev.createComputePipeline({ layout: 'auto', compute: { module: dev.createShaderModule({ code: host.readCode, label: 'closure read' }), entryPoint: 'main' } });
  return { buildL, uL, buildPipe, fillPipe, nearPipe, readPipe };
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
    this.buildPipe = pipes.buildPipe; this.fillPipe = pipes.fillPipe; this.nearPipe = pipes.nearPipe; this.readPipe = pipes.readPipe;
    const linear = dev.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    const uniform = (size: number) => dev.createBuffer({ size, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const T = scene.froxelTile, arr = { dimension: '2d-array' as const };
    const strip = (label: string, format: GPUTextureFormat) => dev.createTexture({ label, size: [this.pw, 2 * Math.ceil(this.ph / 2 / STRIP), PLANES], format, usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC });
    this.strip = { seg: strip('closure light strip', 'rgba16float'), dist: strip('closure depth strip', 'r32float') };
    this.stripU = uniform(U_FLOATS * 4);
    this.stripGroup = dev.createBindGroup({ layout: uL, entries: [{ binding: 2, resource: { buffer: this.stripU } }] });
    const page = (): Page => {
      const obs = uniform(304), acc = uniform(80), u = uniform(U_FLOATS * 4);
      dev.queue.writeBuffer(acc, 0, Float32Array.of(0, 0, 0, 1, 0.12, 1, T, 0));
      const froxel = dev.createTexture({ label: 'page froxel', dimension: '3d', format: 'rgba16float', size: [Math.ceil(this.pw / T), Math.ceil(this.ph / T), scene.froxelSlices], usage });
      const seg = dev.createTexture({ label: 'closure light', size: [this.pw, this.ph, PLANES], format: 'rgba16float', usage: usage | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST });
      const dist = dev.createTexture({ label: 'closure depth', size: [this.pw, this.ph, PLANES], format: 'r32float', usage: usage | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST });
      const bg = (l: GPUBindGroupLayout, e: [number, GPUBindingResource][]) => dev.createBindGroup({ layout: l, entries: e.map(([binding, resource]) => ({ binding, resource })) });
      const read = (out: GPUTexture[], old: GPUTexture[]) => bg(this.readPipe.getBindGroupLayout(0), [[0, { buffer: u }], [1, seg.createView(arr)], [2, dist.createView(arr)], [3, linear],
        [7, scene.nearPlanes[0]!.createView()], [8, scene.nearPlanes[1]!.createView()],
        ...out.map((t, i): [number, GPUBindingResource] => [4 + i, t.createView()]), ...old.map((t, i): [number, GPUBindingResource] => [9 + i, t.createView()])]);
      const group2 = bg(uL, [[2, { buffer: u }]]);
      const build = (d: GPUTexture, s: GPUTexture) => bg(buildL, [[0, { buffer: obs }], [1, { buffer: scene.clip }], [6, { buffer: scene.emit }], [9, scene.sampler], [10, { buffer: scene.peak }],
        [12, d.createView(arr)], [30, s.createView(arr)], [20, scene.starMap.createView()], [21, scene.mapSampler], [26, { buffer: acc }], [31, { buffer: scene.blue }], [32, froxel.createView()]]);
      return {
        camera: null, key: '', points: 0, tent: false, light: [], rows: [], pairs: 1, done: 0, lead: 0, need: [0, 0, 0, 0], plane: [0, 0, 1], cuts: CUTS, scale: 1, obs, acc, u, froxel, seg, dist,
        froxelBg: bg(host.froxelLayout, [[0, { buffer: obs }], [26, { buffer: acc }], [33, froxel.createView()]]),
        buildBg: build(dist, seg), stripBg: build(this.strip.dist, this.strip.seg),
        buildU: group2, fillU: group2,
        readBg: read(this.shown, scene.oldPlanes), oldBg: read(scene.oldPlanes, this.shown),
      };
    };
    this.front = page(); this.back = page();
    this.froxelPipe = host.froxelPipe;
  }
  private readonly froxelPipe: GPUComputePipeline;
  private readonly strip: { seg: GPUTexture; dist: GPUTexture };
  private readonly stripU: GPUBuffer;
  private readonly stripGroup: GPUBindGroup;

  destroy(): void {
    for (const t of [...this.shown, this.strip.seg, this.strip.dist]) t.destroy();
    this.stripU.destroy();
    for (const p of [this.front, this.back]) { for (const t of [p.froxel, p.seg, p.dist]) t.destroy(); for (const b of [p.obs, p.acc, p.u]) b.destroy(); }
  }
  /** Bytes of the pages and planes. */
  get bytes(): number { return PLANES * this.pw * (2 * this.ph + this.strip.seg.height) * 12 + 32 * this.w * this.h; }

  /** The scene, bands or camera jumped: nothing held describes them. */
  reset(): void { this.front.camera = this.back.camera = null; this.old = null; this.history = []; this.moving = false; }

  private cameraRow(c: CameraState, origin: readonly number[], margin: number, scale = 1): number[] {
    const r = cameraRotationMatrix(c), f = cameraFrame(c);
    return [r[0]!, r[1]!, r[2]!, c.width / 2 + 2 * margin, r[3]!, r[4]!, r[5]!, c.height / 2 + 2 * margin, r[6]!, r[7]!, r[8]!, cameraFocalPx(c) * scale,
      ...f.origin.map((x, i) => x - origin[i]!), f.shift];
  }
  /** `build`: also march that page's rows of this frame. `old`: weight of the page shown before, or -1 to draw that page; `p` describes the texels of `to`. */
  private writePage(p: Shown, now: CameraState, obs: Float32Array, build?: Page, old = 0, to: { u: GPUBuffer } = p as Page): void {
    const f = new Float32Array(U_FLOATS), origin = cameraFrame(p.camera!).origin;
    f.set(this.cameraRow(now, origin, 0)); f.set(this.cameraRow(p.camera!, origin, this.options.margin, p.scale), 16);
    const R = distant(p.camera!) ? 0 : this.options.near;
    f.set(R ? [1, 2, 3].map(i => R * (RIM / R) ** (i / PLANES)) : p.cuts, 32); f[35] = R;
    const reach = R ? 0 : sceneReach(p.camera!, this.discs);
    f.set([R ? 1e-5 : -reach, R ? 40 : reach, +((R > 0 || p.tent) && p.points < 4), LIGHT, this.pw, this.ph, DEPTH, this.options.meanDepth ? 1 : 0, ...p.need, obs[36]!, obs[37]!, obs[38]!, obs[29]!], 36);
    new Uint32Array(f.buffer).set(build ? [build.rows[build.done - 1] ?? 0, build.pairs, pairStep(build.pairs), p.points] : [0, 1, 1, p.points], 52);
    f.set(p.plane, 56); f[59] = this.options.smooth; f.set(this.jitter, 60); f[63] = old; f[67] = +(to.u === this.stripU);
    this.dev.queue.writeBuffer(to.u, 0, f);
  }
  private start(p: Page, camera: CameraState, key: string, points: number, frames: number, obs: Float32Array, uses: CameraState[] = [], lead = 0, tent = false): void {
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
    const first = Math.floor(need[1]! / 2), pairs = Math.ceil(need[3]! / 2) - first, cost = this.rowCosts(camera, scale, first, pairs), step = pairStep(pairs);
    const plan = framePlan(Array.from({ length: pairs }, (_, i) => points * cost[i * step % pairs]!), frames, LIGHT_COST * Math.max(1, this.discs.length), lead, this.strip.seg.height / 2);
    Object.assign(p, { camera, key, points, tent, pairs, ...plan, done: 0, need, scale, lead, ...pageJoins(camera, this.discs, this.options.slab) });
  }
  /** Estimated work of a page's row pairs: what every ray costs, and its way through the discs. */
  private rowCosts(camera: CameraState, scale: number, first: number, pairs: number): number[] {
    const c = this.cameraRow(camera, cameraFrame(camera).origin, this.options.margin, scale), at = cameraFrame(camera).origin;
    return Array.from({ length: pairs }, (_, i) => {
      let sum = 0;
      for (let k = 0; k < COST_RAYS; k++) {
        const ax = ((2 * k + 1) * this.pw / COST_RAYS - c[3]!) / c[11]!, ay = (4 * (first + i) + 2 - c[7]!) / c[11]!;
        const side = [0, 1, 2].map(j => c[j]! * ax + c[4 + j]! * ay), d = side.map((x, j) => x - c[8 + j]!), o = side.map((x, j) => at[j]! + x * c[15]!);
        sum += COST_EMPTY;
        for (const g of this.discs) sum += COST_DISC * chord(o, d, g) ** 0.75;
      }
      return sum / COST_RAYS;
    });
  }
  private build(pass: GPUComputePassEncoder, p: Page, vt: GPUBindGroup): void {
    const i = p.done++, strip = i < p.lead, layer = (x: number) => Math.round(x * p.froxel.depthOrArrayLayers), l0 = layer(p.light[i - 1] ?? 0), l1 = layer(p.light[i]!);
    if (l1 > l0) {
      this.dev.queue.writeBuffer(p.acc, 28, Float32Array.of(l0));
      pass.setPipeline(this.froxelPipe);
      pass.setBindGroup(0, p.froxelBg); pass.setBindGroup(1, vt);
      pass.dispatchWorkgroups(Math.ceil(p.froxel.width / 8), Math.ceil(p.froxel.height / 8), l1 - l0);
    }
    const n = p.rows[i]! - (p.rows[i - 1] ?? 0);
    if (!n) return;
    pass.setBindGroup(0, strip ? p.stripBg : p.buildBg); pass.setBindGroup(1, vt); pass.setBindGroup(2, strip ? this.stripGroup : p.buildU);
    pass.setPipeline(this.buildPipe);
    pass.dispatchWorkgroups(Math.ceil(this.pw / 16), n);
  }
  /** The rows marched while the page before was still read move from the strip into the page. */
  private unstrip(enc: GPUCommandEncoder, p: Page): void {
    const first = Math.floor(p.need[1]! / 2), x = p.need[0]!, n = p.rows[p.lead - 1]!, step = pairStep(p.pairs);
    for (let q = 0; q < n; q++) {
      const y = 2 * (first + q * step % p.pairs), size = [p.need[2]! - x, Math.min(2, this.ph - y), PLANES];
      for (const [from, to] of [[this.strip.seg, p.seg], [this.strip.dist, p.dist]] as const) enc.copyTextureToTexture({ texture: from, origin: [x, 2 * q] }, { texture: to, origin: [x, y] }, size);
    }
  }

  /** A stopped camera: the page again, with this share of the still samples' mean so far (in the planes a page fades from). */
  settle(enc: GPUCommandEncoder, camera: CameraState, obs: Float32Array, share: number): void {
    const p = this.front;
    if (!p.camera || !distant(p.camera)) return;
    this.old = null;
    this.writePage(p, camera, obs, undefined, share);
    const pass = enc.beginComputePass({ label: 'closure settle' });
    pass.setPipeline(this.readPipe);
    pass.setBindGroup(0, p.readBg);
    pass.dispatchWorkgroups(Math.ceil(this.w / 8), Math.ceil(this.h / 8));
    pass.end();
  }

  /** March a started page now, a submit for each of its frames. */
  private marchWhole(enc: GPUCommandEncoder, p: Page, camera: CameraState, obs: Float32Array, vt: GPUBindGroup, cut?: () => void): void {
    while (p.done < p.rows.length) {
      this.writePage(p, camera, obs, p);
      const pass = enc.beginComputePass();
      this.build(pass, p, vt);
      pass.end();
      cut?.();
    }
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
    timestampWrites?: GPUComputePassTimestampWrites, cut?: () => void): boolean {
    const o = this.options, last = this.history.at(-1), begun = moveStart(this.history, this.options), first = this.history[begun];
    if (!last || !first || !usable(camera, o) || last.width !== camera.width || last.height !== camera.height) { this.reset(); this.note(camera); return false; }
    const jump = closureAge(last, camera, o, this.axes);
    const before = this.history.length - begun;
    this.note(camera);
    if (jump > 0.5) { this.reset(); this.note(camera); return false; }
    // Motion per frame, over the last few frames.
    const ahead = (n: number) => extrapolateCamera(first, camera, n / before);
    this.stats.frames++;
    if (this.front.key !== key) this.front.camera = null;
    if (this.back.key !== key) this.back.camera = null;
    const usablePage = !!this.front.camera && closureAge(this.front.camera, camera, o, this.axes) <= 1;
    if (!usablePage) {
      // Nothing usable: one whole page of one point, what a moving frame costs without pages.
      const p = this.front;
      this.start(p, structuredClone(camera), key, 1, cut ? WHOLE : 1, obs, [camera, ahead(o.maxFrames)]);
      this.marchWhole(enc, p, camera, obs, vt, cut);
      this.stats.whole++;
      this.moving = false;
      this.back.camera = null; this.old = null;
    }
    if (usablePage && this.back.camera && this.back.lead && this.back.done === this.back.lead) this.unstrip(enc, this.back);
    const pass = enc.beginComputePass({ timestampWrites });
    if (usablePage) {
      const speed = closureAge(ahead(1), camera, o, this.axes);
      const b = this.back;
      // Abandon a page whose camera the motion no longer passes.
      if (b.camera && closureAge(b.camera, ahead(b.rows.length - b.done), o, this.axes) > 1) b.camera = null;
      if (!b.camera) {
        // A page is shown while the next is marched, `span` frames: its camera is the one in the middle of them.
        const span = Math.round(Math.min(o.maxFrames, Math.max(o.minFrames, 1 / Math.max(speed, 1e-9))));
        // The first page of a move takes less long: the one shown meanwhile was not made for it.
        // And no longer than the one shown will last: past that a whole page is marched at once.
        const total = buildFrames(this.moving ? span : Math.round(FIRST * span), this.front.camera!, ahead, o, this.axes);
        // Its first frames leave the page before it readable to fade from.
        const lead = distant(camera) && total >= 8 ? Math.min(MAX_LEAD, Math.round(total / 8)) : 0;
        const points = Math.min(o.maxPoints, Math.max(1, Math.round((total - lead) * o.share)));
        // Shown from its last frame.
        this.start(b, ahead(total - 1 + span / 2), key, points, total, obs, [ahead(total - 1), ahead(total - 1 + span / 2), ahead(total + span)], lead, total > 1 && total - lead < SHORT);
        this.stats.points = points; this.stats.slices = total;
      }
      const swap = b.done + 1 === b.rows.length;
      if (swap) {
        const { camera: c, need, scale, points, tent, plane, cuts } = this.front;
        this.old = distant(camera) && b.lead ? { camera: c, need, scale, points, tent, plane, cuts } : null;
        this.fade = 0; this.fades = b.lead + 1;
      }
      // The page before stays readable until the next one writes its first texel.
      const fading = this.old && this.fade < this.fades && (swap || b.done < b.lead);
      const weight = fading ? 1 - ++this.fade / (this.fades + 1) : 0;
      this.writePage(b, camera, obs, b, swap ? weight : 0, b.done < b.lead ? { u: this.stripU } : b);
      if (b.done >= b.lead && !swap) this.old = null;
      this.build(pass, b, vt);
      if (swap) {
        this.back = this.front; this.front = b; this.back.camera = null;
        this.stats.pages++;
        this.moving = true;
      } else this.writePage(this.front, camera, obs, undefined, weight);
      if (fading) {
        this.writePage(this.old!, camera, obs, undefined, -1, this.back);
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
    if (!b.camera || b.key !== key || b.rows.length !== STILL || closureAge(b.camera, camera, o, this.axes) > 0.01) this.start(b, structuredClone(camera), key, Math.min(o.maxPoints, Math.max(1, Math.round(o.maxFrames * o.share))), STILL, obs);
    this.old = null;
    this.writePage(b, camera, obs, b);
    const pass = enc.beginComputePass();
    this.build(pass, b, vt);
    pass.end();
    if (b.done === b.rows.length) { this.back = this.front; this.front = b; this.back.camera = null; this.moving = false; }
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
// now, page, cuts, lim, size, need, k_ext, grid, plane, jitter
const U_FLOATS = 60 + 4 * POINTS;
