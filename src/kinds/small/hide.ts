/**
 * The hide of a Kiln (hide.cpp of cloud/inner-zoom, line by line; imaginedLife only): plates that grew against each other, pores, and the tubes of silica it draws out of them. mm.
 * Its rays are walked for the view (hide.wgsl, the twin of `scene`); this side lays out the pores and finds where on the middle one's tube the way goes on.
 */
import { hash } from './noise';
import { add, cross, dot, len, noise, fbm, smooth, u01, unit, type V } from './view/z';

const { sin, cos, abs, hypot, max, min, floor, atan2, PI } = Math, clamp = (x: number, a: number, b: number) => min(b, max(a, x)), smin = (a: number, b: number, k: number) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
export function ground(x: number, y: number, fp: number): number {
  let h = 2.2 * noise([x / 26, y / 26, 0], 1) + 0.7 * noise([x / 9, y / 9, 4], 2); const s = 3.4, fx = floor(x / s), fy = floor(y / s); let d1 = 9, d2 = 9, id = 0;
  // Plates that grew against each other, each a low dome with its own rings.
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = fx + i, b = fy + j, d = hypot(a + 0.5 + 0.8 * (u01(hash(a, b, 3)) - 0.5) - x / s, b + 0.5 + 0.8 * (u01(hash(a, b, 4)) - 0.5) - y / s); if (d < d1) { d2 = d1; d1 = d; id = hash(a, b, 5) | 0; } else if (d < d2) d2 = d; }
  const e = d2 - d1; h += 0.62 * smooth(0, 0.34, e) + 0.22 * (1 - d1 * d1);
  if (fp < 0.12) h += 0.035 * sin(d1 * s * 13 + 2 * noise([x, y, 1], id)) * smooth(0.12, 0.04, fp) * smooth(0.02, 0.2, e);
  if (fp < 0.06) h += 0.05 * fbm([x, y, 0], 0.5, 0.012, 0.9, fp, 7); return h;
}
/** `L`, `r`: of its tube. `hot`: chance of a glowing end. */
export interface Pore { p: V; up: V; L: number; r: number; id: number; bend: number; hot: number; middle: boolean }
const APART = 9.5;
let made: Pore[] | undefined;
export function pores(): Pore[] {
  if (made) return made; const out: Pore[] = [];
  // The pore's own height was taken before the width of a pixel was known: at .01 mm.
  for (let i = -9; i <= 9; i++) for (let j = -9; j <= 9; j++) {
    const middle = !i && !j, u = (n: number) => u01(hash(i, j, n)); if (!middle && u(11) < 0.38 || hypot(i * APART, j * APART) > 122) continue;
    const x = (i + (middle ? 0 : 0.75 * (u(12) - 0.5))) * APART, y = (j + (middle ? 0 : 0.75 * (u(13) - 0.5))) * APART, id = hash(i, j, 19) | 0;
    out.push({ p: [x, y, ground(x, y, 0.01)], up: unit(middle ? [0.12, 0.22, 1] : [(u(14) - 0.5) * 0.5, (u(15) - 0.5) * 0.5 + 0.1, 1]), L: middle ? 9 : 5 + 20 * u(16) ** 1.6, r: middle ? 1.25 : 1 + 0.55 * u(17), id, bend: 0.01 * (u01(hash(id, 2)) - 0.5), hot: u01(hash(id, 18)), middle });
  }
  return made = out;
}
/** `m`: 0 hide, 1 glass, 2 throat of a pore. `u`: way along the tube, or depth. */
export interface Met { d: number; m: number; u: number }
const WALL = 0.13;
export function scene(p: V, fp: number): Met {
  const zh = p[2] - ground(p[0], p[1], fp); if (zh > 30) return { d: zh - 28, m: 0, u: 0 }; let s: Met = { d: zh * 0.62, m: 0, u: 0 };
  for (const q of pores()) {
    const e = add(p, q.p, -1), flat = hypot(e[0], e[1]); if (flat > q.L * 0.5 + 6) { s.d = min(s.d, flat - (q.L * 0.5 + 4)); continue; }
    const t = dot(e, q.up), side = cross(q.up, [1, 0, 0]), r3 = add(add(e, q.up, -t), side, t > 0 ? -q.bend * t * t : 0), r = len(r3); s.d = min(s.d, smin(s.d, (hypot(r - q.r * 1.25, (t - 0.15) * 0.9) - 0.62) * 0.8, 0.7));
    const hole = max(r - q.r * 0.92, -(t + 6)); if (-hole > s.d) s = { d: -hole * 0.9, m: 2, u: t };
    const k = clamp(t / q.L, 0, 1), rad = q.r * (0.94 - 0.30 * k) * (1 + 0.055 * sin(t * 3.1 + 4 * noise([t * 0.8, 0, 0], q.id)) + 0.05 * noise([t * 1.3, 1, 0], q.id)), a = atan2(dot(r3, side), r3[0]), end = q.L * (1 + 0.035 * noise([cos(a) * 2, sin(a) * 2, 3], q.id));
    const g = 0.8 * max(abs(r - rad) - WALL * (1.2 - 0.5 * k), max(t - end, -t - 1.2)); if (g < s.d) s = { d: g, m: 1, u: t / q.L };
  }
  return s;
}

/** The old camera: tilted by so many degrees, over the middle pore. */
const from = (tilt: number) => { const t = tilt * PI / 180, back = unit([0.22 * sin(t), -sin(t), cos(t)]), up = unit(add(add([0, 0, 1], back, -back[2]), [0, 1e-6, 0])); return { back, up, right: cross(up, back) }; };
export interface Stand { /** The place on the tube, and the sheet through it: it faces the eye of the old picture of one pore. */ at: V; right: V; up: V; back: V; /** The old pictures from there: width at the sheet and middle on it, mm, and how far the eye leans from the upright. */ far: { field: number; x: number; y: number; lean: number }; near: { field: number } }
let stood: Stand | undefined;
export function stand(): Stand {
  if (stood) return stood;
  const p = pores().find(q => q.middle)!.p, w = from(46), foc: V = add(p, [0, 0, 1.6]), eye = add(foc, w.back, 39); let k = 0; for (let i = 0; i < 5000; i++) { const f = scene(add(eye, w.back, -k), 0.01).d; if (f < 1e-6) break; k += f * 0.5; }
  const at = add(eye, w.back, -k), v = from(57), E = add(add(p, [0, 0, 5]), v.back, 286), way = dot(add(E, at, -1), w.back) / dot(v.back, w.back), Q = add(add(E, v.back, -way), at, -1);
  return stood = { at, ...w, near: { field: k / 2.6 }, far: { field: way / 2.6, x: dot(Q, w.right), y: dot(Q, w.up), lean: Math.acos(min(1, dot(v.back, w.back))) } };
}
/** For the shader: three rows a pore; their numbers; a flat net over the ground with the pores that can matter in each cell. `shape`: the net's corner, a cell's width, cells each way, where the lists begin. */
export const NET = { cell: 4.75, lo: -109.25, n: 46 } as const;
export function laidHide(): { pores: Float32Array<ArrayBuffer>; ids: Int32Array<ArrayBuffer>; grid: Uint32Array<ArrayBuffer>; shape: Float32Array<ArrayBuffer> } {
  const all = pores(), { cell, lo, n } = NET, heads: number[] = [0], lists: number[] = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x0 = lo + i * cell, y0 = lo + j * cell; all.forEach((q, k) => { if (hypot(max(x0 - q.p[0], 0, q.p[0] - x0 - cell), max(y0 - q.p[1], 0, q.p[1] - y0 - cell)) <= q.L * 0.5 + 6) lists.push(k); }); heads.push(lists.length); }
  const s = stand(); return { pores: Float32Array.from(all.flatMap(q => [...q.p, q.L, ...q.up, q.r, q.bend, q.hot, 0, 0])), ids: Int32Array.from(all, q => q.id), grid: Uint32Array.from([...heads, ...lists]), shape: Float32Array.from([...s.at, ...s.right, ...s.up, ...s.back]) };
}
