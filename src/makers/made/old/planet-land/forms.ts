// @ts-nocheck
// The old makers' own text (cloud/buildings 18d744f11, photoreal/tools/objects/planet-land/forms.ts): only where it imports from is changed, and what it asked of files. Do not edit; ask it from outside.
// Forms that need a cause of their own: wind-cut hulls of soft rock (yardangs), and volcanoes in chains.
import { type V3, Rand, clamp, cross, dot, hash4, len, mad, mix, sat, scale, smooth, unit } from '../planet-surfaces/core.ts';
import { type World, earthHeight, plateAt, tect } from '../planet-surfaces/worlds.ts';
import { flat } from '../../../land/terrain/noise';

// ---- yardangs
export const hull = { h: 0, foot: 0 };
/** Height of hulls left by the wind, X with the wind. W: usual width, m. Bodies are blunt to windward and drawn out to leeward, 2.4 to 5 times as long
 *  as wide (3.5 in the Lut, 3.56 in the Qaidam, 4 the drawn-out end state: SEARCH); spacing goes with width, height with its root (Pelletier et al. 2018, SEARCH). */
export function yardangs(X: number, Y: number, W: number, s: number): void {
  const wx = X + 0.5 * W * flat(X / (9 * W), Y / (6 * W), s + 1), wy = Y + 0.35 * W * flat(X / (7 * W), Y / (3 * W), s + 2), Lx = 5.4 * W, Ly = 1.75 * W, j0 = Math.floor(wy / Ly); let best = 0, near = 9;
  for (let j = j0 - 1; j <= j0 + 1; j++) {
    const off = (hash4(j, 7, 1, s) & 1023) / 1023, x = wx / Lx + off, i0 = Math.floor(x);
    for (let i = i0 - 1; i <= i0 + 1; i++) {
      const g = hash4(i, j, 2, s), u = (g & 255) / 255, v = ((g >>> 8) & 255) / 255, q = ((g >>> 16) & 255) / 255, r = (g >>> 24) / 255; if (r < 0.12) continue;
      const w = W * (0.45 + 1.0 * u * u + 0.15 * v), l = Math.min(w * (2.4 + 2.6 * q), Lx * 1.25), a = ((x - i - 0.5 - 0.35 * (v - 0.5)) * Lx) / l + 0.5, b = wy - (j + 0.5 + 0.45 * (q - 0.5)) * Ly; if (a <= -0.05 || a >= 1.05) continue;
      const A = clamp(a, 0, 1), half = 0.5 * w * (A < 0.2 ? Math.sqrt(1 - ((0.2 - A) / 0.2) ** 2) : (1 - (A - 0.2) / 0.8) ** 0.75), d = half - Math.abs(b) * (1 + 0.1 * flat(X / (0.5 * w), Y / (0.4 * w), s + 3)); near = Math.min(near, -d / W); if (d <= 0) continue;
      const H = 1.75 * Math.sqrt(w) * (0.7 + 0.6 * v) * (A < 0.12 ? smooth(-0.04, 0.12, A) : 1 - 0.75 * smooth(0.12, 1, A)), n = 2.5, t = Math.min(d * 1.7, 9e9) / H, z = H * (t >= 1 ? 1 : 1 - (1 - t) ** n) * 1; if (z > best) best = z;
    }
  }
  hull.h = best; hull.foot = smooth(0.35, 0, near);
}

// ---- volcano chains
export interface Cone { c: V3; H: number; r: number; shield: boolean; pit: number; id: number }
const chains = new Map<World, Cone[]>();
/** Volcanoes of an Earth-like world: arcs over sinking plates, and tracks that a fixed hot spot burns into a moving one.
 *  Along a track each of two lines has summits 40 to 60 km apart (USGS, SEARCH); in arcs 45 to 85 km here (OURS). Heights: arc cones 1.4 to 3.2 km over their
 *  foot with slopes that steepen to 30 degrees; shields broad and low, sinking and worn with age (PRIOR). */
export function volcanoes(w: World): Cone[] {
  let o = chains.get(w); if (o) return o; o = []; const R = w.R, s = w.seed, far = (d: V3, m: number) => o!.every(k => Math.acos(clamp(dot(unit(k.c), d), -1, 1)) * R > m);
  // arcs: walk to the line a fixed way inland of the trench, keep it if sea floor dives there, then thin to the spacing
  const N = 26000, dev = 1 / Math.sqrt(N) * 1.9, inland = 2.3e5; for (let i = 0; i < N; i++) {
    const z = 1 - (2 * i + 1) / N, a = i * 2.399963229728653, q = Math.sqrt(1 - z * z); let d: V3 = [q * Math.cos(a), q * Math.sin(a), z]; void dev;
    earthHeight(w, d, true); if (tect.belt < 0.12 || tect.sure < 0.6 || Math.abs(tect.along - inland) > 1.1e5) continue;
    const e1 = unit(cross(d, Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), e2 = cross(d, e1), at = (p: V3) => { earthHeight(w, p, true); return tect.along; }; let g: V3 = [0, 0, 0], ok = true;
    for (let k = 0; k < 3; k++) { const b = at(d), h = 4000 / R, gx = (at(unit(mad(d, e1, h))) - b) / 4000, gy = (at(unit(mad(d, e2, h))) - b) / 4000, m = gx * gx + gy * gy; if (m < 0.2 || m > 4) { ok = false; break; } g = [(e1[0] * gx + e2[0] * gy) / m, (e1[1] * gx + e2[1] * gy) / m, (e1[2] * gx + e2[2] * gy) / m]; d = unit(mad(d, g, (inland - b) / R)); }
    if (!ok || Math.abs(at(d) - inland) > 1.5e4) continue; const here = earthHeight(w, d, true).h, out = earthHeight(w, unit(mad(d, unit(g), -3.1e5 / R)), true).h; if (here < -2500 || out > -900) continue;
    const r = new Rand(hash4(i, 5, 9, s + 400)), gap = 45e3 + 40e3 * r.u(); if (!far(d, gap)) continue; const H = 1400 + 1800 * r.u() ** 1.3; o.push({ c: scale(d, R), H: H + Math.max(0, -here), r: H * (4.4 + 1.2 * r.u()) + Math.max(0, -here) * 3, shield: false, pit: 250 + 500 * r.u() ** 2, id: r.s });
  }
  // hot spots
  const r = new Rand(s * 31 + 7); for (let k = 0; k < 7; k++) { let d = r.dir(); for (let n = 0; n < 60 && earthHeight(w, d, true).h > -2500; n++) d = r.dir(); const P = plateAt(w, d), v = unit(cross(P.w, d)), side = cross(v, d);
    for (let q = 0; q < 9; q++) { const p = unit(mad(mad(d, v, (q * 27e3 + 9e3 * r.u()) / R), side, ((q & 1 ? 17e3 : -17e3) + 5e3 * r.n()) / R)), base = earthHeight(w, p, true).h, top = 3900 * Math.exp(-q / 3.2) * (0.75 + 0.5 * r.u()) - 650; if (!far(p, 24e3)) continue; o.push({ c: scale(p, R), H: Math.max(top - Math.min(base, 0), 600), r: 3.3e4 + 1.7e4 * r.u() + 2 * Math.max(0, top), shield: true, pit: 1200 * r.u() * Math.exp(-q / 2), id: r.s }); } }
  chains.set(w, o); return o;
}
/** Height that the cones in a list add at p, as cells of size `cell` see it. */
export function coneAt(list: Cone[], p: V3, cell: number): number {
  let h = 0; for (const k of list) {
    const dx = p[0] - k.c[0], dy = p[1] - k.c[1], dz = p[2] - k.c[2], q = dx * dx + dy * dy + dz * dz; if (q > (k.r * 1.25 + 2 * cell) ** 2) continue; const l = Math.sqrt(q), a = l / k.r * (1 + 0.1 * flat(p[0] / (0.8 * k.r) + p[2] / k.r, p[1] / (0.8 * k.r), k.id & 1023)), t = Math.sqrt(a * a + (0.7 * cell / k.r) ** 2);
    let z = 0; if (k.shield) z = t < 1.2 ? k.H * (0.72 * Math.max(0, 1 - t ** 1.25) + 0.28 * smooth(1.2, 0.35, t)) : 0; else z = t < 1.2 ? k.H * Math.max(0, Math.exp(-2.7 * t) - Math.exp(-2.7 * 1.2)) / (1 - Math.exp(-2.7 * 1.2)) : 0;
    if (cell < k.pit) z -= Math.max(0, 1 - (l / k.pit) ** 4) * k.pit * (k.shield ? 0.22 : 0.5) * smooth(k.pit, 0.4 * k.pit, cell); h += z;
  } return h;
}
/** How far up a cone a place lies, 0..1: rock is lava and ash there, and uplift keeps pace with wear. */
export function coneShare(list: Cone[], p: V3): number { let m = 0; for (const k of list) { const l = len([p[0] - k.c[0], p[1] - k.c[1], p[2] - k.c[2]]) / k.r; if (l < 1.1) m = Math.max(m, smooth(1.1, 0.25, l)); } return m; }
void mix; void sat;
