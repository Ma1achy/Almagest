// Open ground, built from what lies on it: stones sorted by size, shallow washes that carry sand, crusts, low plants. Down to a few millimetres.
// Whatever is finer than a pixel is returned as its mean share of the area, so the colour from far away is the average of the near one.
import { hash4, sat, shown, smooth } from '../planet-surfaces/core.ts';
import { flat } from './noise.ts';
import { COST } from './face.ts';

export interface Floor {
  /** Largest loose stone, m. */ stone: number; /** Share of the area under stones. */ cover: number; /** 0 river-worn, 1 fresh and sharp. */ sharp: number;
  /** Distance between shallow washes, m; 0 none. */ wash: number;
  /** Mud or silt that shrinks into plates: plate size, m; 0 none. */ plate?: number;
  /** Low shrubs: height, m, and share of the area they shade in the wetter places. */ shrub: number; shrubs: number;
  /** Tufts of grass, share of the area. */ tuft: number;
  /** Fine unevenness of the soil, rms height over length. */ rough: number;
  seed: number;
}
/** Shares of the top layer, 0..1 (stone over plant over sand over soil), a tone for each, and how much sky is hidden. */
export const top = { h: 0, stone: 0, tone: 0, plant: 0, leaf: 0, tuft: 0, sand: 0, crack: 0, occ: 1, wash: 0 };
const n2 = (x: number, y: number, s: number) => { COST.noise++; return flat(x, y, s); };
/** Wash network: 1 in the bed, falling to 0 on the ground between. The downhill way (gx, gy = rise per m) stretches it, so beds join downhill. */
export function wash(x: number, y: number, gx: number, gy: number, L: number, seed: number, fp: number): number {
  if (!(L > 0) || fp > L) return 0.18; const a = x / L, b = y / L, q = n2(a * 0.45, b * 0.45, seed + 1), u = a + 0.55 * n2(a * 0.9, b * 0.9, seed + 2), v = b + 0.55 * n2(a * 0.9 + 7, b * 0.9, seed + 3); void gx; void gy;
  const m = Math.abs(n2(u, v, seed + 4)), w = 0.30 + 0.14 * q, on = shown(L * 0.3, fp); return on * smooth(w, 0.05 * w, m) + (1 - on) * 0.18;
}
export function floorAt(F: Floor, x: number, y: number, gx: number, gy: number, fp: number): void {
  COST.floors++; const s = F.seed, o = top; o.stone = o.tone = o.plant = o.leaf = o.tuft = o.crack = 0; o.occ = 1; o.h = 0; let h = 0, tilt = Math.hypot(gx, gy);
  const w = o.wash = wash(x, y, gx, gy, F.wash, s, fp), patch = fp < 90 ? shown(3.1, fp) * 0.22 * n2(x / 3.1, y / 3.1, s + 7) + shown(11, fp) * 0.28 * n2(x / 11, y / 11, s + 8) + shown(41, fp) * 0.42 * n2(x / 41, y / 41, s + 9) + shown(170, fp) * 0.45 * n2(x / 170, y / 170, s + 10) : 0;
  h -= w * Math.min(0.08, 0.0012 * F.wash) * shown(F.wash * 0.3, fp); o.sand = sat(0.85 * w + 0.16 + 0.22 * patch);
  for (let l = 2.4, k = 0; k < 7 && l > 2 * fp; k++, l *= 0.4) h += shown(l, fp) * F.rough * l * 0.5 * n2(x / l, y / l, s + 20 + k) * (1 - 0.5 * w);
  if (F.plate && w < 0.9) { const on = shown(F.plate * 0.35, fp); if (on > 0) { const a = x + 0.10 * F.plate * n2(x / F.plate * 1.4, y / F.plate * 1.4, s + 30), b = y + 0.10 * F.plate * n2(x / F.plate * 1.4 + 5, y / F.plate * 1.4, s + 30), e = plates(a / F.plate, b / F.plate, s + 31) * F.plate, g = on * smooth(Math.max(0.035 * F.plate, fp), 0, e) * (1 - w); h -= g * 0.09 * F.plate; h += on * 0.03 * F.plate * smooth(0.3, 0, e / F.plate) * (1 - g); o.crack = g; } }
  // shrubs keep their distance and stand where a little more water comes: along the washes. Shapes fade in as they grow past two pixels; until then their share counts
  let green = 0; if (F.shrub > 0 && F.shrubs > 0) { const want = F.shrubs * sat(0.45 + 1.5 * w * (1 - w) * 2 + 0.5 * patch) * smooth(0.9, 0.45, tilt), on = smooth(0.40, 0.18, fp / F.shrub); if (on > 0) { bush(x, y, F.shrub * 1.55, F.shrub, want, fp, s + 40, false); h += on * bushH; green = on * o.plant; o.leaf *= on; o.occ = 1 - on * (1 - o.occ); } o.plant = green + (1 - on) * want; o.occ *= 1 - (1 - on) * 0.4 * want; }
  if (F.tuft > 0 && green < 0.5) { const want = F.tuft * sat(0.7 + 0.55 * patch) * smooth(0.95, 0.5, tilt) * (1 - 0.7 * w), on = smooth(0.06, 0.016, fp); if (on > 0) { const keep = o.plant, lf = o.leaf, oc = o.occ; o.occ = 1; bush(x, y, 0.19, 0.10, sat(want * (1 + 0.75 * n2(x / 0.62, y / 0.62, s + 57))), fp, s + 50, true); h += on * bushH; o.tuft = on * o.plant; o.occ = oc * (1 - on * 0.6 * (1 - o.occ)); o.plant = keep; o.leaf = lf; } o.tuft += (1 - on) * want; o.occ *= 1 - (1 - on) * 0.16 * want; }
  // stones: each size its own cells, area shared about evenly between sizes, the big ones rare; washes hold clean gravel, the ground between a tighter small pavement
  if (F.stone > 0 && F.cover > 0) { let left = 1, best = 0, mean = 0; const steep = smooth(0.25, 0.65, tilt), big = F.stone * (0.55 + 0.45 * steep), sharp = F.sharp * (1 - 0.85 * steep); for (let S = 3.2, k = 0; k < 10 && S > 0.003; k++, S *= 0.46) { const fits = smooth(1.45 * big, 0.62 * big, S); if (fits <= 0) continue; const c = sat(fits * F.cover * (S > 0.4 * big ? 0.05 + 0.02 * steep : S > 0.17 * big ? 0.13 : 0.30) * (1 - 0.35 * steep) * (1 + 0.65 * patch) * (S > 0.12 ? 1 - 0.5 * w : S > 0.02 ? 1 + 0.5 * w : 1 - 0.4 * w)), on = smooth(1.2, 5, S * 0.7 / fp); if (on < 1) { mean += left * c * (1 - on); o.occ *= 1 - 0.75 * c * (1 - on); } if (on > 0 && !(o.stone > 0 && best > S)) { const q = stoneAt(x, y, S, c, sharp, fp, s + 60 + k); if (q > 0) { const z = q * on; if (z > best) { best = z; o.tone = rockTone; o.stone = on; } } } left *= 1 - c; } if (best > 0) { h += best * (1 - 0.4 * steep); o.tuft *= 1 - o.stone; } o.stone = Math.max(o.stone, mean * (1 - o.stone)); if (best <= 0 && fp < 0.3 * F.stone) o.occ *= 1 - 0.28 * F.cover; }
  o.h = h;
}
let rockTone = 0, bushH = 0;
function stoneAt(x: number, y: number, S: number, share: number, sharp: number, fp: number, seed: number): number {
  COST.noise += 2; const gx = (0.8 * x - 0.6 * y) / S + 0.5 * flat(x / (6.7 * S), y / (6.7 * S), seed + 3), gy = (0.6 * x + 0.8 * y) / S + 0.5 * flat(x / (6.7 * S), y / (6.7 * S), seed + 4), i0 = Math.floor(gx - 0.5), j0 = Math.floor(gy - 0.5); let best = 0; const p = sat(share / 0.25);
  for (let j = j0; j < j0 + 2; j++) for (let i = i0; i < i0 + 2; i++) { COST.hash++; const h = hash4(i, j, 5, seed); if ((h & 1023) / 1024 > p) continue; const g = hash4(j, i, 9, seed), R = 0.27 + 0.2 * ((h >>> 10) & 255) / 255, cx = i + 0.5 + (0.5 - R) * 1.5 * (((h >>> 18) & 127) / 127 - 0.5), cy = j + 0.5 + (0.5 - R) * 1.5 * (((h >>> 25) & 127) / 127 - 0.5), a = (g & 255) / 255 * 6.2832, c = Math.cos(a), q = Math.sin(a), u = ((gx - cx) * c + (gy - cy) * q) / R, v = ((gy - cy) * c - (gx - cx) * q) / (R * (0.62 + 0.36 * ((g >>> 8) & 255) / 255)); if (u * u + v * v > 1.5) continue;
    // worn: an ellipsoid. sharp: cut by a few flat faces, top tilted
    const round = 1 - u * u - v * v; let z = round > 0 ? 0.62 * Math.sqrt(round) - 0.12 : -1; if (sharp > 0) { let e = 1e9; for (let m = 0; m < 5; m++) { const t = m * 1.2566 + 0.9 * ((g >>> (m * 3)) & 7) / 7, d = 0.74 + 0.24 * ((g >>> (m * 2 + 9)) & 7) / 7; e = Math.min(e, (d - u * Math.cos(t) - v * Math.sin(t)) * 1.9); } const t = 0.34 + 0.22 * ((g >>> 20) & 15) / 15 + 0.22 * u * (((g >>> 24) & 15) / 7.5 - 1) + 0.18 * v * (((g >>> 28) & 15) / 7.5 - 1); z = z * (1 - sharp) + sharp * Math.min(e, t); }
    z *= S * R; if (z > best) { best = z; rockTone = ((g >>> 12) & 255) / 255 - 0.5; if (fp < 0.09 * S) { z += S * 0.03 * flat(gx * 6, gy * 6, (h & 63) + seed); COST.noise++; best = Math.max(z, 1e-4); } } }
  return best;
}
/** Rounded low plants in cells of size D; sets top.plant, top.leaf and bushH. */
function bush(x: number, y: number, D: number, H: number, share: number, fp: number, seed: number, grass: boolean): void {
  // the cell grid is turned and bent, or rows would show from low down; bent gently, for a strong bend draws the plants out into walls
  COST.noise += 2; const wx = 0.62 * x + 0.7846 * y + 0.55 * D * flat(x / (6.3 * D), y / (6.3 * D), seed + 3), wy = 0.62 * y - 0.7846 * x + 0.55 * D * flat(x / (6.3 * D), y / (6.3 * D), seed + 4), gx = wx / D, gy = wy / D, i0 = Math.floor(gx - 0.5), j0 = Math.floor(gy - 0.5), p = sat(share / (grass ? 0.13 : 0.21)); top.plant = 0; bushH = 0; let near = 9;
  for (let j = j0; j < j0 + 2; j++) for (let i = i0; i < i0 + 2; i++) { COST.hash++; const h = hash4(i, j, 6, seed); if ((h & 1023) / 1024 > p) continue; const R = (grass ? 0.13 : 0.2) + (grass ? 0.19 : 0.24) * ((h >>> 10) & 255) / 255, cx = i + 0.5 + (0.5 - R) * (grass ? 1.9 : 1.4) * (((h >>> 18) & 127) / 127 - 0.5), cy = j + 0.5 + (0.5 - R) * (grass ? 1.9 : 1.4) * (((h >>> 25) & 127) / 127 - 0.5), X = gx - cx, Y = gy - cy, l = Math.hypot(X, Y) / R; near = Math.min(near, l); if (l > 1.4) continue;
    const an = Math.atan2(Y, X); let e = l; if (grass) e += (0.16 * Math.sin(an * 3 + (h & 31)) + 0.12 * Math.sin(an * 7 + (h & 63))) * l; else { COST.noise += 2; e += 0.2 * flat(gx * 3.6 / R * 0.4, gy * 3.6 / R * 0.4, seed + 1) + (fp < 0.05 * H ? 0.08 * flat(x / (0.11 * H), y / (0.11 * H), seed + 2) : 0.0); } if (e >= 1) continue;
    const z = H * (0.35 + 0.85 * R) * (grass ? 1 - 0.8 * e : (1 - e * e) ** 0.8); if (z > bushH) { bushH = z; top.plant = 1; top.leaf = ((h >>> 3) & 255) / 255 - 0.5 + 0.5 * (0.6 - e); top.occ = 0.75 + 0.25 * smooth(1, 0.2, e); } }
  if (!top.plant && near < 1.5) top.occ = Math.min(top.occ, 0.75 + 0.25 * smooth(1, 1.5, near));
}
/** Distance to the wall between two mud plates, in plates (flat cells, 3 x 3 hashes). */
function plates(x: number, y: number, seed: number): number { const ix = Math.floor(x), iy = Math.floor(y); let a = 9, b = 9, ax = 0, ay = 0, bx = 0, by = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { COST.hash++; const h = hash4(ix + i, iy + j, 3, seed), px = ix + i + 0.12 + 0.76 * (h & 0xffff) / 65536 - x, py = iy + j + 0.12 + 0.76 * (h >>> 16) / 65536 - y, d = px * px + py * py; if (d < a) { b = a; bx = ax; by = ay; a = d; ax = px; ay = py; } else if (d < b) { b = d; bx = px; by = py; } } return (b - a) / (2 * (Math.hypot(bx - ax, by - ay) || 1)); }
/** Most that floorAt can add, for ray bounds. */
export const floorMost = (F: Floor) => Math.max(F.stone * 0.45, F.shrub * 1.0, 0.16) + 0.15 + F.rough;
