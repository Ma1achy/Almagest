// Columns of lava that cooled from its faces: many-sided pillars standing side by side, cut across by joints at uneven heights.
// Widths are uneven and most have five to seven sides. A column ends where one of its cross joints let go, so tops are slightly domed or hollow (ball and socket).
// Its sides carry faint level bands a few centimetres high, left as the crack grew by steps; their size goes with the width of the column (Goehring and Morris 2008, abstract).
import { bit, hash, n2, n3 } from '../land-kinds/lib.ts'; import { facets } from './blocks.ts';

export interface Columns { seed: number; /** mean width, m */ width: number; /** 0 honeycomb .. 1 scattered */ uneven: number; /** mean height of a piece over the width */ piece: number; /** crack opening, m */ open: number; /** corners worn to, m */ worn: number; /** height the columns reach at a place, m */ reach(x: number, y: number): number }
interface Pillar { key: number; x: number; y: number; id: number; n: number; /** sides: facing and distance from the middle */ s: Float64Array; top: number; bow: number; /** cross joints from the top down: height and chip */ z: Float64Array }
const SIDES = 12, DEEP = 24, stores = new WeakMap<Columns, Pillar[]>();
const R3 = 0.8660254, px = (i: number, j: number, C: Columns) => i + (j & 1 ? 0.5 : 0) + C.uneven * (bit(hash(i, j, C.seed), 0) - 0.5), py = (i: number, j: number, C: Columns) => (j + C.uneven * (bit(hash(i, j, C.seed), 10) - 0.5)) * R3;
function pillar(C: Columns, i: number, j: number): Pillar {
  let T = stores.get(C); if (!T) stores.set(C, (T = [])); const key = i * 65536 + j, at = ((i & 63) << 6) | (j & 63); let P = T[at]; if (P && P.key === key) return P;
  const X = px(i, j, C), Y = py(i, j, C), w = C.width, id = hash(hash(i, j, C.seed), 1, 7); P = { key, x: X * w, y: Y * w, id, n: 0, s: new Float64Array(SIDES * 3), top: 0, bow: 0, z: new Float64Array(DEEP) };
  const N: [number, number, number, number][] = []; for (let b = -2; b < 3; b++) for (let a = -2; a < 3; a++) if (a || b) { const x = px(i + a, j + b, C) - X, y = py(i + a, j + b, C) - Y, d = Math.hypot(x, y); N.push([d, x / d, y / d, 0]); } N.sort((a, b) => a[0] - b[0]);
  for (let q = 0; q < SIDES; q++) { P.s[q * 3] = N[q]![1]; P.s[q * 3 + 1] = N[q]![2]; P.s[q * 3 + 2] = 0.5 * N[q]![0] * w; } P.n = SIDES;
  // pieces: cross joints at uneven heights, each column its own; the top is the highest joint under the reach
  const g = C.reach(P.x, P.y) + 0.9 * w * (bit(id, 0) - 0.5), h = C.piece * w, k0 = Math.floor(g / h), zj = (k: number) => (k + 0.8 * (bit(hash(k, id, 5), 0) - 0.5)) * h; let k = zj(k0) > g ? k0 - 1 : k0; P.top = zj(k); P.bow = 0.10 * (bit(id, 20) - 0.35); for (let q = 0; q < DEEP; q++) P.z[q] = zj(k - q); T[at] = P; return P;
}
export const PILLAR = { id: 0, /** m to the nearest side */ side: 9, /** m to the nearest cross joint, and which piece */ joint: 9, piece: 0, /** which side faces the point, 0..11 */ face: 0, top: 0, width: 1, x: 0, y: 0 };
/** Signed distance to the columns, m. */
export function columns(C: Columns, x: number, y: number, z: number, fp: number): number {
  const w = C.width, over = z - C.reach(x, y) - 1.1 * w; if (over > w) return 0.8 * over;
  const lean = 0.05 * w, X = x + lean * n2(z / (5 * w), y / (9 * w), C.seed + 3), Y = y + lean * n2(z / (5 * w), x / (9 * w) + 9, C.seed + 4), v = Y / w / R3, j0 = Math.round(v), u = X / w; let best = 9e9, bi = 0, bj = 0, near = 9e9;
  for (let b = -1; b < 2; b++) { const j = j0 + b, i0 = Math.round(u - (j & 1 ? 0.5 : 0)); for (let a = -1; a < 2; a++) { const dx = px(i0 + a, j, C) - u, dy = py(i0 + a, j, C) - Y / w, d = dx * dx + dy * dy; if (d < near) { near = d; bi = i0 + a; bj = j; } } }
  const one = (i: number, j: number, own: boolean) => {
    const P = pillar(C, i, j), qx = X - P.x, qy = Y - P.y; if (!own && Math.max(Math.hypot(qx, qy) - 0.85 * w, z - P.top - 0.1 * w) > best) return;
    let e = -9e9, f = 0, e2 = -9e9; for (let q = 0; q < P.n; q++) { const d = qx * P.s[q * 3]! + qy * P.s[q * 3 + 1]! - P.s[q * 3 + 2]!; if (d > e) { e2 = e; e = d; f = q; } else if (d > e2) e2 = d; }
    const cap = z - P.top - P.bow * (0.25 * w * w - qx * qx - qy * qy) / w, plain = Math.max(e, cap); if (plain > best) return; if (plain > 0.16 * w) { best = plain; PILLAR.id = P.id; return; }   // the detail is thinner than this
    let zj = 9, pc = 0; for (let q = 0; q < DEEP; q++) { const t = Math.abs(z - P.z[q]!); if (t < zj) zj = t; if (z < P.z[q]!) pc = q; else break; }
    const h1 = hash(P.id, pc, 9), chip = 0.10 + 1.3 * bit(h1, 0) ** 3, r = C.worn * (0.6 + 0.8 * bit(h1, 10)), R = C.worn * 1.6, m = Math.max(0, R - Math.abs(e - e2)) / R, t = zj / (0.05 * w);
    let side = e + 0.5 * C.open + 0.010 * w * (bit(h1, 20) - 0.5) + 0.25 * m * m * R + (0.10 + 0.25 * bit(h1, 3) ** 3) * r * Math.exp(-zj / (0.5 * r));         // pieces stand a little proud or back; side edges worn; a groove at each joint
    if (t < 2.5) side += (0.5 + n3(x / 0.09, y / 0.09, z / 0.09, C.seed + 5) * 0.35 + n3(x / 0.03, y / 0.03, z / 0.03, C.seed + 6) * 0.15) * chip * 0.055 * w * Math.exp(-t * t);   // chips along the joints
    const d = blunt(side, cap, r * (0.7 + (Math.abs(side - cap) < 3 * r ? 0.8 * Math.max(0, 0.5 + 0.6 * n3(x / 0.11, y / 0.11, z / 0.11, C.seed + 7)) : 0)));
    if (d < best) { best = d; PILLAR.id = P.id; PILLAR.side = -e; PILLAR.joint = zj; PILLAR.piece = h1; PILLAR.face = f; PILLAR.top = P.top; PILLAR.x = P.x; PILLAR.y = P.y; PILLAR.width = w; } };
  one(bi, bj, true); for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) if (a || b) one(bi + a, bj + b, false);
  let d = best; if (d < 0.03) { if (fp < 0.04) d += facets(x, y, z, 0.2, 0.07, C.seed + 20, 0.15); if (fp < 0.015) d += facets(x, y, z, 0.055, 0.05, C.seed + 21, 0.15); let l = 0.09, am = 0.0011; for (let q = 0; q < 3 && l > 3 * fp; q++, l *= 0.45, am *= 0.55) d += am * n3(x / l, y / l + 3 * q, z / l, C.seed + 22 + q); } return d * 0.8;
}
/** Largest of two, its corner rounded by r. */
const blunt = (a: number, b: number, r: number) => { const A = a + r, B = b + r; return Math.min(Math.max(A, B), 0) + Math.hypot(Math.max(A, 0), Math.max(B, 0)) - r; };
