/**
 * The ground of cloud/landforms-fire as a place: relief and colour finer than the solved map, by material, slope and flow. The laws are the old picture maker's
 * (makers/land/landforms-fire/scene.ts), whole; its rays, sky and gas are left to the engine.
 */
import { bil, fbm, mix, n3, quad, rnd, ridge, sat, smooth } from '../planet-lava/fast.ts';
import { ropy, rubble } from '../planet-lava/scene-land.ts';
import { type Grid, ground } from '../planet-lava/trace.ts';
import { type Rock, face as F0, faceOut, faceTone, layer, layerAt, solidGap, strata } from '../terrain/face.ts';
import { type Floor, floorAt, top as T0 } from '../terrain/floor.ts';
import { type Wood, leafTint, stand, canopy, tree as TR, treeGap } from '../terrain/forest.ts';
import { stripes } from '../planet-land/detail.ts';
import { MAT, NOWATER, type Patch } from './page.ts';

export interface Water { deep: number[]; clear: number[]; rough: number; /** longest ripple, m */ wave?: number }   // colour of deep water (reflectance), absorption per m, slope of ripples
export interface Look {
  /** Colour of each material, linear. */ col: Record<number, number[]>;
  /** Red oxidised tint, moss or forest, grass. */ red: number[]; tree: number[]; grass: number[]; treeH: number; snow: number[];
  /** Beds: thickness of the drawn layers in cut faces, m, and colours met in turn. */ bed: number; beds: number[][];
  /** Chance that a flow is ropy, not rubbly; size of the blocks. */ ropy: number; block: number; rocks: number; water: Water;
  /** Height of columnar joints exposed in cut lava, 0 none. */ grain?: number; /** Tilt of the beds: rise per m east and north. */ dip?: [number, number];
  /** Overrides for the shared rock and trees. */ face?: Partial<Rock>; wood?: Partial<Wood>;
}
/** What lies on each material: numbers for makers/land/terrain/floor.ts. */
const LIES: Partial<Record<number, Partial<Floor>>> = { [MAT.ash]: { stone: 0.5, cover: 0.24, sharp: 0.9, rough: 0.06 }, [MAT.scoria]: { stone: 0.45, cover: 0.55, sharp: 1, rough: 0.09 }, [MAT.pumice]: { stone: 0.5, cover: 0.5, sharp: 0.6, rough: 0.08 }, [MAT.gravel]: { stone: 0.6, cover: 0.6, sharp: 0.2, rough: 0.05 }, [MAT.sand]: { stone: 0.05, cover: 0.05, rough: 0.03 }, [MAT.mud]: { stone: 0, cover: 0, plate: 0.3, rough: 0.02 }, [MAT.sinter]: { stone: 0.05, cover: 0.06, sharp: 0.7, rough: 0.05 }, [MAT.rock]: { stone: 1.3, cover: 0.45, sharp: 0.9, rough: 0.09 }, [MAT.tuff]: { stone: 0.4, cover: 0.25, sharp: 0.8, rough: 0.06 }, [MAT.soil]: { stone: 0.7, cover: 0.10, sharp: 0.6, rough: 0.07 }, [MAT.reef]: { stone: 0.6, cover: 0.4, sharp: 0.4, rough: 0.08 }, [MAT.dome]: { stone: 1.6, cover: 0.5, sharp: 1, rough: 0.1 } };
const FL: Floor = { stone: 0, cover: 0, sharp: 0.8, wash: 0, shrub: 0.7, shrubs: 0, tuft: 0, rough: 0.05, seed: 77 };
/** The shared floor for this material here; plants from the page's own cover. */
function lay(A: SceneArgs, s: number): Floor { const f = LIES[Q.mat] ?? LIES[MAT.soil]!, g = Q.veg * A.clim.lush; Object.assign(FL, { sharp: 0.8, plate: 0, ...f, stone: (f.stone ?? 0) * (1 - 0.4 * g), cover: Math.min(0.75, (f.cover ?? 0) * (A.look.rocks / 0.4) * (1 - 0.75 * g)), wash: Q.mat === MAT.soil || Q.mat === MAT.ash || Q.mat === MAT.tuff ? 70 : 0, tuft: sat(1.1 * Q.veg) * (1 - 0.8 * Q.snow), shrubs: 0.07 * Q.veg * (1 - Q.snow) }); void s; return FL; }
const rocks = new WeakMap<Look, Rock>(), woods = new WeakMap<Look, Wood>();
const rockOf = (L: Look): Rock => { let k = rocks.get(L); if (!k) rocks.set(L, k = { bed: L.bed * 0.42, joint: L.bed * 0.4, massive: 0.3, relief: 0.36, stain: 0.3, strike: 0.8, seed: 501, ...(L.dip ? { dip: L.dip } : {}), ...L.face }); return k; };
const woodOf = (L: Look): Wood => { let k = woods.get(L); if (!k) woods.set(L, k = { H: L.treeH * 1.35, spire: 0.8, seed: 502, ...L.wood }); return k; };
export const EARTHLOOK: Look = {
  col: { [MAT.soil]: [0.15, 0.115, 0.075], [MAT.lava]: [0.062, 0.058, 0.054], [MAT.ash]: [0.082, 0.077, 0.071], [MAT.scoria]: [0.075, 0.05, 0.04], [MAT.pumice]: [0.46, 0.42, 0.35], [MAT.gravel]: [0.15, 0.135, 0.115], [MAT.dome]: [0.20, 0.185, 0.17], [MAT.rock]: [0.17, 0.145, 0.12], [MAT.sinter]: [0.62, 0.59, 0.53], [MAT.mud]: [0.33, 0.30, 0.26], [MAT.sulphur]: [0.62, 0.52, 0.12], [MAT.ice]: [0.6, 0.72, 0.8], [MAT.granite]: [0.235, 0.215, 0.19], [MAT.dike]: [0.075, 0.068, 0.06], [MAT.frost]: [0.8, 0.8, 0.78], [MAT.tuff]: [0.24, 0.20, 0.155], [MAT.sand]: [0.4, 0.33, 0.23], [MAT.reef]: [0.21, 0.19, 0.13], [MAT.columns]: [0.085, 0.08, 0.073] },
  red: [0.135, 0.062, 0.042], tree: [0.030, 0.040, 0.019], grass: [0.105, 0.105, 0.052], treeH: 9, snow: [0.86, 0.88, 0.91], bed: 26, beds: [[0.15, 0.13, 0.11], [0.085, 0.078, 0.07], [0.19, 0.158, 0.122], [0.11, 0.1, 0.09], [0.16, 0.122, 0.096], [0.235, 0.21, 0.178]], ropy: 0.2, block: 1, rocks: 0.4, water: { deep: [0.008, 0.03, 0.05], clear: [0.45, 0.075, 0.035], rough: 0.05 },
};
/** What a place is made from: its page, the page and the country round it as grids, its look, and the ground kept free of trees round the old camera. */
export interface SceneArgs { p: Patch; gs: Grid[]; look: Look; eye: number[]; clim: Clim; clear?: number }
/** dir, angular radius (rad), colour of its bands, seed, and how much light it sends back to the ground (share of sunlight). */
export interface Disc { dir: number[]; r: number; cols: number[][]; seed: number; ring?: number }
/** Plants and snow past the page's edge follow the same heights as on it. */
export interface Clim { tree: number; snow: number; lush: number; /** Sea level past the page. */ sea?: number }

export const Q = { mat: 0, id: -1, ash: 0, thick: 0, veg: 0, snow: 0, tint: 0, open: 1, water: NOWATER, slope: 0, gx: 0, gy: 0, h: 0, heat: 0, inside: 0, age: 1e5, dx: 0, dy: 1 };
function names(A: SceneArgs, x: number, y: number): boolean {
  const p = A.p, c = p.size / p.n, u = (x + p.size / 2) / c - 0.5, v = (y + p.size / 2) / c - 0.5; if (u < 2 || v < 2 || u > p.n - 3 || v > p.n - 3) { Q.inside = 0; Q.mat = MAT.soil; Q.id = -1; Q.ash = 0; Q.thick = 0; Q.tint = 0; Q.open = 1; Q.heat = 0; Q.water = A.clim.sea ?? NOWATER; Q.age = 1e5; return false; }
  const k = 0.85, wx = u + k * n3(x / (4.5 * c), y / (4.5 * c), 1.5) + 0.45 * k * n3(x / (1.6 * c), y / (1.6 * c), 2.5), wy = v + k * n3(x / (4.5 * c), y / (4.5 * c), 7.5) + 0.45 * k * n3(x / (1.6 * c), y / (1.6 * c), 8.5), q = Math.min(p.n - 1, Math.max(0, Math.round(wy))) * p.n + Math.min(p.n - 1, Math.max(0, Math.round(wx)));
  Q.mat = p.mat[q]!; Q.id = p.id[q]!; Q.dx = p.dx[q]!; Q.dy = p.dy[q]!; Q.age = p.age[q]!; const w = p.water[Math.round(v) * p.n + Math.round(u)]!; Q.water = w; Q.inside = sat(Math.min(u, v, p.n - 1 - u, p.n - 1 - v) / (p.n * 0.05)); return true;
}
/** Everything the map knows here. `full` also reads what only colour needs. */
export function read(A: SceneArgs, x: number, y: number, full: boolean): void {
  const p = A.p, c = p.size / p.n; Q.h = ground(A.gs, x, y); if (!names(A, x, y)) { const e = 60; Q.gx = (ground(A.gs, x + e, y) - ground(A.gs, x - e, y)) / (2 * e); Q.gy = (ground(A.gs, x, y + e) - ground(A.gs, x, y - e)) / (2 * e); Q.slope = Math.hypot(Q.gx, Q.gy); const v = fbm(x, y, 2, 900, 3, 0.6, 30); Q.veg = sat(A.clim.lush * smooth(A.clim.tree + 260, A.clim.tree - 260, Q.h + 260 * v + 400 * (Q.slope - 0.3)) * smooth(1.1, 0.55, Q.slope)); Q.snow = sat(smooth(A.clim.snow - 200, A.clim.snow + 260, Q.h + 300 * v) * smooth(1.15, 0.7, Q.slope)); return; }
  const u = (x + p.size / 2) / c - 0.5, v = (y + p.size / 2) / c - 0.5, n = p.n; Q.gx = (quad(p.h, n, n, u + 0.7, v) - quad(p.h, n, n, u - 0.7, v)) / (1.4 * c); Q.gy = (quad(p.h, n, n, u, v + 0.7) - quad(p.h, n, n, u, v - 0.7)) / (1.4 * c); Q.slope = Math.hypot(Q.gx, Q.gy); Q.ash = bil(p.ash, n, n, u, v); Q.thick = bil(p.thick, n, n, u, v); Q.veg = bil(p.veg, n, n, u, v); Q.snow = bil(p.snow, n, n, u, v);
  if (full) { Q.tint = bil(p.tint, n, n, u, v); Q.open = bil(p.open, n, n, u, v); Q.heat = bil(p.heat, n, n, u, v); }
}
/** Rills down a loose slope, branching finer; m. */
function rills(x: number, y: number, fp: number, l0: number, seed: number): number { let h = 0; const s = Q.slope; if (s < 0.08) return 0; const sx = -Q.gy / s, sy = Q.gx / s; for (let l = l0, k = 0; k < 3 && l > 2 * fp; l /= 2.6, k++) { const c = stripes([x, y, 0], [sx, sy, 0], l, seed + k * 7); h += 0.055 * l * Math.min(1, s * 1.5) * c * sat((l / fp - 2) / 2) * (k ? 0.7 : 1); } return h; }
/** Six-sided columns: a honeycomb with its centres pushed about, as cooling cracks leave it (mean about 6 neighbours). C: centre, distance to the wall, id. */
export const C = { x: 0, y: 0, edge: 0, id: 0 };
export function comb(x: number, y: number, d: number): void { const X = x / d, Y = y / (d * 0.866), j0 = Math.round(Y); let a = 1e9, b = 1e9, ax = 0, ay = 0, bx = 0, by = 0; for (let j = j0 - 1; j <= j0 + 1; j++) { const o = j & 1 ? 0.5 : 0, i0 = Math.round(X - o); for (let i = i0 - 1; i <= i0 + 1; i++) { const px = i + o + 0.42 * (rnd(i, j, 61) - 0.5) - X, py = (j + 0.42 * (rnd(i, j, 62) - 0.5) - Y) * 0.866, e = px * px + py * py; if (e < a) { b = a; bx = ax; by = ay; a = e; ax = px; ay = py; C.id = (i * 7919 + j * 104729) | 0; } else if (e < b) { b = e; bx = px; by = py; } } } C.x = x + ax * d; C.y = y + ay * d; C.edge = (b - a) / (2 * (Math.hypot(bx - ax, by - ay) || 1)) * d; }
let wet = 0, cutW = 0, stood = 0, laid = 0, dens = 0;
/** Share of the ground under trees: dense plants, in patches, not where the camera's clearing is. */
function wood(A: SceneArgs, x: number, y: number, fp: number): number { const f = Q.veg > 0.3 ? stand(smooth(0.3, 0.95, Q.veg), x, y, Q.slope, 503, fp) : 0; const c = A.clear ?? 14; return f * smooth(c, c * 1.6, Math.hypot(x - A.eye[0]!, y - A.eye[1]!)); }
export function heightAt(A: SceneArgs, x: number, y: number, fp: number): number {
  read(A, x, y, false); cutW = 0; stood = 0; laid = 0; dens = 0; const L = A.look, m = Q.mat, base = Q.h, deep = Q.water - base; wet = 0; if (deep > 1.5) { wet = deep; return Q.water; }
  let h = 0; const cs = A.p.size / A.p.n, wide = (l: number) => Math.min(l, 12 * cs), s = Q.slope, sn = 1 - 0.85 * smooth(0.25, 0.8, Q.snow), id = Q.id;
  if (m === MAT.lava) { const k = Math.min(1, 0.25 + Q.thick / 6), sm = Math.max(0, 1 - Q.ash / 1.2); if (rnd(id, 5, 77) < L.ropy) h += k * ropy(x, y, fp, id & 63, Q.dx, Q.dy); else { h += k * L.block * rubble(x / L.block, y / L.block, fp / L.block, id & 63, 1); if (fp < 20 && Q.thick > 8) { const a = x * Q.dx + y * Q.dy; h += 0.045 * Q.thick * Math.sin(a / (2.2 * Q.thick) * 6.28 / 2.2 + 6 * n3(x / (5 * Q.thick), y / (5 * Q.thick), id & 63)) * smooth(30, 5, fp); } } h *= sm; }
  else if (m === MAT.ash || m === MAT.scoria || m === MAT.pumice) { h += (0.35 + 0.5 * s) * fbm(x, y, 3, wide(26), 6, 0.5, fp) * 0.6 * wide(26) / 26; h += rills(x, y, fp, 17, 5) * smooth(0.12, 0.45, s) * smooth(4, 8, Math.log(1 + Q.age)); }
  else if (m === MAT.dome) { h += 2.2 * L.block * ridge(x / L.block, y / L.block, 5, 24, 7, 0.6, fp / L.block) + 1.2 * rubble(x / 4 / L.block, y / 4 / L.block, fp / 4 / L.block, 3, 1) * L.block; }
  else if (m === MAT.gravel || m === MAT.sand || m === MAT.mud) { h += 0.7 * wide(30) / 30 * fbm(x, y, 5, wide(30), 6, 0.5, fp) * (m === MAT.gravel ? 1 : 0.4); }
  else if (m === MAT.columns) { const d = L.grain ?? 0.45; if (fp > d) h += 0; else { comb(x, y, d); const e = C.edge, id = C.id, hc = ground(A.gs, C.x, C.y), st = d * (0.35 + 0.5 * rnd(id >> 6, 3, 3)), w = 1 - smooth(d * 0.5, d, fp); h += w * ((Math.floor(hc / st + rnd(id, 1, 1)) + 0.5 - rnd(id, 1, 1)) * st - base + 0.10 * d * (rnd(id, 2, 2) - 0.5) - 0.05 * d * Math.min(1, ((C.x - x) ** 2 + (C.y - y) ** 2) / (d * d * 0.2)) * (rnd(id, 4, 4) < 0.6 ? 1 : -1) - 0.12 * d * smooth(0.05 * d, 0.0, e) + 0.004 * fbm(x, y, 3, 0.07, 3, 0.6, fp)); } }
  else if (m === MAT.sulphur) h += (A.look.bed > 100 ? 1 : 0.06) * (1.3 * fbm(x, y, 5, A.look.bed > 100 ? 400 : 0.8, 6, 0.6, fp));
  else if (m === MAT.sinter) h += 0.10 * wide(6) / 6 * fbm(x, y, 5, wide(6), 6, 0.5, fp);
  else if (m === MAT.dike) { const k = smooth(0.2, 0.9, s); h += (0.6 + 5 * k) * wide(26) / 26 * (ridge(x, y, 5, wide(26), 7, 0.58, fp) - 0.5) + k * 1.1 * wide(5) / 5 * fbm(x, y, 8, wide(5), 5, 0.6, fp); }
  else if (m === MAT.granite) h += 0.8 * fbm(x, y, 5, 40, 6, 0.45, fp) + 0.5 * smooth(0.6, 1.2, s) * ridge(x, y, 2, 22, 5, 0.5, fp);
  else { h += 1.3 * wide(42) / 42 * (0.4 + Math.min(s, 0.9)) * fbm(x, y, 5, wide(42), 7, 0.45, 1.4 * fp); }
  cutW = smooth(0.62, 0.95, s) * (m === MAT.ash || m === MAT.scoria || m === MAT.granite || m === MAT.lava || m === MAT.dome ? 0.25 : 1) * (m === MAT.granite || m === MAT.columns || m === MAT.dike || m === MAT.sinter || m === MAT.ice || m === MAT.frost || m === MAT.mud || m === MAT.sulphur || m === MAT.gravel ? 0 : 1);
  if (m !== MAT.lava && m !== MAT.columns && m !== MAT.dike && m !== MAT.sulphur && m !== MAT.ice && m !== MAT.frost && m !== MAT.granite) { laid = (1 - cutW) * smooth(1.1, 0.7, s); if (laid > 0.01 && fp < 1.5) { floorAt(lay(A, s), x, y, s, 0, fp); h += laid * T0.h * sn; } }
  if (Q.veg > 0.1) { const f = wood(A, x, y, fp); if (f > 0.004) { dens = f; canopy(woodOf(L), x, y, f, fp); if (TR.kind) { h = Math.max(h, TR.h); stood = TR.kind; laid = 0; } } }
  if (deep > 0) { const e = smooth(0, 1.5, deep); if (base + h * (1 - e) < Q.water) { wet = Math.max(0.02, Q.water - base - h * (1 - e)); return Q.water; } }
  return base + (stood ? h : h * sn);
}
/** Clearance over the drawn ground, cut faces asked as solids. */
export function gapAt(A: SceneArgs, x: number, y: number, z: number, fp: number): number { const c = z - heightAt(A, x, y, fp); if (stood || wet > 0) return c; const g = cutW < 0.3 ? c : solidGap(rockOf(A.look), c, Q.slope, x, y, z, fp); if (dens > 0.004 && c > 0) { const t = treeGap(woodOf(A.look), x, y, c, dens, fp); if (t < g) return t; } return g; }
/** Living mats on wet silica by water temperature, K: none above 346 (white), then yellow, orange, rust, brown-green, and dry grey below 303. */
const BIO: [number, number[]][] = [[300, [0.47, 0.43, 0.37]], [306, [0.17, 0.135, 0.075]], [314, [0.13, 0.075, 0.035]], [322, [0.25, 0.10, 0.028]], [330, [0.44, 0.17, 0.032]], [338, [0.56, 0.34, 0.06]], [344, [0.52, 0.50, 0.22]], [348, [0.66, 0.66, 0.58]]];
function bio(T: number, o: number[]): void { let i = 0; while (i < BIO.length - 2 && T > BIO[i + 1]![0]) i++; const a = BIO[i]!, b = BIO[i + 1]!, t = sat((T - a[0]) / (b[0] - a[0])); for (let k = 0; k < 3; k++) o[k] = mix(a[1][k]!, b[1][k]!, t); }
const LEAF = [1, 1, 1];
/** Colour of a place met from above, `nz` how level it lies there; `closed`: how much of the sky plants and stones on it hide; `warm`: K, where it glows. */
export interface Paint { sent: number[]; closed: number; water: number; warm: number }
export function paintAt(A: SceneArgs, x: number, y: number, z: number, fp: number, nz: number, o: Paint): void {
    heightAt(A, x, y, fp); const water = wet, ld = laid, tree = stood; read(A, x, y, true); const seen = TR.seen, lt = TR.lit, fl = { ...T0 }; if (tree) leafTint(LEAF); o.warm = Q.heat; o.water = 0;
    if (water > 0) { // light from inside by depth, looked at from above
      const w = A.look.water, bc = [...A.look.col[Q.mat]!]; if (Q.mat === MAT.sinter && Q.heat > 280) bio(Q.heat, bc); for (let i = 0; i < 3; i++) { const T = Math.exp(-2 * w.clear[i]! * water); o.sent[i] = w.deep[i]! * (1 - T) + (bc[i]! * 0.8 + 0.02) * T * (1 - w.deep[i]!); } o.water = 1; o.closed = 0; o.warm = 0; return; }
    const L = A.look, m = Q.mat, s = Q.slope, tone = fbm(x, y, 5, 480, 9, 0.62, fp), fine = fbm(x, y, 15, 7, 7, 0.62, fp), v = 0.92 + 0.16 * tone + 0.16 * fine, al = o.sent, own = L.col[m]!; for (let i = 0; i < 3; i++) al[i] = own[i]!;
    const red = L.red, put = (c: number[], k: number) => { for (let i = 0; i < 3; i++) al[i] = mix(al[i]!, c[i]!, k); };
    if (m === MAT.lava) { const t = (rnd(Q.id, 9, 3) - 0.5) * 0.5; for (let i = 0; i < 3; i++) al[i]! *= 1 + t; put(red, 0.35 * smooth(0.1, 0.6, fbm(x, y, Q.id & 63, 40, 6, 0.6, fp) + 0.2 * rnd(Q.id, 2, 2)) * smooth(-1, 6, Math.log(1 + Q.age))); if (Q.ash > 0.05) put(L.col[MAT.ash]!, smooth(0.05, 0.9, Q.ash + 0.3 * fine)); }
    if (Q.tint > 0.01) put(red, sat(Q.tint * (0.9 + 0.8 * tone + 0.5 * fine)));
    const nzs = nz, steep = tree ? 0 : smooth(0.55, 0.95, Math.max(s * smooth(0.9, 0.75, nzs), Math.sqrt(1 / (nzs * nzs) - 1) * 0.8) + 0.12 * tone) * (m === MAT.ash || m === MAT.scoria ? 0.35 : m === MAT.lava || m === MAT.dome || m === MAT.granite || m === MAT.ice || m === MAT.frost || m === MAT.sinter || m === MAT.columns || m === MAT.dike || m === MAT.mud || m === MAT.sulphur || m === MAT.gravel ? 0 : 1);
    if (steep > 0) { const R = rockOf(L), w = strata(R, x, y, z); layerAt(w, L.bed, 5); const B = L.beds[Math.floor(rnd(layer.k, 1, 5) * L.beds.length)]!; layerAt(w, L.bed * 0.31, 6); const B2 = L.beds[Math.floor(rnd(layer.k, 2, 5) * L.beds.length)]!, far = smooth(L.bed * 0.45, L.bed * 0.1, fp); put([0, 1, 2].map(i => mix(B[i]!, B2[i]!, 0.4 * far)), steep * 0.9);
      faceOut(R, x, y, z, Math.max(fp, 0.02)); faceTone(R, x, y, z, fp, nz); for (let i = 0; i < 3; i++) al[i]! *= 1 + steep * (0.24 * F0.tone - 0.42 * F0.crack - 0.5 * F0.run); }
    if (m === MAT.granite) { // water runs down in dark living streaks; fresh scars are pale
      const sx = -Q.gy / (s + 1e-6), sy = Q.gx / (s + 1e-6), run = (x * sx + y * sy), dn = z, k = s > 0.15 ? 1.1 * fbm(run, dn * 0.07, 9, 60, 5, 0.65, fp) : 0, w = smooth(0.15, 0.95, k + 0.5 * tone) * smooth(0.25, 0.9, s); put([0.075, 0.072, 0.066], 0.62 * w); put([0.34, 0.31, 0.27], 0.6 * smooth(0.35, 0.8, fbm(x, y, 12, 260, 5, 0.6, fp))); put([0.12, 0.115, 0.085], 0.45 * smooth(0.35, 0.05, s)); }
    if (m === MAT.columns) { comb(x, y, L.grain ?? 0.45); const k = 0.75 + 0.55 * rnd(C.id, 8, 8); for (let i = 0; i < 3; i++) al[i]! *= k; const w = smooth(1.6, 0.2, z); for (let i = 0; i < 3; i++) al[i]! *= mix(1, 0.42, w); put([0.19, 0.18, 0.125], smooth(0.25, 0.7, fbm(x, y, 3, 1.4, 6, 0.65, fp) + 0.1) * smooth(1.8, 4.5, z) * 0.6); }
    if (m === MAT.sinter && Q.heat > 280) bio(Q.heat + 5 * fine + 4 * tone, al);
    else if (m === MAT.mud && Q.heat > 280) { put([0.15, 0.14, 0.125], 0.92); }
    else if (m === MAT.sinter || m === MAT.mud) { const k = smooth(0.0, 0.6, fine); put([0.45, 0.36, 0.24], 0.35 * k); }
    // plants: grass and moss low, trees where cover is dense
    if (ld > 0.01 && fp >= 1.5) { floorAt(lay(A, s), x, y, s, 0, fp); Object.assign(fl, T0); }
    if (Q.veg > 0.01) put([0, 1, 2].map(i => mix(L.grass[i]!, al[i]!, 0.35)), sat(Q.veg * 0.75) * smooth(0.6, 0.88, nzs) * (1 - 0.8 * steep) * (tree ? 0 : 1));     // litter and moss under the blades
    if (ld > 0.01) { const B = L.beds[1]!, st = ld * fl.stone; put(L.grass.map((c, i) => c * 1.3 * (1 + 0.5 * fl.leaf * fl.plant + [0.25, 0.05, 0][i]! * fine)), ld * fl.tuft * (1 - fl.stone) * 0.95); put(B.map((c, i) => mix(c * 1.35, own[i]!, m === MAT.soil ? 0.1 : 0.55) * (1 + 0.8 * fl.tone)), st); put(L.tree.map((c, i) => c * [4.4, 3.5, 3.6][i]! * (1 + 0.7 * fl.leaf)), ld * fl.plant); for (let i = 0; i < 3; i++) al[i]! *= 1 - ld * 0.5 * fl.crack; }
    if (tree) for (let i = 0; i < 3; i++) al[i] = L.tree[i]! * LEAF[i]! * (seen > 0 ? 1.5 : 1);
    for (let i = 0; i < 3; i++) al[i]! *= v;
    const sn = smooth(0.25, 0.62, Q.snow + 0.22 * fbm(x, y, 6, 60, 6, 0.6, fp) + 0.45 * (nzs - 0.8)); if (sn > 0) put(L.snow, sn);
    o.closed = 1 - (tree ? seen * (0.3 + 0.7 * lt) + (1 - seen) * 0.92 : ld > 0 ? 1 - ld * (1 - fl.occ) : 1);
}
