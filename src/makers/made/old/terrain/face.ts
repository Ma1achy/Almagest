// @ts-nocheck
// The old makers' own text (cloud/buildings 18d744f11, photoreal/tools/objects/terrain/face.ts): only where it imports from is changed, and what it asked of files. Do not edit; ask it from outside.
// Rock and ice faces as solids. Everything is read at a point in space (x, y, z), in the coordinates of the beds, never from above:
// a face shows the same beds, joints and blocks from every side, and nothing can be drawn out down a wall.
// Lengths in metres. `out` is positive where rock stands proud. Used by all landform renderers through their adapters.
import { hash4, sat, shown, smooth } from '../planet-surfaces/core.ts';
import { flat, space } from '../../../land/terrain/noise';

export interface Rock {
  /** Thickness of a main bed. */ bed: number;
  /** Mean spacing of the upright joints. */ joint: number;
  /** 0 thin shaly beds that all weather back, 1 massive rock that breaks along few joints. */ massive: number;
  /** How far blocks stand in and out, share of the bed thickness. */ relief: number;
  /** Rise of the beds per metre east and north. */ dip?: readonly [number, number];
  /** Share of a wall that carries dark run-off streaks, 0 none (dry, fresh or icy faces). */ stain: number;
  /** Bearing of the first joint set, rad. */ strike?: number;
  seed: number;
}
/** Work done, in noise and hash reads, for the cost table. */
export const COST = { noise: 0, hash: 0, faces: 0, floors: 0, trees: 0 };
const n3 = (x: number, y: number, z: number, s: number) => { COST.noise++; return z === 0.5 ? flat(x, y, s) : space(x, y, z, s); };
const h01 = (a: number, b: number, c: number, s: number) => { COST.hash++; return (hash4(a, b, c, s) >>> 9 & 0xffff) / 65536; };

/** Height in the pile of beds: along the dip, with the gentle unevenness real beds have. */
export function strata(R: Rock, x: number, y: number, z: number): number { return z - (R.dip ? x * R.dip[0] + y * R.dip[1] : 0) + 0.32 * R.bed * n3(x / (22 * R.bed), y / (22 * R.bed), 0.5, R.seed + 1); }
/** Which bed holds a strata height, its share of the way up, its thickness. Thicknesses vary three to one. */
export const layer = { k: 0, f: 0, t: 1 };
export function layerAt(w: number, L: number, seed: number): void {
  const u = w / L, i = Math.floor(u), e = (k: number) => k + 0.72 * (h01(k, 1, 7, seed) - 0.5); let a = e(i), b = e(i + 1), k = i; if (u < a) { b = a; a = e(--k); } else if (u >= b) { a = b; b = e(++k + 1); }
  layer.k = k; layer.f = (u - a) / (b - a); layer.t = (b - a) * L;
}
/** One block between open joints inside bed k: id, distance to the nearest open joint in spacings, and how wide that joint gapes. Beds of one packet share their
 *  joints, so cracks run through several beds; about half of all joints are shut, so blocks are of many widths and nothing looks laid by a mason. */
const block = { a: 0, b: 0, edge: 0, gape: 0 };
function cut(q: number, m: number, id: number, seed: number): number {
  let i = Math.floor(q); const at = (n: number) => n + 0.7 * (h01(n, m, id, seed) - 0.5), shut = (n: number) => h01(n, m, id + 20, seed) < 0.46; if (q < at(i)) i--; else if (q >= at(i + 1)) i++;
  let a = i, b = i + 1; for (let k = 0; k < 3 && shut(a); k++) a--; for (let k = 0; k < 3 && shut(b); k++) b++; const da = q - at(a), db = at(b) - q, e = Math.min(da, db); if (e < block.edge) { block.edge = e; block.gape = h01(da < db ? a : b, m, id + 40, seed); } return a;
}
function blockAt(x: number, y: number, z: number, k: number, J: number, th: number, seed: number): void {
  const c = Math.cos(th), s = Math.sin(th), g = Math.floor(k / 5), m = h01(k, 5, 1, seed) < 0.3 ? k + 1000 : g, w = 0.2 * n3(x / (1.7 * J), y / (1.7 * J), z / (2.6 * J), seed + 7), u = (x * c + y * s) / J + w + 9.7 * h01(m, 2, 3, seed), v = (y * c - x * s) / (1.45 * J) - w + 9.7 * h01(m, 4, 3, seed);
  block.edge = 9; block.a = cut(u, m, 11, seed); block.b = cut(v, m, 12, seed);
}
/** Everything known of a point on a face. crack 0..1 open joint or parting; tone and pale: a bed's own shade; run: dark water streak; ledge 0..1 near the top of a hard bed. */
export const face = { out: 0, crack: 0, tone: 0, pale: 0, run: 0, ledge: 0, bed: 0 };
/** Offset of the face at a point, with detail down to `fp` metres. */
export function faceOut(R: Rock, x: number, y: number, z: number, fp: number): number {
  COST.faces++; const w = strata(R, x, y, z), s = R.seed, th = (R.strike ?? 0.5); let o = 0, crack = 0;
  for (let L = R.bed, J = R.joint, q = 0; q < 4; q++, L *= 0.3, J *= 0.34) {
    const on = shown(L * 0.75, fp); if (L < 2.6 * fp) break; layerAt(w, L, s + 31 * q); const k = layer.k, f = layer.f, t = layer.t, hard = h01(k, 9, q, s), r = Math.max(0.07, 1.2 * fp / t), lip = smooth(0, r, f) * smooth(0, r, 1 - f);
    if (q === 0) { face.bed = k; face.ledge = smooth(0.55, 1, f) * hard; } if (on <= 0) continue;
    // hard beds stand out, soft ones lie back; the parting between two beds is a groove
    const amp = R.relief * t * (q ? 0.62 : 1); const part = h01(f < 0.5 ? k : k + 1, 21, q, s) * (1 - 0.6 * R.massive); o += on * amp * ((hard - 0.5) * (1.15 - 0.7 * R.massive) * lip - 0.26 * part * (1 - lip)); crack = Math.max(crack, on * (1 - lip) * 0.8 * part * part);
    if (hard > 0.22 + 0.13 * q) { blockAt(x, y, w, k, J, th, s + 17 * q); const e = block.edge * J, g = smooth(0, Math.max((0.015 + 0.06 * block.gape * block.gape) * J, 1.3 * fp), e), lost = h01(block.a, block.b, h01(k, 6, 2, s) < 0.55 ? Math.floor(k / 3) : k, s + 3 + q); o += on * amp * (0.95 * (lost - 0.5) * g - (lost < 0.14 ? 0.75 * g : 0) - (0.12 + 0.4 * block.gape) * (1 - g)); crack = Math.max(crack, on * (1 - g) * (0.35 + 0.65 * block.gape)); }
  }
  // grain of the broken surface: ridged, a little flatter than wide
  for (let l = Math.min(R.joint * 0.7, 9), a = 0.075; l > 2 * fp && l > 0.004; l *= 0.43, a *= 1.02) { const v = n3(x / l, y / l, w * 1.55 / l, s + 60 + Math.round(l * 97)); o += shown(l, fp) * a * l * R.relief * 1.5 * (0.7 - Math.abs(v)); }
  face.out = o; face.crack = crack; return o;
}
/** Colour side of a face, as shares: call after faceOut at the same point. up: rise of the surface normal, 1 flat. */
export function faceTone(R: Rock, x: number, y: number, z: number, fp: number, up: number): void {
  const w = strata(R, x, y, z), s = R.seed; let t = 0, p = 0;
  for (let L = R.bed, a = 0.5, q = 0; q < 4; q++, L *= 0.3, a *= 0.72) { const on = shown(L, fp); if (on <= 0) break; layerAt(w, L, s + 31 * q); t += on * a * (h01(layer.k, 9, q, s) - 0.5) * 2; p += on * a * (h01(layer.k, 13, q, s) - 0.5) * 2; }
  t += 0.35 * shown(6, fp) * n3(x / 6, y / 6, z / 6, s + 71) + 0.22 * shown(0.9, fp) * n3(x / 0.9, y / 0.9, z / 0.9, s + 72) + 0.16 * shown(0.07, fp) * n3(x / 0.07, y / 0.07, z / 0.07, s + 73);
  // water comes over the lip only where the ground above gathers it: few narrow streaks, darkest under the lip, gone within a few beds
  let run = 0; if (R.stain > 0 && up < 0.5) { const g = 14 * R.bed, i = (w / (3.4 * R.bed)) - Math.floor(w / (3.4 * R.bed)), where = n3(x / g, y / g, 0.5, s + 74), c = n3(x / (0.55 * R.bed), y / (0.55 * R.bed), z / (11 * R.bed), s + 75) + 0.5 * shown(0.16 * R.bed, fp) * n3(x / (0.16 * R.bed), y / (0.16 * R.bed), z / (5 * R.bed), s + 76); run = R.stain * smooth(1.35 - R.stain, 2.3 - R.stain, c + 0.7 * where) * (0.25 + 0.75 * i) * smooth(0.5, 0.25, up); }
  face.tone = t; face.pale = p; face.run = sat(run);
}
/** Lights a face: n is the normal of the shape at large and is tilted by the solid's own gradient, taken in space, so detail on a wall is as sharp as on a floor.
 *  coarse: footprint of the detail that n already holds, or 0 when it holds none. */
export function faceNormal(R: Rock, x: number, y: number, z: number, fp: number, n: [number, number, number], coarse = 0, k = 1): void {
  const e = Math.max(0.7 * fp, 0.002), f = (a: number, b: number, c: number) => (coarse > 0 ? -faceOut(R, a, b, c, coarse) : 0) + faceOut(R, a, b, c, fp), o = f(x, y, z), cr = face.crack, bd = face.bed, le = face.ledge, gx = (f(x + e, y, z) - o) / e, gy = (f(x, y + e, z) - o) / e, gz = (f(x, y, z + e) - o) / e, d = gx * n[0] + gy * n[1] + gz * n[2];
  const lim = (g: number) => g / (1 + 0.45 * Math.abs(g)), a = n[0] - k * lim(gx - d * n[0]), b = n[1] - k * lim(gy - d * n[1]), c = n[2] - k * lim(gz - d * n[2]), l = Math.hypot(a, b, c) || 1; n[0] = a / l; n[1] = b / l; n[2] = c / l; face.out = o; face.crack = cr; face.bed = bd; face.ledge = le;
}
/** Clearance of a point over a height map whose steep parts are solid rock: `c` is the plain clearance (z less height), `slope` the map's own slope there.
 *  The face is tested where the ray is, so ledges, blocks and small overhangs are true shapes and cost one read of the face, only close to it. */
export function solidGap(R: Rock, c: number, slope: number, x: number, y: number, z: number, fp: number): number {
  const s = Math.min(slope, 4) * smooth(0.62, 1.1, slope); if (s <= 0 || Math.abs(c) > s * faceMost(R)) return c > 0 ? Math.max(c - s * faceMost(R), 0.25 * c) : c; if (R.bed * 0.75 < 2 * fp) return c;      // beds finer than a pixel change no shape
  const o = faceOut(R, x, y, z, fp); return c - s * (o > 0 ? 0.35 * o : o);      // rock breaks back from the slope more than it stands out: this keeps blocks from hanging free above a crest
}
/** Most that faceOut can reach, for ray bounds. */
export const faceMost = (R: Rock) => 2.2 * R.relief * R.bed + 0.6;
