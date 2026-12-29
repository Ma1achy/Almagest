// A lava lake in a terraced pit: from the rim, and close over the crust.
import { type Cooling, type Glow, glow } from '../planet-lava/thermal.ts';
import { fbm, mix, n3, rnd, ridge, sat, smooth, worley } from '../planet-lava/fast.ts';
import { type LakeMap, type LakeSpec, shoreAt } from './lake.ts';
import { K, heatAt, relief } from './crust.ts';
import { type Grid, type Vol, ground } from '../planet-lava/trace.ts';

export interface LakeArgs { spec: LakeSpec; lake: LakeMap; cool: Cooling; glow: Glow; gs: Grid[] }
export const LEVEL = -132;
/** Pit profile: height above the lake at distance d outside the shore. */
function profile(d: number, x: number, y: number): number {
  const a = Math.atan2(y, x), w = d + 9 * n3(Math.cos(a) * 3, Math.sin(a) * 3, d / 60) + 3.5 * fbm(x, y, 7.7, 26, 5, 0.55, 0.6), k1 = 26 + 12 * n3(Math.cos(a) * 1.6, Math.sin(a) * 1.6, 4), k2 = k1 + 48 + 20 * n3(Math.cos(a) * 1.4 + 5, Math.sin(a) * 1.4, 8);
  const lip = 3.2 * smooth(0, 1.4, d) * (1 + 0.35 * n3(x / 5, y / 5, 2)) - 1.6 * smooth(3, 12, d), bench = 2.5 * smooth(8, k1, w), w1 = 44 * smooth(k1 - 2, k1 + 9, w) + 7 * smooth(k1 - 14, k1, w), t1 = 4 * smooth(k1 + 10, k2, w), w2 = 70 * smooth(k2 - 1, k2 + 15, w) + 9 * smooth(k2 - 18, k2, w), top = -0.03 * Math.max(0, w - k2 - 30);
  let h = lip + bench + w1 + t1 + w2 + top; const steep = smooth(k1 - 3, k1 + 2, w) * smooth(k1 + 14, k1 + 8, w) + smooth(k2 - 3, k2 + 3, w) * smooth(k2 + 22, k2 + 14, w);
  // the walls are cut through old flows: ledges a few metres thick
  const T = 6.5 + 2 * n3(x / 90, y / 90, 3), q = (h + 2.2 * n3(x / 30, y / 30, 6)) / T, f = q - Math.floor(q); h += steep * T * (smooth(0.35, 0.72, f) - f) * 1.1; return h;
}
export function bake(a: { spec: LakeSpec; g: Grid; outer: boolean }, j0: number, j1: number): void {
  const { g, spec } = a, c = g.size / g.n; for (let j = j0; j < j1; j++) for (let i = 0; i < g.n; i++) { const x = g.cx + (i + 0.5) * c - g.size / 2, y = g.cy + (j + 0.5) * c - g.size / 2, r = Math.hypot(x, y); let h: number;
    const far = -0.035 * Math.max(0, r - 230) * smooth(9000, 0, r) + 6 * fbm(x, y, 1.1, 340, a.outer ? 4 : 7, 0.52, c) * smooth(150, 330, r) + 3.0 * ridge(x, y, 5, 70, 5, 0.55, c) * smooth(140, 260, r) + (a.outer ? 160 * fbm(x, y, 4, 9000, 5, 0.5, c) * smooth(1500, 7000, r) : 0);
    const d = -shoreAt(spec, x, y); h = d <= 0 ? LEVEL - 0.6 : LEVEL + profile(d, x, y) + far; g.h[j * g.n + i] = h; }
}
const H3 = [0, 0, 0];
export interface LakeScene { height(x: number, y: number, fp: number): number; /** Colour, light it sends out by its heat, share of a mirror's. */ stuff(x: number, y: number, z: number, nz: number, fp: number, al: number[], out: number[]): number }
/** `make` of the old picture maker, without its light: that is the engine's. */
export function lakeScene(A: LakeArgs): LakeScene {
  const { lake, spec, gs } = A, shoreCell = lake.size / lake.n, half = lake.size / 2;
  const inside = (x: number, y: number) => { if (Math.abs(x) > half - 2 || Math.abs(y) > half - 2) return -9; const u = (x + half) / shoreCell - 0.5, v = (y + half) / shoreCell - 0.5, i = u | 0, j = v | 0, f = u - i, g = v - j, q = j * lake.n + i, S = lake.shore; return (S[q]! * (1 - f) + S[q + 1]! * f) * (1 - g) + (S[q + lake.n]! * (1 - f) + S[q + lake.n + 1]! * f) * g; };
  const height = (x: number, y: number, fp: number) => {
    const s = inside(x, y); if (s > 0.15) return LEVEL + (fp < 2 ? relief(lake, x, y, fp, spec.speed) : 0);
    let h = ground(gs, x, y); if (s > -0.6 && s <= 0.15) h = Math.max(LEVEL, mix(LEVEL, h, smooth(0.15, -0.6, s))); if (fp < 3) h += 0.55 * fbm(x, y, h * 0.3, 3.2, 7, 0.55, fp) + 0.3 * ridge(x, y, h * 0.4, 1.3, 4, 0.5, fp); return h; };
  const stuff = (x: number, y: number, z: number, nz: number, fp: number, al: number[], o: number[]): number => {
    const s = inside(x, y); let gloss = 0;
    if (s > 0.1) {
      heatAt(lake, A.cool, x, y, fp, H3); const f = H3[2]!; glow(A.glow, H3[0]!, o, 1 - f); if (f > 0) glow(A.glow, H3[1]!, o, f);
      const old2 = smooth(20, 200, K.age), t = 0.045 + 0.03 * rnd(K.id, 3, 3) + 0.03 * old2 * sat(0.5 + n3(K.pu / 2.5, K.pv / 2.5, K.id)); al[0] = t * 1.02; al[1] = t; al[2] = t * 0.97; gloss = mix(0.9, 0.5, old2);
    } else { // walls and floor: grey flows, red cinder bands, pale sulphur where gas leaks
      const band = n3(x / 120, y / 120, z / 5.5), red = smooth(0.12, 0.42, band) * 0.8, pale = smooth(0.25, 0.6, fbm(x, y, z, 28, 5, 0.6, fp)) * smooth(0.9, 0.3, nz) * 0.6 + smooth(0.32, 0.65, fbm(x, y, z + 40, 17, 5, 0.6, fp)) * 0.5, v = 0.75 + 0.7 * sat(0.5 + fbm(x, y, z, 9, 6, 0.6, fp));
      [0.075, 0.072, 0.07].forEach((q, i) => { let c = mix(q, [0.13, 0.066, 0.045][i]!, red); c = mix(c, [0.30, 0.265, 0.17][i]!, pale); al[i] = c * v; }); if (s > -14) { const k = smooth(-14, -2, s); for (let i = 0; i < 3; i++) al[i] = mix(al[i]!, 0.045, k); gloss = 0.35 * k; }
    }
    return gloss;
  };
  return { height, stuff };
}
/** Gas from the lake: rises, leans with the wind, breaks into billows; thicker over the spattering shore. Extinction per metre. */
export function gas(a: { v: Vol; spec: LakeSpec; t: number; k: number }, k0: number, k1: number): void {
  const { v, spec } = a, R = spec.size * 0.42, wind = [0.55, 0.22]; for (let k = k0; k < k1; k++) for (let j = 0; j < v.ny; j++) for (let i = 0; i < v.nx; i++) {
    const x = v.x0 + (i + 0.5) * v.dx, y = v.y0 + (j + 0.5) * v.dx, z = v.z0 + (k + 0.5) * v.dz, h = z - LEVEL; if (h < 0) { v.rho[(k * v.ny + j) * v.nx + i] = 0; continue; } const lean = Math.max(0, h - 60) ** 1.25 * 0.22, X = x - wind[0]! * lean, Y = y - wind[1]! * lean, up = a.t * 5.5;
    const wx = X + 26 * n3(X / 70, Y / 70, (h - up) / 80), wy = Y + 26 * n3(X / 70 + 9, Y / 70, (h - up) / 80), r = Math.hypot(wx, wy) / (R * (0.75 + h / 420)), core = Math.exp(-2.1 * r * r), n = (0.9 * fbm(wx, wy, (h - up) * 0.75, 62, 5, 0.6, v.dx) + 0.55 * (0.55 - worley(wx / 44, wy / 44, (h - up) / 58, 2))), n2 = fbm(wx + 300, wy, (h - up) * 0.6, 150, 3, 0.5, v.dx);
    v.rho[(k * v.ny + j) * v.nx + i] = a.k * (core * 1.9 * smooth(-0.12, 0.62, n + 0.8 * n2) ** 1.5 * smooth(0, 10, h) * (1 + 1.2 * Math.exp(-h / 40)) / (1 + h / 260) + 0.035 * Math.exp(-h / 110));
  }
}
