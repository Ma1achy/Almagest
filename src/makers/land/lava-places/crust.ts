import { type Cooling, type Glow, crustOf, glow, skinT } from '../planet-lava/thermal.ts';
import { CELL_SAMPLE, cell2, fbm, mix, noise3D, rnd, sat, smooth } from '../planet-lava/fast.ts';
import { type LakeMap } from './lake.ts';
import { LIGHT_WORDS, type Lights } from '../planet-lava/trace.ts';

export const CRUST_SAMPLE = { age: 1e5, id: -1, pu: 0, pv: 0, inside: -1, edge: 1e9 };
export function plateAt(m: LakeMap, x: number, y: number): void {
  const c = m.size / m.n, wx = x + 0.55 * c * noise3D(x / (1.7 * c), y / (1.7 * c), 3.3) + 0.22 * c * noise3D(x / (0.5 * c), y / (0.5 * c), 1.3), wy = y + 0.55 * c * noise3D(x / (1.7 * c), y / (1.7 * c), 9.3) + 0.22 * c * noise3D(x / (0.5 * c), y / (0.5 * c), 6.3), u = (wx + m.size / 2) / c - 0.5, v = (wy + m.size / 2) / c - 0.5;
  const i0 = Math.min(Math.max(Math.floor(u), 0), m.n - 2), j0 = Math.min(Math.max(Math.floor(v), 0), m.n - 2), f = u - i0, g = v - j0, qn = (g > 0.5 ? j0 + 1 : j0) * m.n + (f > 0.5 ? i0 + 1 : i0); CRUST_SAMPLE.id = m.id[qn]!; CRUST_SAMPLE.edge = 1e9; if (CRUST_SAMPLE.id < 0) { CRUST_SAMPLE.age = 1e5; return; }
  let s = 0, a = 0; for (let e = 0; e < 4; e++) { const q = (j0 + (e >> 1)) * m.n + i0 + (e & 1), w = (e & 1 ? f : 1 - f) * (e >> 1 ? g : 1 - g); if (m.id[q] === CRUST_SAMPLE.id) { s += w; a += w * Math.log(m.age[q]!); } else { const d = (e & 1 ? 1 - f : f), h = (e >> 1 ? 1 - g : g); CRUST_SAMPLE.edge = Math.min(CRUST_SAMPLE.edge, Math.hypot(d, h) * c); } }
  CRUST_SAMPLE.age = Math.exp(a / (s || 1)); const o = m.pu[qn]!, p = m.pv[qn]!, ox = wx - ((qn % m.n + 0.5) * c - m.size / 2), oy = wy - ((((qn / m.n) | 0) + 0.5) * c - m.size / 2); CRUST_SAMPLE.pu = o + ox; CRUST_SAMPLE.pv = p + oy;
}
/** Relief of the crust, m: folds along the seam it was born at, sagging pans, broken edges. */
export function relief(m: LakeMap, x: number, y: number, fp: number, speed: number): number {
  plateAt(m, x, y); if (CRUST_SAMPLE.id < 0) return 0; const a = CRUST_SAMPLE.age, old = smooth(5, 90, a), id = CRUST_SAMPLE.id * 7.7, dist = a * speed; let h = 0;
  if (fp < 1.4) { const ph = dist * 2 * Math.PI / 1.9 + 2.2 * noise3D(CRUST_SAMPLE.pu / 3.5, CRUST_SAMPLE.pv / 3.5, id) + 0.9 * noise3D(CRUST_SAMPLE.pu / 0.9, CRUST_SAMPLE.pv / 0.9, id); h += old * 0.055 * smooth(1.4, 0.3, fp) * Math.sin(ph) * sat(0.6 + 1.2 * noise3D(CRUST_SAMPLE.pu / 9, CRUST_SAMPLE.pv / 9, id + 4)); }
  h += old * 0.16 * fbm(CRUST_SAMPLE.pu, CRUST_SAMPLE.pv, id, 7, 7, 0.52, fp) + 0.02 * old * fbm(CRUST_SAMPLE.pu, CRUST_SAMPLE.pv, id + 9, 0.3, 4, 0.6, fp);
  if (CRUST_SAMPLE.edge < m.size / m.n) h += 0.10 * old * sat(1 - CRUST_SAMPLE.edge / (m.size / m.n)) * sat(0.5 + 1.5 * noise3D(x / 2, y / 2, id)); return h;
}
/** Skin temperature (K) with uneven thickness, and hot cracks; `out[0]` crust, `out[1]` crack, `out[2]` share of crack. */
export function heatAt(m: LakeMap, c: Cooling, x: number, y: number, fp: number, out: number[]): void {
  plateAt(m, x, y); if (CRUST_SAMPLE.id < 0) { out[0] = 600; out[1] = 600; out[2] = 0; return; } const id = CRUST_SAMPLE.id * 7.7, u = CRUST_SAMPLE.pu, v = CRUST_SAMPLE.pv, a = CRUST_SAMPLE.age, thin = Math.exp(1.0 * fbm(u, v, id, 9, 6, 0.6, fp) + 0.55 * noise3D(a * 0.16 + 3 * noise3D(u / 9, v / 9, id), id, 2.2)); out[0] = skinT(c, a * thin); out[2] = 0; out[1] = out[0]!;
  let share = 0, hot = 60; for (const [S, w, p] of [[17, 0.16, 0.34], [4.2, 0.05, 0.2]] as [number, number, number][]) { if (fp > S * 0.5) continue; const j = 0.10 * S * fbm(u, v, id + S, S * 0.6, 5, 0.6, fp); cell2((u + j) / S, (v - j) / S, (CRUST_SAMPLE.id | 0) + (S | 0)); const e = CELL_SAMPLE.edge * S, op = (((CELL_SAMPLE.id >>> 5) & 255) / 255 < p ? 1 : 0) * smooth(-0.25, 0.35, noise3D(u / (S * 0.8), v / (S * 0.8), id + 3)), ww = w * (0.3 + 1.2 * rnd(CELL_SAMPLE.id | 0, 1, 2)) * op; if (ww > 0) { const q = sat((ww + fp * 0.5 - e) / Math.max(fp, 0.25 * ww)) * Math.min(1, ww / Math.max(fp, 1e-3) + (fp < ww ? 1 : 0)); if (q > share) { share = q; hot = 6 + 90 * rnd(CELL_SAMPLE.id | 0, 3, 3); } } }
  if (share > 0 && a > 25) { out[1] = skinT(c, Math.min(hot, a)); out[2] = share; }
}
export { crustOf, mix };
export function lakeLights(m: LakeMap, c: Cooling, g: Glow, level: number, N = 11): Lights {
  const L: number[] = [], b = Math.floor(m.n / N), cell = m.size / m.n; for (let J = 0; J < N; J++) for (let I = 0; I < N; I++) { const s = [0, 0, 0], h = [0, 0, 0]; let k = 0, X = 0, Y = 0, w = 0; for (let j = J * b; j < (J + 1) * b; j++) for (let i = I * b; i < (I + 1) * b; i++) { const q = j * m.n + i; if (m.id[q]! < 0) continue; k++; const o = [0, 0, 0]; glow(g, skinT(c, m.age[q]!), o); h[0] = o[0]!; for (let e = 0; e < 3; e++) s[e]! += o[e]!; X += ((i + 0.5) * cell - m.size / 2) * o[0]!; Y += ((j + 0.5) * cell - m.size / 2) * o[0]!; w += o[0]!; } if (k * 4 < b * b * 0.2 || w <= 0) continue; const A = cell * cell; L.push(X / w, Y / w, level, 0, 0, 1, s[0]! * A, s[1]! * A, s[2]! * A, k * A); } return Float32Array.from(L);
}
void LIGHT_WORDS;
