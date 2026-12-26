// @ts-nocheck
// The old makers' own text (cloud/other-peoples f08aa4ddc, photoreal/tools/objects/other-peoples/bands.ts): only where it imports from is changed, and what a line of its own says. Do not edit; ask it from outside.
// The same scene in another band. heat: every surface shines by its own warmth at 10 micrometres, Planck's law, nothing painted; sound: one knock, answered by hardness and angle, coloured afterwards by when it comes back.
// Only the light is done again: shapes, places and what hides what stay as they are.
import type { Scene } from '../living-ground/kit.ts';
import type { View } from './views.ts';
/** Radiance at 10 um over that of 300 K. */
export const glow = (T: number, um = 10): number => (Math.exp(14387.8 / (um * 300)) - 1) / (Math.exp(14387.8 / (um * T)) - 1);
/** Warmth of each stuff in a place, K: why it is so is told in the document, table "Heat". `lit`: fronts that face the sun are warmer by so much. */
export const WARM: Record<string, Record<string, number>> = {
  latch: { ground: 255, clay: 268, straw: 277, spar: 262, body: 291, bare: 303, far: 255, plant: 254 },
  umbrel: { ground: 277, stone: 283, pale: 288, frost: 262, bronze: 281, mirror: 266, cloth: 286, body: 303, bare: 305, plant: 279, wood: 282 },
  pend: { ground: 288, cloth: 296, weave: 294, wood: 291, rope: 288, stone: 289, body: 304, bare: 309, plant: 287 },
  thrum: { ground: 309, film: 326, patch: 331, metal: 336, pale: 318, dark: 324, bronze: 322, weave: 303, body: 316, bare: 319, plant: 309, cloth: 310 } };
const named = (sc: Scene): Map<number, string> => new Map([...(sc as unknown as { mats: Map<string, number> }).mats].map(([k, v]) => [v, k]));
export function heat(v: View, who: string, sunward?: [number, number, number]): View { const W = WARM[who]!, sc = v.scene, N = named(sc), T = (k: string): number => k.startsWith('cover') ? W.body! : W[k.split(':')[1] ?? ''] ?? (/floor/.test(k) ? W.ground! : W.plant ?? W.ground!); sc.mat = sc.mat.map((_, i) => { const e = glow(T(N.get(i) ?? '')); return { kind: 4, refl: [0.04, 0.04, 0.04], rough: 0.9, f0: 0.0, emit: [e, e, e] }; });
  for (const m of sc.mesh) { const zs = m.p.a, n = m.nv; let lo = 9e9, hi = -9e9; for (let i = 0; i < n; i++) { lo = Math.min(lo, zs[3 * i + 2]!); hi = Math.max(hi, zs[3 * i + 2]!); } const mat = N.get(m.m[0] ?? 0) ?? '', t0 = T(mat), up = who === 'thrum' && hi - lo > 60; for (let i = 0; i < n; i++) { let d = 0; if (up) d = 16 * Math.max(0, (zs[3 * i + 2]! - Math.max(lo, 0)) / (hi - Math.max(lo, 0))) - 6; if (sunward) d += 7 * Math.max(0, m.q.a[3 * i]! * sunward[0] + m.q.a[3 * i + 1]! * sunward[1] + m.q.a[3 * i + 2]! * sunward[2]) - 2; const f = glow(t0 + d) / glow(t0); m.c.a[3 * i] = m.c.a[3 * i + 1] = m.c.a[3 * i + 2] = f; } }
  for (const r of sc.rods) r.c.fill(8); sc.lamps = [{ p: [0, 0, -900], r: 0.1, i: [1e-9, 1e-9, 1e-9] }]; sc.fog = []; return { scene: sc, view: { ...v.view, star: [1e-7, 1e-7, 1e-7], cloud: 0, haze: 0, thick: 0, mist: [0, 0, 0], sun: [0, 60], even: 0, clean: 0, bounces: 1, clamp: 50, stops: 0, auto: 0 } }; }
/** One knock at `at`. Reflectance is hardness: stone throws back nearly all, silicone flesh and froth little. */
export function sound(v: View, at: [number, number, number]): View { const sc = v.scene, N = named(sc), hard = (k: string): number => /cover/.test(k) ? 0.30 : /float|rope/.test(k) ? 0.10 : /floor/.test(k) ? 0.34 : /lava/.test(k) ? 0.05 : 0.72; sc.mat = sc.mat.map((_, i) => { const h = hard(N.get(i) ?? ''); return { kind: 4, refl: [h, h, h], rough: 0.7, f0: 0.02 }; }); for (const m of sc.mesh) m.c.a.fill(1); sc.lamps = [{ p: at, r: 0.12, i: [40, 40, 40] }]; sc.fog = []; sc.lampCell = 200; return { scene: sc, view: { ...v.view, star: [1e-7, 1e-7, 1e-7], thick: 0, haze: 0, cloud: 0, mist: [0, 0, 0], sun: [0, 60], even: 1, bounces: 2, auto: 0, stops: 0 } }; }
