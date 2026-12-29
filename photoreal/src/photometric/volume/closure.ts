/**
 * Galaxy pages (FRAME-ARCH: reuse along the ray). From outside, every galaxy
 * is drawn from a page of its own, sized by its size on screen: the light and
 * optical depth of a few depth segments along each half-resolution ray that
 * meets it, marched for one nearby camera and averaged over a few points. The
 * next page is marched a slice a frame, for the camera predicted at the middle
 * of its use, so a frame pays a small fixed part of a march. A galaxy's pages
 * are planned in its own frame, whatever else is in view. All pages lie in one
 * atlas, and one pass composes them front to back. Galaxies that touch share a
 * page: nothing can sort them. Shaders: dust-closure*.wgsl.
 *
 * Storing light and opacity per depth segment of each ray for reuse from new
 * views follows volumetric depth images (Frey, Sadlo and Ertl 2013).
 */
import { RAMP_LEVELS, toleranceRatio, type LightTolerance } from '../gpu/display-ramp';
import { cameraFocalPx, cameraFrame, cameraRotationMatrix, type CameraState } from '../../rosse-core/camera';

const PLANES = 4;            // depth segments (dust-closure.wgsl CL_K)
const POINTS = 32;           // jitter points in the uniform
const BLOCK = 8;             // texels a side of the block one probe ray stands for (dust-closure-march.wgsl CL_BLOCK)
const STALE = 0.5;           // a page is made again when the display shows errors this share of what it was made for
const CUTS = [1.4, 0, -1.4]; // planes facing the page's camera, scene units about its origin, front first: for a disc seen edge-on
const DEPTH = 4;             // half-depth of the content in a galaxy's own units, for what the page covers
const BODY = 1.5;            // radius of a galaxy's bright part in its own units, for how fast it turns past a near eye
const BOX = 8;               // half-width of a galaxy's box in its own units (dust-volume.ts): light lies no deeper
const LIGHT = 1e-3;          // store scale of the light (rgba16float)
const DOLLY = 2;             // how much further than `maxZoom` a change of distance may go face on and far off, where depths hardly shift
const HAND = [1.15, 0.92, 2, 1.6]; // degrees of travel a page lasts where the inside shells begin to take over, and where they have; the same in a galaxy's units from its middle, whatever the view
const HISTORY = 8;
const MAX_LEAD = 6;          // most frames the fade from the page before takes
// Pages of fewer slices are shown so briefly that the grain of one point flickers: they are read through the 3 x 3
// tent a moving frame without pages is drawn through.
const SHORT = 16;
const WHOLE = 16;            // submits a page marched at once is spread over: one long submit can cost the device
const STILL = 16;            // frames a held camera takes to prepare its page
const FIRST = 0.75;          // of a page's life, for which the first page of a move is marched
const SPARE = 8;             // texels a page holds past where the motion is predicted to need it: a zoom drifts from its prediction by some of these
const GUARD = [4, 6];        // texels before and behind those read, for the reader's filter: past a galaxy's box they are empty, and stand for all beyond (dust-closure.wgsl cl_inside)
const CELL = 32;             // the atlas is given out in squares of this many texels
const ROOM = [96, 128];      // texels the atlas has beside and below two pages that fill the frame, the one shown and the one being marched: for the strips of rays that enter
const SMALL = 0.98;          // of the image's scale: a page below it is softer than asked for, and counted
const SIZES = [64, 256];     // a galaxy whose bright part is under so many screen pixels across keeps 1 segment, 2, or else 4
const PATCH = 4;             // frames of entering rays a patch holds
const PATCHES = 8;           // most patches a galaxy has at once
const COMING = 32;           // frames ahead a galaxy about to enter the frame gets its page
const MOST = 256;            // pages the composer's buffer holds
// Estimated work of a row pair, in ms on an M3 Pro (only the ratios count): fitted to 40 bands of rows each of four views
// timed by GPU stamps (tools/closure-cache/rows.js; correlation .97 edge on, .85 triple, .62 close, .35 face on, where rows differ little).
const COST_RAYS = 24;
const COST_EMPTY = 0.02;
const COST_DISC = 0.214;     // of a ray through one scale length of a disc's gas and dust, growing as its length to the .75
const COST_FULL = 250;       // of a galaxy that fills the frame, face on: what a whole march is taken for in ClosureOptions.share
const DUST = [15.8, 1.3];    // radius and half-height of what costs, in the disc's scale lengths

export interface ClosureOptions {
  on: boolean;
  /** Frames a page takes to march, and is then shown for. */
  minFrames: number;
  maxFrames: number;
  /** Whole-march equivalents a frame may spend on the next page. */
  share: number;
  maxPoints: number;
  /** Least distance of an eye from the middle of a galaxy, in its own units, for pages. */
  approach: number;
  /** View-axis turn in degrees, and log change of image scale, at which a page is no longer read. */
  maxTurnDeg: number;
  maxZoom: number;
  /** Half-thickness of a disc's dust layer, for the planes a page's segments join at (0: planes facing the camera). */
  slab: number;
  /** Weight of smooth starlight in a segment's depth, against 1 for dust, clusters and nebulae. */
  smooth: number;
  /** Most texels a page may extend past each edge of the frame; it marches only those its use needs. */
  margin: number;
}
export const CLOSURE_DEFAULTS: ClosureOptions = {
  on: true, minFrames: 2, maxFrames: 64, share: 1 / 56, maxPoints: 16, maxTurnDeg: 8, maxZoom: 0.15, margin: 96, approach: 2, slab: 0.08, smooth: 0.1,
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

/** A camera in the frame of space whose origin is `centre`. */
export const about = (c: CameraState, centre: readonly number[]): CameraState => {
  if (centre.every(x => x === 0)) return c;
  const less = (v: readonly number[]) => v.map((x, i) => x - centre[i]!) as [number, number, number];
  return { ...c, panGal: less(c.panGal), ...(c.flyPos && { flyPos: less(c.flyPos) }) };
};
/** The eye looks the way of a galaxy at the origin, from at least `approach` of its units (`unit`: its scale): the page is cut by planes. */
export const usable = (c: CameraState, o: ClosureOptions, unit = 1) => { const f = cameraFrame(c); return f.axial >= o.approach * unit && f.axial >= 0.7 * Math.hypot(...f.eye); };
/** Along a camera's rays from their origin: the middle of the content, and how far before and behind it the page must cover. */
const span = (c: CameraState, unit: number): [number, number] => { const f = cameraFrame(c); return [f.axial - f.shift, Math.min(DEPTH * unit, 0.7 * f.axial)]; };

/**
 * How much more a page's content shifts than that of a disc seen face on from afar, for the same travel of the eye about it.
 * A ray's content spreads along it as 1 / cos of a disc's inclination, and so does the parallax inside a segment; a quarter
 * is left edge-on, where the segments bound the spread. A galaxy's near side shifts more than its middle.
 */
const shift = (far: number, axis: ArrayLike<number>, axes: readonly (readonly number[])[], unit: number) =>
  far / Math.max(far - BODY * unit, 0.2 * far) / Math.max(0.25, Math.min(1, ...axes.map(n => Math.abs(n[0]! * axis[0]! + n[1]! * axis[1]! + n[2]! * axis[2]!))));
/**
 * Share of a galaxy at the origin that the shells about an eye inside it draw, the rest being its page's: by the angle the
 * eye can travel about it before a page is stale. From 2 to 1.6 units at the latest, where four planes no longer hold a galaxy's middle, and farther out for a low view.
 */
export function handOver(c: CameraState, o: ClosureOptions, axes: readonly (readonly number[])[] = [], unit = 1): number {
  const eye = cameraFrame(c).eye, far = Math.max(Math.hypot(...eye), 1e-9);
  // By the way to its middle, not the way the head is turned.
  const life = o.maxTurnDeg / shift(far, eye.map(x => x / far), axes, unit), t = Math.min(1, Math.max(0, (HAND[0]! - life) / (HAND[0]! - HAND[1]!), (HAND[2]! - far / unit) / (HAND[2]! - HAND[3]!)));
  return t * t * (3 - 2 * t);
}

/** Turn of the view and change of image scale between two cameras about a galaxy at the origin, as a fraction of what a page allows. */
export function closureAge(a: CameraState, b: CameraState, o: ClosureOptions, axes: readonly (readonly number[])[] = [], unit = 1): number {
  if (!usable(a, o, unit) || !usable(b, o, unit)) return Infinity;
  const p = cameraRotationMatrix(a), q = cameraRotationMatrix(b), x = cameraFrame(a).eye, y = cameraFrame(b).eye;
  const between = (u: readonly number[], v: readonly number[], m = Math.hypot(...u), n = Math.hypot(...v)) => Math.hypot(...u.map((t, i) => t / m - v[i]! / n)) * 180 / Math.PI;
  const turn = between([p[6]!, p[7]!, p[8]!], [q[6]!, q[7]!, q[8]!]);
  const far = Math.min(Math.hypot(...x), Math.hypot(...y)), wear = shift(far, p.slice(6, 9), axes, unit), change = (u: number, v: number) => Math.abs(Math.log(u / v)) / o.maxZoom;
  // Coming nearer shifts them too, unlike a longer lens.
  const nearer = change(Math.hypot(...x), Math.hypot(...y)) * wear / DOLLY;
  const scale = (c: CameraState) => cameraFocalPx(c) / Math.hypot(...cameraFrame(c).eye);
  return Math.max(between(x, y) * wear / o.maxTurnDeg, turn / 30, nearer, change(scale(a), scale(b)));
}

/**
 * Frames to spread a page over: `want`, or fewer if the page shown, made for camera `shown`, is too old before that.
 * Its age falls until the motion passes its camera, then grows.
 */
export function buildFrames(want: number, shown: CameraState, ahead: (n: number) => CameraState, o: ClosureOptions, axes: readonly (readonly number[])[] = [], unit = 1): number {
  let n = Math.max(1, want);
  while (n > 1 && closureAge(shown, ahead(n), o, axes, unit) > 1) n--;
  return n;
}

const moved = (a: CameraState, b: CameraState) => {
  const p = cameraRotationMatrix(a), q = cameraRotationMatrix(b), x = cameraFrame(a), y = cameraFrame(b);
  return cameraFocalPx(a) !== cameraFocalPx(b) || p.some((v, i) => v !== q[i]) || x.eye.some((v, i) => v !== y.eye[i]);
};
/** Where in a camera history the motion under way began: still frames before it would make it look slower than it is. */
export function moveStart(h: readonly CameraState[]): number {
  let i = h.length - 1;
  while (i > 0 && moved(h[i - 1]!, h[i]!)) i--;
  return i;
}

/** The camera's part of the observation uniform (view_projection.wgsl ObsUniform). */
export function writeObsCamera(f: Float32Array, camera: CameraState): void {
  const r = cameraRotationMatrix(camera), { origin, shift, eye } = cameraFrame(camera), focal = cameraFocalPx(camera);
  f.set([r[0]!, r[1]!, r[2]!, camera.width * 0.5, r[3]!, r[4]!, r[5]!, camera.height * 0.5, r[6]!, r[7]!, r[8]!, focal / Math.max(shift, 1e-6),
    r[0]!, r[3]!, r[6]!, origin[0], r[1]!, r[4]!, r[7]!, origin[1], r[2]!, r[5]!, r[8]!, origin[2], camera.width, camera.height, shift]);
  f[48] = Math.hypot(...eye); f[49] = focal;
}

/** `half`: radius and half-height of the box that holds all its light and dust, in its own units. */
export interface Disc { rotation: readonly number[]; scale: number; centre: readonly number[]; half?: readonly [number, number] }
type Rect = [number, number, number, number];

/**
 * Where a page's segments join. Dust lies in a thin layer and starlight in a thick one, and they shift differently
 * as the view turns: planes along the disc give the layer's two halves, and the light either side, their own depths.
 */
export function pageJoins(camera: CameraState, discs: readonly Disc[], { slab }: ClosureOptions, unit = 1): { plane: number[]; cuts: number[] } {
  const r = cameraRotationMatrix(camera), axis = [r[6]!, r[7]!, r[8]!], d = discs[0], o = cameraFrame(camera).origin;
  const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  if (d && slab > 0) {
    const m = d.rotation.slice(6, 9), k = Math.sign(dot(m, axis)) / Math.hypot(m[0]!, m[1]!, m[2]!), n = m.map(x => x * k), at = dot(n, d.centre) - dot(n, o);
    const flat = discs.every(e => Math.abs(dot(n, e.rotation.slice(6, 9))) > 0.999 && Math.abs(dot(n, e.centre) - dot(n, o) - at) < 0.02);
    // Every ray of the frame must cross them from the same side.
    if (flat && dot(n, axis) > 0.15 + Math.hypot(camera.width, camera.height) / (2 * cameraFocalPx(camera))) return { plane: n, cuts: [1, 0, -1].map(j => at + j * slab * d.scale) };
  }
  // Planes across the view, about the middle of the content.
  return { plane: axis, cuts: CUTS.map(c => c * unit - span(camera, unit)[0]) };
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
 * Spread a page's row pairs, of these costs in marching order, evenly over `frames`: the number done after each. The first
 * `lead` frames march at most `cap` pairs.
 */
export function framePlan(costs: readonly number[], frames: number, lead = 0, cap = Infinity): number[] {
  const all = costs.reduce((a, b) => a + b, 0), out: number[] = [];
  let q = 0, done = 0;
  for (let i = 1; i <= frames; i++) {
    const goal = all * i / frames;
    while (q < costs.length && (i === frames || done + costs[q]! / 2 <= goal) && (i > lead || q < cap)) done += costs[q++]!;
    out.push(q);
  }
  return out;
}

/** Rectangle of the image, half-resolution texels, that the boxes of `discs` (`half`: radius and half-height) project into; null when one reaches beside or behind the eye. */
export function boxRect(row: readonly number[], discs: readonly Required<Disc>[]): Rect | null {
  const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
  for (const { rotation: m, scale, centre, half } of discs) for (let c = 0; c < 8; c++) {
    const l = [half[0], half[0], half[1]].map((s, i) => (c >> i & 1 ? s : -s) * scale);
    const p = [0, 1, 2].map(j => centre[j]! + l[0]! * m[j]! + l[1]! * m[3 + j]! + l[2]! * m[6 + j]! - row[12 + j]!);
    const dot = (r: number) => p[0]! * row[r]! + p[1]! * row[r + 1]! + p[2]! * row[r + 2]!, z = row[15]! - dot(8);
    if (z <= 1e-3 * Math.hypot(...p)) return null;
    for (const i of [0, 1]) { const a = (row[3 + 4 * i]! + row[11]! * dot(4 * i) / z) / 2; lo[i] = Math.min(lo[i]!, a); hi[i] = Math.max(hi[i]!, a); }
  }
  return discs.length ? [lo[0]!, lo[1]!, hi[0]!, hi[1]!] : null;
}

/** Greatest distance along any view of light from the camera's origin. */
export function sceneReach(camera: CameraState, discs: readonly Disc[]): number {
  const o = cameraFrame(camera).origin;
  return Math.max(DEPTH, ...(discs.length ? discs : [{ scale: 1, centre: [0, 0, 0] }]).map(d => Math.hypot(...d.centre.map((x, i) => x - o[i]!)) + Math.sqrt(3) * BOX * d.scale));
}

/** A camera as the reader's uniform holds it: rotation rows with cx, cy and the focal length, ray origin relative to `origin`, axial shift. `at`: the half-resolution texel of its image where the page begins. */
export function cameraRow(c: CameraState, origin: readonly number[], at: readonly [number, number], scale = 1): number[] {
  const r = cameraRotationMatrix(c), f = cameraFrame(c);
  return [r[0]!, r[1]!, r[2]!, c.width / 2 - 2 * at[0], r[3]!, r[4]!, r[5]!, c.height / 2 - 2 * at[1], r[6]!, r[7]!, r[8]!, cameraFocalPx(c) * scale,
    ...f.origin.map((x, i) => x - origin[i]!), f.shift];
}

/** Which discs share a page: those whose boxes' spheres meet, one through another. */
export function touching(discs: readonly Disc[]): number[][] {
  const reach = (d: Disc) => d.scale * Math.max(BODY, d.half?.[0] ?? BOX), left = new Set(discs.keys()), out: number[][] = [];
  while (left.size) {
    const group = [left.values().next().value!]; left.delete(group[0]!);
    for (const i of group) for (const j of left) if (Math.hypot(...discs[i]!.centre.map((x, k) => x - discs[j]!.centre[k]!)) < reach(discs[i]!) + reach(discs[j]!)) { group.push(j); left.delete(j); }
    out.push(group.sort((a, b) => a - b));
  }
  return out;
}

interface Block { x: number; y: number; z: number; w: number; h: number; mask: number }
/**
 * Gives out rectangles of an atlas of `PLANES` layers, on 1, 2 or 4 of them, in squares of CELL texels. Pages come and go
 * at different heights, so one is put at whichever corner leaves the tallest free part, `most` texels wide: from opposite
 * ends, two pages of any height up to the greatest always fit, and a third finds the space of the one that went.
 */
export class Atlas {
  private readonly used: Uint8Array;
  private readonly nx: number;
  private readonly ny: number;
  private readonly most: number;
  constructor(readonly width: number, readonly height: number, most = width) {
    this.nx = Math.floor(width / CELL); this.ny = Math.floor(height / CELL); this.most = Math.min(this.nx, Math.ceil(most / CELL));
    this.used = new Uint8Array(this.nx * this.ny);
  }
  take(w: number, h: number, planes: number): Block | null {
    const cw = Math.ceil(w / CELL), ch = Math.ceil(h / CELL);
    for (let z = 0; z < PLANES; z += planes) {
      const mask = (1 << planes) - 1 << z, spots = new Set([0, 1, 2, 3].map(c => this.corner(cw, ch, mask, (c & 1) > 0, c > 1)).filter(i => i >= 0));
      let best: Block | null = null, room = -1;
      for (const i of spots) {
        const b = { x: i % this.nx * CELL, y: Math.floor(i / this.nx) * CELL, z, w: cw, h: ch, mask };
        // Of equal places, a tall page takes an end of the atlas and a small one stays off it.
        const atEnd = b.y === 0 || b.y / CELL + ch === this.ny, left = 2 * this.tallest(b) + +(atEnd === 4 * ch > this.ny);
        if (left > room) { room = left; best = b; }
      }
      if (best) { this.mark(best, true); return best; }
    }
    return null;
  }
  /** First free place for a block, going from the left or right, top or bottom; -1 without one. */
  private corner(cw: number, ch: number, mask: number, right: boolean, bottom: boolean): number {
    for (let j = 0; j + ch <= this.ny; j++) for (let i = 0; i + cw <= this.nx; i++) {
      const x = right ? this.nx - cw - i : i, y = bottom ? this.ny - ch - j : j;
      if (this.empty(x, y, cw, ch, mask)) return y * this.nx + x;
    }
    return -1;
  }
  private empty(x: number, y: number, cw: number, ch: number, mask: number): boolean {
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) if (this.used[(y + j) * this.nx + x + i]! & mask) return false;
    return true;
  }
  /** Rows of the tallest part, over the greatest page's width, that is free on every layer once `b` is there. */
  private tallest(b: Block): number {
    let run = 0, out = 0;
    for (let y = 0; y < this.ny; y++) {
      const hit = b.x < this.most * CELL && y >= b.y / CELL && y < b.y / CELL + b.h;
      out = Math.max(out, run = !hit && this.empty(0, y, this.most, 1, 15) ? run + 1 : 0);
    }
    return out;
  }
  free(b: Block): void { this.mark(b, false); }
  private mark(b: Block, on: boolean): void {
    for (let j = 0; j < b.h; j++) for (let i = 0; i < b.w; i++) { const k = (b.y / CELL + j) * this.nx + b.x / CELL + i; this.used[k] = on ? this.used[k]! | b.mask : this.used[k]! & ~b.mask; }
  }
}

/** Where a page lies on its camera's half-resolution image, and what of it can be read. */
interface Window {
  at: [number, number]; size: [number, number];
  /** The texels it may be read at: no end on a side where the galaxies end first. */
  need: Rect;
  /** Image scale relative to its camera's: below 1 when its use needs more than a page or the atlas holds. */
  scale: number;
}
interface Page extends Window {
  camera: CameraState;
  points: number; planes: number; done: number;
  /** Estimated work of marching it once, as COST_FULL. */
  cost: number;
  /** What each of its frames marches: its row pairs done after it, in marching order. */
  rows: number[]; pairs: number;
  /** Read through a 3 x 3 tent, as a moving frame without pages is: the grain of one point, or of a short page's few. */
  tent: boolean;
  /** Holds all that a held camera sees, and the margin about it. */
  whole: boolean;
  /** Normal and offsets of the planes its segments join at, about its origin. */
  plane: number[]; cuts: number[];
  block: Block | null; kit: Kit;
  /** How much light its rays may be off by; null: every ray marched in full. */
  tolerance: LightTolerance | null;
}
/** What one page is marched with; kept until the page goes, and used again. */
interface Kit { obs: GPUBuffer; acc: GPUBuffer; u: GPUBuffer; table: GPUTexture | null; march: GPUBindGroup | null;
  /** The rows of each stripe of a slice, for the tile queues in `work`. */
  stripes: { band: GPUBuffer; group: GPUBindGroup }[]; work: GPUBuffer | null;
  probe: GPUTexture; probed: GPUBindGroup; probing: GPUBindGroup }

/** A galaxy, or galaxies that touch, with its pages. All cameras here are about its centre. */
interface Subject {
  id: string; discs: Disc[]; centre: readonly number[]; unit: number; axes: number[][];
  front: Page | null; back: Page | null; old: Page | null; patches: Page[];
  /** How far the front page has faded in. */
  fade: number; fades: number;
  /** The front page was predicted from the motion under way. */
  moving: boolean;
  /** Share of the full image scale it gets while the atlas is short of room. */
  coarse: number;
}

/** What the march host lends: its scene bindings and pipelines. */
export interface ClosureHost {
  code: string;
  readCode: string;
  vtLayout: GPUBindGroupLayout;
  /** Makes the table of the dust's own light (starlight-view.wgsl) for this eye, in the scene's frame, unless it holds it. */
  light: (pass: GPUComputePassEncoder, eye: readonly number[]) => void;
  halton: (i: number, b: number) => number;
  /** The live kernels' tile queues, lent to a page's slices: `most` tiles at a time, sorted by `prep`. */
  tiles: () => { work: GPUBuffer; indirect: GPUBuffer; most: number; prep: GPUComputePipeline; prepared: GPUBindGroup };
}
export interface ClosureScene {
  clip: GPUBuffer; emit: GPUBuffer; sampler: GPUSampler; peak: GPUBuffer; starMap: GPUTexture; starLayers: GPUTexture; mapSampler: GPUSampler; blue: GPUBuffer;
  /** The mean of a held camera's own samples. */
  still: GPUTexture[];
}

export type ClosurePipes = ReturnType<typeof closurePipes>;
export function closurePipes(dev: GPUDevice, host: ClosureHost) {
  const V = GPUShaderStage.COMPUTE;
  const buf = (binding: number, type: GPUBufferBindingType): GPUBindGroupLayoutEntry => ({ binding, visibility: V, buffer: { type } });
  const tex = (binding: number, viewDimension: GPUTextureViewDimension): GPUBindGroupLayoutEntry => ({ binding, visibility: V, texture: { sampleType: 'float', viewDimension } });
  const smp = (binding: number): GPUBindGroupLayoutEntry => ({ binding, visibility: V, sampler: { type: 'filtering' } });
  const out = (binding: number, format: GPUTextureFormat): GPUBindGroupLayoutEntry => ({ binding, visibility: V, storageTexture: { access: 'write-only', format, viewDimension: '2d-array' } });
  const buildL = dev.createBindGroupLayout({ label: 'page march', entries: [buf(0, 'uniform'), buf(1, 'uniform'), buf(6, 'read-only-storage'), smp(9), buf(10, 'read-only-storage'),
    out(12, 'r32uint'), out(30, 'rgba16float'), tex(20, '2d-array'), tex(33, '2d-array'), smp(21), buf(26, 'uniform'), buf(31, 'uniform'), tex(32, '3d')] });
  const uL = dev.createBindGroupLayout({ label: 'page', entries: [buf(0, 'uniform'), buf(1, 'storage'), buf(2, 'uniform')] });
  const probedL = dev.createBindGroupLayout({ label: 'page probe read', entries: [tex(0, '2d')] });
  const probingL = dev.createBindGroupLayout({ label: 'page probe', entries: [{ binding: 1, visibility: V, storageTexture: { access: 'write-only', format: 'rgba16float' } }] });
  const module = dev.createShaderModule({ code: host.code, label: 'closure march' });
  const pipe = (entryPoint: string, last: GPUBindGroupLayout, more: Record<string, number> = {}) => dev.createComputePipeline({ layout: dev.createPipelineLayout({ bindGroupLayouts: [buildL, host.vtLayout, uL, last] }),
    compute: { module, entryPoint, constants: { DV_SEGMENTED: 1, ...more } } });
  const sortPipe = pipe('cl_classify', probedL), buildPipes = [0, 1, 2, 3].map(q => pipe('cl_build', probedL, { CL_WALK: q })), probePipe = pipe('cl_probe', probingL);
  const readPipe = dev.createComputePipeline({ layout: 'auto', compute: { module: dev.createShaderModule({ code: host.readCode, label: 'closure read' }), entryPoint: 'main' } });
  return { buildL, uL, probedL, probingL, sortPipe, buildPipes, probePipe, readPipe };
}

export class ClosurePages {
  /** The planes the raster reads while pages are on. */
  readonly shown: GPUTexture[];
  private readonly pw: number;
  private readonly ph: number;
  private readonly atlas: Atlas;
  private readonly seg: GPUTexture;
  private readonly dist: GPUTexture;
  private readonly frameU: GPUBuffer;
  private readonly recs: GPUBuffer;
  private readonly readBg: GPUBindGroup;
  private kits: Kit[] = [];
  private history: CameraState[] = [];
  private subjects: Subject[] = [];
  private key = '';
  private readonly jitter = new Float32Array(4 * POINTS);
  /** Counters for tests and timing: whole pages marched at once, pages swapped in, patches for entering rays, texels of the last page; pages and strips the atlas had no room for, and pages shown below the image's own scale. */
  readonly stats = { frames: 0, whole: 0, pages: 0, fills: 0, points: 0, slices: 0, texels: 0, drawn: 0, refused: 0, small: 0 };

  constructor(private readonly dev: GPUDevice, private readonly w: number, private readonly h: number, private readonly host: ClosureHost, private readonly scene: ClosureScene,
    private readonly pipes: ClosurePipes, readonly options: ClosureOptions) {
    this.pw = w + 2 * options.margin; this.ph = h + 2 * options.margin;
    for (let i = 0; i < POINTS; i++) this.jitter.set([host.halton(i + 1, 5), host.halton(i + 1, 2), host.halton(i + 1, 3)], 4 * i);
    const usage = GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING, up = (x: number) => Math.ceil(x / CELL) * CELL;
    this.shown = [0, 1, 2].map(i => dev.createTexture({ label: `dust planes ${i}`, size: [w, h], format: 'rgba32float', usage: usage | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC }));
    this.atlas = new Atlas(up(this.pw) + ROOM[0]!, 2 * up(this.ph) + ROOM[1]!, this.pw);
    const plane = (label: string, format: GPUTextureFormat) => dev.createTexture({ label, size: [this.atlas.width, this.atlas.height, PLANES], format, usage });
    this.seg = plane('closure light', 'rgba16float'); this.dist = plane('closure depth', 'r32uint');
    this.frameU = dev.createBuffer({ size: 96, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.recs = dev.createBuffer({ size: MOST * PAGE_FLOATS * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.readBg = this.bind(pipes.readPipe.getBindGroupLayout(0), [[0, { buffer: this.frameU }], [7, { buffer: this.recs }], [1, this.layers(this.seg)], [2, this.layers(this.dist)],
      [3, dev.createSampler({ magFilter: 'linear', minFilter: 'linear' })], ...this.shown.map((t, i): [number, GPUBindingResource] => [4 + i, t.createView()]), ...scene.still.map((t, i): [number, GPUBindingResource] => [9 + i, t.createView()])]);
  }
  private bind(layout: GPUBindGroupLayout, e: [number, GPUBindingResource][]): GPUBindGroup { return this.dev.createBindGroup({ layout, entries: e.map(([binding, resource]) => ({ binding, resource })) }); }
  private layers(t: GPUTexture): GPUTextureView { return t.createView({ dimension: '2d-array' }); }

  destroy(): void {
    this.reset();
    for (const t of [...this.shown, this.seg, this.dist]) t.destroy();
    for (const b of [this.frameU, this.recs]) b.destroy();
    for (const k of this.kits) this.scrap(k);
    this.kits = [];
  }
  private scrap(k: Kit): void { k.probe.destroy(); for (const b of [k.obs, k.acc, k.u, ...k.stripes.map(s => s.band)]) b.destroy(); }
  /** Bytes of the pages and planes. */
  get bytes(): number { return PLANES * this.atlas.width * this.atlas.height * 12 + 3 * this.w * this.h * 16; }

  /** The scene, bands or camera jumped: nothing held describes them. */
  reset(): void { for (const s of this.subjects) this.clear(s); this.history = []; }
  private clear(s: Subject): void {
    for (const p of [s.front, s.back, s.old, ...s.patches]) this.drop(p);
    s.front = s.back = s.old = null; s.patches = []; s.moving = false;
  }
  private drop(p: Page | null): null {
    if (!p) return null;
    if (p.block) this.atlas.free(p.block);
    p.block = null;
    if (this.kits.push(p.kit) > SPARE) this.scrap(this.kits.shift()!);
    return null;
  }

  /** Each galaxy has pages of its own. Until the march takes a list of galaxies, every page marches all of them. */
  apart = false;
  /** The galaxies to draw. Pages of one that is still there, and unchanged, stay. */
  set discs(discs: readonly Disc[]) {
    const groups = this.apart ? touching(discs) : discs.length ? [[...discs.keys()]] : [];
    const next = groups.map(g => {
      const own = g.map(i => discs[i]!), id = JSON.stringify(own), at = this.subjects.find(s => s.id === id);
      if (at) return at;
      const centre = own.length > 1 ? [0, 0, 0] : own[0]!.centre;
      const about0 = own.map(d => ({ ...d, centre: d.centre.map((x, k) => x - centre[k]!) }));
      return { id, discs: about0, centre, unit: Math.max(...own.map(d => d.scale)), axes: own.map(d => d.rotation.slice(6, 9)), front: null, back: null, old: null, patches: [], fade: 0, fades: 0, moving: false, coarse: 1 };
    });
    for (const s of this.subjects) if (!next.includes(s)) this.clear(s);
    this.subjects = next;
  }

  private kit(): Kit {
    const held = this.kits.pop();
    if (held) return held;
    const uniform = (size: number) => this.dev.createBuffer({ size, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const obs = uniform(320), acc = uniform(80), u = uniform(MARCH_FLOATS * 4);
    this.dev.queue.writeBuffer(acc, 0, Float32Array.of(0, 0, 0, 1, 0.03, 1, 0, 0));
    const probe = this.dev.createTexture({ label: 'page probe', size: [Math.ceil(this.pw / BLOCK), Math.ceil(this.ph / BLOCK)], format: 'rgba16float', usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING });
    return { obs, acc, u, table: null, march: null, stripes: [], work: null, probe, probed: this.bind(this.pipes.probedL, [[0, probe.createView()]]), probing: this.bind(this.pipes.probingL, [[1, probe.createView()]]) };
  }
  /** What a kit's march reads, with the scene's table of the dust's own light. */
  private marchGroup({ obs, acc }: Kit, table: GPUTexture): GPUBindGroup {
    const { scene } = this;
    return this.bind(this.pipes.buildL, [[0, { buffer: obs }], [1, { buffer: scene.clip }], [6, { buffer: scene.emit }], [9, scene.sampler], [10, { buffer: scene.peak }],
      [12, this.layers(this.dist)], [30, this.layers(this.seg)], [20, scene.starMap.createView()], [33, scene.starLayers.createView()], [21, scene.mapSampler], [26, { buffer: acc }],
      [31, { buffer: scene.blue }], [32, table.createView()]]);
  }
  /** The scene's table of the dust's own light: each scene has its own. */
  table: GPUTexture | null = null;
  /** How much light the display lets a pixel be off by at present; null: not known, or not one answer. */
  tolerance: LightTolerance | null = null;
  /** The display shows errors by now that this page was let make. */
  private stale(p: Page): boolean { return !!p.tolerance && (!this.tolerance || toleranceRatio(this.tolerance, p.tolerance) < STALE); }
  /** The origin the tree is seen from (VtHost.setOrigin). */
  origin: readonly number[] = [0, 0, 0];

  /** A page as its shaders read it (dust-closure.wgsl ClosurePage), for this frame's camera. */
  private record(s: Subject, p: Page, now: CameraState, place: number, weight: number): Float32Array {
    const f = new Float32Array(PAGE_FLOATS), origin = cameraFrame(p.camera).origin, reach = sceneReach(p.camera, s.discs), b = p.block ?? { x: 0, y: 0, z: 0 };
    f.set(cameraRow(p.camera, origin, p.at, p.scale)); f.set(cameraRow(now, origin, [0, 0]).slice(12), 16);
    f.set(p.planes === 4 ? p.cuts : [p.cuts[1]!], 20); f[23] = p.planes;
    f.set([...p.plane, this.options.smooth, -reach, reach, +(p.tent && p.points < 4), weight, b.x, b.y, b.z, place, ...p.size, ...span(now, s.unit), ...p.need, ...this.box(s, now)], 24);
    return f;
  }
  /** The box of a galaxy on a camera's half-resolution image; everywhere when it reaches beside the eye or is not known. */
  private box(s: Subject, c: CameraState, scale = 1): Rect {
    return (s.discs.every(d => d.half) ? boxRect(cameraRow(c, [0, 0, 0], [0, 0], scale), s.discs as Required<Disc>[]) : null) ?? [-1e6, -1e6, 1e6, 1e6];
  }
  private inView(s: Subject, c: CameraState): boolean {
    // Wholly behind the eye, or past an edge of the frame.
    if (cameraFrame(c).axial < 0 && s.discs.every(d => Math.hypot(...cameraFrame(c).eye) > 2 * d.scale * (d.half?.[0] ?? BOX) + Math.hypot(...d.centre))) return false;
    const b = this.box(s, c);
    return b[0] < this.w && b[1] < this.h && b[2] > 0 && b[3] > 0;
  }

  /** Plan a page for `camera`, marched over `frames`, read by the cameras `uses` (none: a held camera's, that may move any way). */
  private plan(s: Subject, camera: CameraState, points: number, frames: number, obs: Float32Array, uses: CameraState[], lead = 0, tent = false, win = this.window(s, camera, uses)): Page {
    const { at, size, scale } = win, kit = this.kit();
    const planes = this.planes(s, camera);
    const o = obs.slice();
    writeObsCamera(o, camera);
    o[3]! -= 2 * at[0]; o[7]! -= 2 * at[1]; o[24] = 2 * size[0]; o[25] = 2 * size[1]; o[11]! *= scale; o[49]! *= scale;
    this.dev.queue.writeBuffer(kit.obs, 0, o.buffer as ArrayBuffer, o.byteOffset, o.byteLength);
    const pairs = Math.ceil(size[1] / 2), cost = this.rowCosts(s, camera, win, pairs), step = pairStep(pairs);
    const rows = [...Array<number>(lead).fill(0), ...framePlan(Array.from({ length: pairs }, (_, i) => points * cost[i * step % pairs]!), frames - lead)];
    this.stats.texels = size[0] * size[1];
    return { ...win, camera, cost: cost.reduce((a, b) => a + b, 0), points, planes, tent, pairs, rows, done: 0, whole: !uses.length, ...pageJoins(camera, s.discs, this.options, s.unit), block: null, kit, tolerance: this.tolerance };
  }
  /** Segments a galaxy's page keeps, by the size of its bright part on the screen. */
  private planes(s: Subject, camera: CameraState): number {
    const px = 2 * BODY * s.unit * cameraFocalPx(camera) / Math.max(cameraFrame(camera).axial, 1e-9);
    return px < SIZES[0]! ? 1 : px < SIZES[1]! ? 2 : 4;
  }
  /** Points of a page that has this share of a whole march to spend: no more than it has segments, as grain shows less on fewer pixels. */
  private points(s: Subject, camera: CameraState, budget: number): number { return Math.min(this.options.maxPoints, this.planes(s, camera), Math.max(1, Math.round(budget))); }
  /** Estimated work of a page's row pairs: what every ray costs, and its way through the discs. */
  private rowCosts(s: Subject, camera: CameraState, win: Window, pairs: number): number[] {
    const at = cameraFrame(camera).origin, c = cameraRow(camera, at, win.at, win.scale);
    return Array.from({ length: pairs }, (_, i) => {
      let sum = 0;
      for (let k = 0; k < COST_RAYS; k++) {
        const ax = ((2 * k + 1) * win.size[0] / COST_RAYS - c[3]!) / c[11]!, ay = (4 * i + 2 - c[7]!) / c[11]!;
        const side = [0, 1, 2].map(j => c[j]! * ax + c[4 + j]! * ay), d = side.map((x, j) => x - c[8 + j]!), o = side.map((x, j) => at[j]! + x * c[15]!);
        sum += COST_EMPTY;
        for (const g of s.discs) sum += COST_DISC * chord(o, d, g) ** 0.75;
      }
      return sum / COST_RAYS * win.size[0] / this.pw;
    });
  }
  /** March a page's next slice. False when the atlas has no room for it. */
  private slice(pass: GPUComputePassEncoder, s: Subject, p: Page, vt: GPUBindGroup): boolean {
    const i = p.done, k = p.kit, n = p.rows[i]! - (p.rows[i - 1] ?? 0);
    if (n && !p.block) {
      p.block = this.atlas.take(...p.size, p.planes);
      if (!p.block) return false;
      const f = new Float32Array(MARCH_FLOATS), all = { ...p, planes: PLANES };
      f.set(this.record(s, all, p.camera, 0, 0)); new Uint32Array(f.buffer).set([0, p.pairs, pairStep(p.pairs), p.points], PAGE_FLOATS);
      f.set([p.planes, LIGHT], PAGE_FLOATS + 4); f.set(this.jitter, PAGE_FLOATS + 8);
      if (p.tolerance) { f.set([p.tolerance.first, p.tolerance.stops, 1], PAGE_FLOATS + 8 + 4 * POINTS); f.set(p.tolerance.error, PAGE_FLOATS + 12 + 4 * POINTS); }
      this.dev.queue.writeBuffer(k.u, 0, f);
    }
    p.done++;
    if (!n) return true;
    // The tree is seen from the live camera's origin (VtHost.setOrigin); a page marches from its own.
    const origin = cameraFrame(p.camera).origin.map((x, j) => x + s.centre[j]!), eye = cameraFrame(p.camera).eye;
    this.dev.queue.writeBuffer(k.acc, 32, Float32Array.from(origin, (x, j) => x - this.origin[j]!));
    if (this.table && k.table !== this.table) { k.march = this.marchGroup(k, this.table); k.table = this.table; }
    if (!k.march) return true;
    this.host.light(pass, eye.map((x, j) => x + s.centre[j]!));
    if (p.tolerance && !p.rows[i - 1]) {
      pass.setBindGroup(0, k.march); pass.setBindGroup(1, vt); pass.setBindGroup(2, this.stripe(k, 0).group); pass.setBindGroup(3, k.probing);
      pass.setPipeline(this.pipes.probePipe);
      pass.dispatchWorkgroups(Math.ceil(p.size[0] / BLOCK / 8), Math.ceil(p.size[1] / BLOCK / 8));
    }
    this.march(pass, p, p.rows[i - 1] ?? 0, n, vt);
    return true;
  }
  /** March n of a page's row pairs from the first one on, in marching order. */
  private march(pass: GPUComputePassEncoder, p: Page, first: number, n: number, vt: GPUBindGroup): void {
    const k = p.kit, { indirect, most: room, prep, prepared } = this.host.tiles(), across = Math.ceil(p.size[0] / 16), most = Math.floor(room / across);
    this.dev.queue.writeBuffer(k.u, 4 * PAGE_FLOATS, Uint32Array.of(first));
    pass.setBindGroup(1, vt); pass.setBindGroup(3, k.probed);
    for (let done = 0, j = 0; done < n; done += most, j++) {
      const pairs = Math.min(most, n - done), { band, group } = this.stripe(k, j);
      this.dev.queue.writeBuffer(band, 0, Uint32Array.of(2 * done, 2 * pairs, room, p.size[0]));
      pass.setBindGroup(0, k.march!); pass.setBindGroup(2, group);
      pass.setPipeline(this.pipes.sortPipe); pass.dispatchWorkgroups(across, pairs);
      pass.setPipeline(prep); pass.setBindGroup(0, prepared); pass.dispatchWorkgroups(1);
      pass.setBindGroup(0, k.march!);
      this.pipes.buildPipes.forEach((pipe, q) => { pass.setPipeline(pipe); pass.dispatchWorkgroupsIndirect(indirect, 16 * q); });
    }
  }
  /** The j-th stripe of a slice, over the tile queues lent now. */
  private stripe(k: Kit, j: number): Kit['stripes'][number] {
    const { work } = this.host.tiles();
    if (k.work !== work) { for (const s of k.stripes) s.band.destroy(); k.stripes = []; k.work = work; }
    if (!k.stripes[j]) {
      const band = this.dev.createBuffer({ label: 'page rows', size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      k.stripes[j] = { band, group: this.bind(this.pipes.uL, [[0, { buffer: band }], [1, { buffer: work }], [2, { buffer: k.u }]]) };
    }
    return k.stripes[j]!;
  }
  /** March a planned page now, a submit for each of its frames. */
  private now(enc: GPUCommandEncoder, s: Subject, p: Page, vt: GPUBindGroup, cut?: () => void): boolean {
    while (p.done < p.rows.length) {
      const pass = enc.beginComputePass(), ok = this.slice(pass, s, p, vt);
      pass.end();
      if (!ok) return false;
      cut?.();
    }
    return true;
  }

  /** Draw the planes from the pages held, with this share of a held camera's own mean so far. */
  private compose(pass: GPUComputePassEncoder, camera: CameraState, obs: Float32Array, still = 0): void {
    const f = new Float32Array(24), near = this.subjects.filter(s => s.front).map(s => ({ s, c: about(camera, s.centre) })).sort((a, b) => cameraFrame(a.c).axial - cameraFrame(b.c).axial), recs: Float32Array[] = [];
    near.forEach(({ s, c }, place) => {
      if (!this.inView(s, c)) return;
      for (const p of [s.front!, ...s.patches]) recs.push(this.record(s, p, c, place, 1));
      if (s.old) recs.push(this.record(s, s.old, c, place, -(1 - s.fade / (s.fades + 1))));
    });
    const n = Math.min(recs.length, MOST);
    for (let i = 0; i < n; i++) this.dev.queue.writeBuffer(this.recs, i * PAGE_FLOATS * 4, recs[i]! as Float32Array<ArrayBuffer>);
    f.set(cameraRow(camera, [0, 0, 0], [0, 0]).slice(0, 12)); f.set([obs[36]!, obs[37]!, obs[38]!, obs[29]!], 12);
    new Uint32Array(f.buffer)[16] = n; f.set([still, LIGHT, cameraFrame(camera).shift], 20);
    this.dev.queue.writeBuffer(this.frameU, 0, f);
    this.stats.drawn = n;
    pass.setPipeline(this.pipes.readPipe);
    pass.setBindGroup(0, this.readBg);
    pass.dispatchWorkgroups(Math.ceil(this.w / 8), Math.ceil(this.h / 8));
  }

  /** A stopped camera: the pages again, with this share of the still samples' mean so far. */
  settle(enc: GPUCommandEncoder, camera: CameraState, obs: Float32Array, share: number): void {
    for (const s of this.subjects) s.old = this.drop(s.old);
    const pass = enc.beginComputePass({ label: 'closure settle' });
    this.compose(pass, camera, obs, share);
    pass.end();
  }

  /** The camera of a frame that does not use pages: motion is judged from it. */
  note(camera: CameraState): void {
    this.history.push(structuredClone(camera));
    if (this.history.length > HISTORY + 1) this.history.shift();
  }
  private age(s: Subject, a: CameraState, b: CameraState): number { return closureAge(a, b, this.options, s.axes, s.unit); }

  /**
   * Draw this frame's planes from the pages and march their next slices.
   * False when the camera did not move from a known one, or a galaxy is too close for pages:
   * the caller marches, as it does with pages off.
   */
  frame(enc: GPUCommandEncoder, camera: CameraState, obs: Float32Array, key: string, vt: GPUBindGroup, timestampWrites?: GPUComputePassTimestampWrites, cut?: () => void): boolean {
    const o = this.options, last = this.history.at(-1), begun = moveStart(this.history), first = this.history[begun], before = this.history.length - begun;
    if (this.key !== key) { for (const s of this.subjects) this.clear(s); this.key = key; }
    this.note(camera);
    // Motion per frame, over the last few frames.
    const ahead = (n: number) => extrapolateCamera(first!, camera, n / before);
    const at = this.subjects.map(s => ({ s, now: about(camera, s.centre), next: (n: number) => about(ahead(n), s.centre) }));
    const seen = last && first ? at.filter(({ s, now, next }) => this.inView(s, now) || this.inView(s, next(COMING))) : [];
    if (!last || !first || last.width !== camera.width || last.height !== camera.height
      || seen.some(({ s, now }) => this.inView(s, now) && (!usable(now, o, s.unit) || this.age(s, about(last, s.centre), now) > 0.5))) { this.reset(); this.note(camera); return false; }
    this.stats.frames++;
    // Every page's points come out of one share of a march, by the work of the pages in view.
    const work = seen.reduce((a, { s }) => a + (s.front?.cost ?? 0), 0), share = o.share * Math.max(1, COST_FULL / Math.max(work, 1e-3));
    for (const { s, now, next } of seen) {
      if (s.front && this.age(s, s.front.camera, now) > 1) this.clear(s);
      if (s.front || !this.inView(s, now)) continue;
      // Nothing usable: one whole page of one point, what a moving frame costs without pages.
      const p = this.plan(s, structuredClone(now), 1, cut ? WHOLE : 1, obs, [now, next(o.maxFrames)]);
      if (s.back) s.back = this.drop(s.back);
      if (this.now(enc, s, p, vt, cut)) s.front = p; else this.short(s, p);
      this.stats.whole++;
      s.moving = false;
    }
    const pass = enc.beginComputePass({ timestampWrites });
    for (const { s, now, next } of seen) if (!s.front || s.front.done === s.front.rows.length) this.advance(pass, s, now, next, share, obs, vt);
    this.compose(pass, camera, obs);
    pass.end();
    return true;
  }
  /** The atlas has no room for this page: the galaxy's next ones are coarser, until one fits with room to spare. */
  private short(s: Subject, p: Page): void { this.drop(p); this.stats.refused++; s.coarse = Math.max(0.1, 0.7 * s.coarse); }

  /** March the next slice of a galaxy's next page, and patch the one shown where rays enter it. */
  private advance(pass: GPUComputePassEncoder, s: Subject, now: CameraState, ahead: (n: number) => CameraState, budget: number, obs: Float32Array, vt: GPUBindGroup): void {
    const o = this.options, front = s.front, speed = this.age(s, ahead(1), now);
    if (s.old && ++s.fade > s.fades) s.old = this.drop(s.old);
    let b = s.back;
    // Abandon a page whose camera the motion no longer passes.
    if (b && this.age(s, b.camera, ahead(b.rows.length - b.done)) > 1) b = s.back = this.drop(b);
    if (b && this.stale(b)) b = s.back = this.drop(b);
    // Or one that would come too late: planned at rest or for a slower move, while the page shown runs out of rays.
    if (b && front) { const left = b.rows.length - b.done; if (left > SHORT / 2 && 1.5 * Math.max(SHORT / 2, this.lasts(s, front, ahead, left)) < left) b = s.back = this.drop(b); }
    if (!b) {
      // A page is shown while the next is marched, `use` frames: its camera is the one in the middle of them.
      const use = Math.round(Math.min(o.maxFrames, Math.max(o.minFrames, 1 / Math.max(speed, 1e-9))));
      // The first page of a move takes less long: the one shown meanwhile was not made for it.
      // And no longer than the one shown will last: past that a whole page is marched at once.
      const fresh = front ? buildFrames(s.moving ? use : Math.round(FIRST * use), front.camera, ahead, o, s.axes, s.unit) : Math.min(use, COMING / 2);
      const total = front ? Math.min(fresh, Math.max(SHORT / 2, this.lasts(s, front, ahead, fresh))) : fresh;
      // Its first frames march nothing, and leave the page before it readable to fade from.
      const lead = front && total >= 8 ? Math.min(MAX_LEAD, Math.round(total / 8)) : 0;
      const middle = ahead(total - 1 + use / 2), points = this.points(s, middle, (total - lead) * budget);
      // Shown from its last frame.
      b = s.back = this.plan(s, middle, points, total, obs, speed ? [ahead(total - 1), ahead(total - 1 + use / 2), ahead(total + use)] : [], lead, total > 1 && (points < 2 || total - lead < SHORT));
      this.stats.points = points; this.stats.slices = total;
    }
    if (b.rows[b.done]! && !b.block) s.old = this.drop(s.old); // its texels are the next page's
    if (!this.slice(pass, s, b, vt)) { this.short(s, b); s.back = null; }
    else if (b.done === b.rows.length) this.swap(s);
    this.patch(pass, s, now, ahead, obs, vt);
  }
  private swap(s: Subject): void {
    const lead = s.back!.rows.findIndex(n => n > 0);
    for (const p of s.patches) this.drop(p);
    s.patches = [];
    this.drop(s.old);
    s.old = s.front; s.front = s.back; s.back = null;
    s.fade = 1; s.fades = lead > 0 ? lead + 1 : 0;
    if (s.fades === 0) s.old = this.drop(s.old);
    s.moving = true; s.coarse = Math.min(1, s.coarse * 1.05);
    this.stats.pages++; this.stats.small += +(s.front!.scale < SMALL);
  }
  /** March the rays entering the frame that no page of the galaxy holds: those of the next few frames, in strips along the frame's sides. */
  private patch(pass: GPUComputePassEncoder, s: Subject, now: CameraState, ahead: (n: number) => CameraState, obs: Float32Array, vt: GPUBindGroup): void {
    const f = s.front;
    if (!f || !this.inView(s, now) || [f, ...s.patches].some(p => this.covers(s, p, now)) || this.patched(s, now)) return;
    const c = structuredClone(ahead(PATCH / 2)), uses = [now, ahead(PATCH)], hold = this.held(s, f, c);
    this.stats.fills++;
    // Sides of the wanted window that the page shown does not reach: all of a side at once. Beside two full pages the
    // atlas holds only narrow strips: a wide one, where the view turns fast, is coarser.
    for (const i of [0, 1]) for (const side of [0, 1]) for (const k of [1, 0.5, 0.25]) {
      const full = this.window(s, c, uses, s.coarse * k), mid = (i ? this.h : this.w) / 2, reach = (x: number) => (x - mid) * full.scale + mid;
      const lo = full.at[i]!, hi = lo + full.size[i]!, edge = side ? Math.max(lo, Math.floor(reach(hold[2 + i]!)) - 12) : Math.min(hi, Math.ceil(reach(hold[i]!)) + 12);
      const n = Math.ceil(side ? hi - edge : edge - lo);
      if (n <= 12) break;
      const win: Window = { scale: full.scale, at: [...full.at], size: [...full.size], need: [...full.need] };
      win.at[i] = side ? hi - n : lo; win.size[i] = n; win.need[i] = side ? 0 : full.need[i]!; win.need[2 + i] = side ? (full.need[2 + i]! > 1e5 ? 1e6 : n) : n;
      const p = this.plan(s, c, 1, 1, obs, [now], 0, true, win);
      if (this.slice(pass, s, p, vt)) { s.patches.unshift(p); break; }
      this.drop(p); this.stats.refused++;
    }
    while (s.patches.length > PATCHES) this.drop(s.patches.pop()!);
  }
  /** Every ray of this camera's frame edge is held by the page shown or by one of its patches. */
  private patched(s: Subject, now: CameraState): boolean {
    if (!s.patches.length) return false;
    const all = [s.front!, ...s.patches], inside = this.box(s, now), n = 8;
    for (let k = 0; k <= n; k++) for (const [x, y] of [[k / n, 0], [k / n, 1], [0, k / n], [1, k / n]] as const) {
      const u = x * (this.w - 1), v = y * (this.h - 1);
      if (u < inside[0] || v < inside[1] || u > inside[2] || v > inside[3]) continue;
      if (!all.some(p => this.within(p, this.bounds(s, now, p.camera, p.scale, [u, u], [v, v])))) return false;
    }
    return true;
  }

  /** A held camera has a page of its own for every galaxy, so the next move starts without a whole march. */
  ready(camera: CameraState, key: string): boolean { return !this.wants(camera, key); }
  private wants(camera: CameraState, key: string): Subject | undefined {
    // A page made for a move holds only what that move needed: the next one may go another way.
    return this.subjects.find(s => { const c = about(camera, s.centre), f = s.front; return this.inView(s, c) && usable(c, this.options, s.unit) && !(this.key === key && f && f.whole && !this.stale(f) && this.age(s, f.camera, c) < 0.05); });
  }
  /** March a slice of a held camera's page, once its own mean is whole. */
  still(enc: GPUCommandEncoder, camera: CameraState, obs: Float32Array, key: string, vt: GPUBindGroup): void {
    if (this.key !== key) { for (const s of this.subjects) this.clear(s); this.key = key; }
    const s = this.wants(camera, key), o = this.options;
    if (!s) return;
    const c = about(camera, s.centre);
    s.old = this.drop(s.old);
    if (!s.back?.whole || this.stale(s.back) || this.age(s, s.back.camera, c) > 0.01) {
      s.back = this.drop(s.back);
      s.back = this.plan(s, structuredClone(c), this.points(s, c, o.maxFrames * o.share * COST_FULL / Math.max(s.front?.cost ?? COST_FULL, 1e-3)), STILL, obs, []);
    }
    const pass = enc.beginComputePass(), ok = this.slice(pass, s, s.back, vt);
    pass.end();
    if (!ok) { this.short(s, s.back); s.back = null; } else if (s.back.done === s.back.rows.length) { this.swap(s); s.old = this.drop(s.old); s.moving = false; }
  }

  /** What a page marches of its camera's image for the cameras that will read it, and nothing past the galaxies. */
  private window(s: Subject, camera: CameraState, uses: readonly CameraState[], k = s.coarse): Window {
    const m = this.options.margin, { w, h } = this, most = [this.pw, this.ph];
    const fit = (k: number) => {
      const seen = uses.map(c => this.bounds(s, c, camera, k)).reduce<Rect>((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])], [Infinity, Infinity, -Infinity, -Infinity]);
      const frame = [GUARD[0]! - m, GUARD[0]! - m, w + m - GUARD[1]!, h + m - GUARD[1]!].map((x, i) => (x - (i % 2 ? h : w) / 2) * k + (i % 2 ? h : w) / 2);
      const view = uses.length && seen.every(Number.isFinite) ? seen.map((x, i) => x + (i < 2 ? -SPARE : SPARE)) : frame, box = this.box(s, camera, k);
      return { view, box, both: view.map((x, i) => (i < 2 ? Math.max : Math.min)(x, box[i]!)) };
    };
    let f = fit(k);
    const room = () => Math.min(...[0, 1].map(i => (most[i]! - GUARD[0]! - GUARD[1]! - 2) / Math.max(1, f.both[2 + i]! - f.both[i]!)));
    if (room() < 1) { k *= Math.max(0.85, room()); f = fit(k); }
    const at: [number, number] = [0, 0], size: [number, number] = [1, 1], need: Rect = [0, 0, 0, 0];
    for (const i of [0, 1]) {
      const lo = Math.floor(f.both[i]!), hi = Math.ceil(Math.max(f.both[2 + i]!, f.both[i]!)), full = hi - lo + GUARD[0]! + GUARD[1]!, n = Math.min(full, most[i]!), all = n === full;
      at[i] = lo - GUARD[0]! + Math.floor((full - n) / 2); size[i] = n;
      // Where the galaxies end first, a ray past the page's edge reads its last texels, which are empty.
      need[i] = all && f.box[i]! >= f.view[i]! ? -1e6 : 0;
      need[2 + i] = all && f.box[2 + i]! <= f.view[2 + i]! ? 1e6 : n;
    }
    return { at, size, need, scale: k };
  }
  /** Where a camera's frame corners fall on the image of `page`'s, half-resolution texels, over the depth of the content. */
  private bounds(s: Subject, camera: CameraState, page: CameraState, scale: number, xs: readonly number[] = [0, this.w - 1], ys: readonly number[] = [0, this.h - 1], [mid, half] = span(camera, s.unit)): Rect {
    const origin = cameraFrame(page).origin, n = cameraRow(camera, origin, [0, 0]), p = cameraRow(page, origin, [0, 0], scale), out: Rect = [Infinity, Infinity, -Infinity, -Infinity];
    for (const x of xs) for (const y of ys) for (const t of [mid - half, mid + half]) {
      const ax = (2 * x + 1 - n[3]!) / n[11]!, ay = (2 * y + 1 - n[7]!) / n[11]!;
      const q = [0, 1, 2].map(i => { const a = n[i]! * ax + n[4 + i]! * ay; return n[12 + i]! + a * n[15]! + t * (a - n[8 + i]!); });
      const dot = (r: number) => q[0]! * p[r]! + q[1]! * p[r + 1]! + q[2]! * p[r + 2]!;
      const z = p[15]! - dot(8);
      if (z <= 0) return [-Infinity, -Infinity, Infinity, Infinity];
      const u = 0.5 * (p[3]! + p[11]! * dot(0) / z) - 0.5, v = 0.5 * (p[7]! + p[11]! * dot(4) / z) - 0.5;
      out[0] = Math.min(out[0], u); out[1] = Math.min(out[1], v); out[2] = Math.max(out[2], u); out[3] = Math.max(out[3], v);
    }
    return out;
  }
  /** What a page holds, on the image of camera `c`: the part of it every depth of the content agrees on. */
  private held(s: Subject, p: Page, c: CameraState): Rect {
    const [w, h] = p.size, edge = (v: number, i: number) => i < 2 ? (v < 0 ? -1e6 : p.at[i]! + 1) : v > 1e5 ? 1e6 : p.at[i - 2]! + (i === 2 ? w : h) - 4, e = p.need.map(edge);
    const mid = (a: number, b: number, n: number) => Math.min(Math.max(n / 2, a), b), out = [0, 0, 0, 0] as Rect;
    e.forEach((v, i) => {
      if (Math.abs(v) >= 1e6) { out[i] = v; return; }
      const across = [mid(e[0]!, e[2]!, this.w), mid(e[1]!, e[3]!, this.h)]; across[i % 2] = v;
      const b = this.bounds(s, p.camera, c, 1, [across[0]! / p.scale + this.w / 2 * (1 - 1 / p.scale)], [across[1]! / p.scale + this.h / 2 * (1 - 1 / p.scale)]);
      out[i] = i < 2 ? b[2 + i]! : b[i - 2]!;
    });
    return out;
  }
  /** Frames of a motion, up to `most`, before a page lacks rays. */
  private lasts(s: Subject, p: Page, ahead: (n: number) => CameraState, most: number): number {
    let n = 0;
    while (n < most && this.covers(s, p, ahead(n + 1))) n++;
    return n;
  }
  /** The page holds every ray of this camera (the corners decide: both maps are projective). */
  private covers(s: Subject, p: Page, camera: CameraState): boolean { return this.within(p, this.bounds(s, camera, p.camera, p.scale)); }
  private within(p: Page, b: Rect): boolean { return [0, 1].every(i => b[i]! - p.at[i]! >= p.need[i]! + 1.01 && b[2 + i]! - p.at[i]! <= p.need[2 + i]! - 4.01); }
}
// ClosurePage: cam, now_at, cuts, plane, lim, block, size, need, rect; ClosureU: that, grid, store, jitter, tolerance, error
const PAGE_FLOATS = 48;
const MARCH_FLOATS = PAGE_FLOATS + 8 + 4 * POINTS + 4 + RAMP_LEVELS;
