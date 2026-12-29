/**
 * Smooth lava that still moves, the lava of cloud/planet-effects (places.rs, flow): lobes on lobes, each with its own age since it broke out. The crust cools by the published law of such flows,
 * T(C) = 303 - 140 log10(hours); its seams show the inside near 1130 C. Written over from its Rust, with the noise it stood on (ground-close, pat.rs). Metres from the middle of the place, z up.
 */
import { planck } from '../planet-surfaces/materials.ts';
import { spectrum } from '../planet-lava/thermal.ts';
import { shared } from '../planet-lava/fast.ts';
import { grid } from '../planet-lava/trace.ts';
import type { LavaScene } from './shots.ts';

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, mix = (a: number, b: number, t: number) => a + (b - a) * t, quint = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const hash = (x: number, y: number, z: number, s: number): number => { let h = Math.imul(x, 0x8da6b343) ^ Math.imul(y, 0xd8163841) ^ Math.imul(z, 0xcb1ab31f) ^ Math.imul(s, 0x9e3779b1); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return (h ^ (h >>> 15)) >>> 0; };
export const bit = (h: number, k: number): number => { let q = (h + Math.imul(k, 0x9e3779b9)) | 0; q = Math.imul(q ^ (q >>> 16), 0x85ebca6b); q = Math.imul(q ^ (q >>> 13), 0xc2b2ae35); return ((q ^ (q >>> 16)) >>> 8) / 16777216; };
const lean = (h: number, x: number, y: number): number => { switch (h & 7) { case 0: return x + 0.4 * y; case 1: return -x + 0.4 * y; case 2: return y - 0.4 * x; case 3: return -y - 0.4 * x; case 4: return 0.8 * (x + y); case 5: return 0.8 * (x - y); case 6: return 0.8 * (-x - y); default: return 0.8 * (y - x); } };
export function g2(x: number, y: number, s: number): number {
  const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = quint(a), v = quint(b), n0 = lean(hash(i, j, 0, s), a, b), n1 = lean(hash(i + 1, j, 0, s), a - 1, b), n2 = lean(hash(i, j + 1, 0, s), a, b - 1), n3 = lean(hash(i + 1, j + 1, 0, s), a - 1, b - 1);
  return 1.25 * mix(mix(n0, n1, u), mix(n2, n3, u), v);
}
/** Octaves from length l down to the footprint. */
function rough2(x: number, y: number, l: number, hur: number, fp: number, s: number): number { let o = 0, a = 1; const q = 0.5 ** hur; for (let k = 0; l > 2 * fp && k < 14; k++) { o += smooth(2, 4, l / fp) * a * g2(x / l, y / l, s + k); a *= q; l *= 0.5; const t = 0.8 * x - 0.6 * y; y = 0.6 * x + 0.8 * y; x = t; } return o; }
/** Nearest two of a scattered set. */
const C = { d1: 0, d2: 0, id: 0 };
function cell2(x: number, y: number, s: number, jit: number): void {
  const i = Math.floor(x), j = Math.floor(y); let a = 9, b = 9, ia = 0;
  for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) { const h = hash(i + p, j + q, 7, s), X = i + p + 0.5 + jit * (bit(h, 1) - 0.5) - x, Y = j + q + 0.5 + jit * (bit(h, 2) - 0.5) - y, d = X * X + Y * Y; if (d < a) { b = a; a = d; ia = h; } else if (d < b) b = d; }
  C.d1 = Math.sqrt(a); C.d2 = Math.sqrt(b); C.id = ia;
}
const Lobe = { h: 0, id: 0, e: 0 };
function lobe(x: number, y: number, s: number, seed: number): void { const w = g2(x / s * 0.8, y / s * 0.8, seed + 1), v = g2(x / s * 0.8, y / s * 0.8, seed + 2); cell2(x / s + 0.35 * w, y / (1.5 * s) + 0.35 * v, seed, 0.9); const e = Math.max(C.d2 - C.d1, 0); Lobe.h = Math.sqrt(Math.max(1 - (1 - Math.min(e * 1.35, 1)) ** 2, 0)); Lobe.id = C.id; Lobe.e = e * s * 0.5; }
/** Hours since the skin of a lobe formed: youngest near the tongue that runs through the place. */
const age = (x: number, y: number, id: number): number => { const way = Math.abs(x - 1.2 - 0.9 * Math.sin(y / 5) - 0.06 * y) / (1.2 + 0.1 * Math.abs(y)); return 10 ** (-1.75 + 3.4 * smooth(0.25, 2.4, way + 0.45 * g2(x / 4, y / 4, 611)) + 1.1 * (bit(id, 5) - 0.5)); };
/** What the lobes were laid on. */
export const base = (x: number, y: number): number => 0.3 * g2(x / 9, y / 9, 601) + 0.12 * g2(x / 3.1, y / 3.1, 602) + 0.012 * Math.max(y, 0) + 6 * smooth(60, 420, y) * (0.7 + 0.5 * g2(x / 90, y / 90, 603));
/** Of a black body in the old program's red, 0.610 um, in its unit; and the heat, K, that gives a light. */
const L610 = 1.191043e8 / 0.61 ** 5 * 20 / 1720, heat = (t: number) => t < 500 ? 0 : L610 / (Math.exp(14387.8 / (0.61 * t)) - 1), heatOf = (l: number) => 14387.8 / 0.61 / Math.log(1 + L610 / Math.max(l, 1e-9));
/** Height, colour at 610, 550 and 465 nm, dullness, how fresh its glass is, and its heat, K, 0 where it does not glow (places.rs, the ground of `flow`). */
export interface Skin { z: number; c: [number, number, number]; a: number; glass: number; kelvin: number }
export function skinAt(x: number, y: number, fp: number, out: Skin): Skin {
  lobe(x, y, 1.9, 621); const h1 = Lobe.h, i1 = Lobe.id, e1 = Lobe.e; lobe(x + 0.4 * h1, y, 0.75, 631); const h2 = Lobe.h, e2 = Lobe.e, t = Math.max(age(x, y, i1), 1e-3), small = bit(i1, 9) > 0.35;
  let z = base(x, y) + 0.34 * h1 + (small ? 0.13 : 0.05) * h2;
  // Ropes: the skin folds where the lobe slowed; folds bow with the flow.
  const f = smooth(0.04, 0.01, fp), dir = 6.28 * bit(i1, 7) * 0.25 - 0.6, c = Math.cos(dir), s = Math.sin(dir), u = x * c + y * s, v = y * c - x * s, on = smooth(-0.15, 0.25, g2(x / 1.3, y / 1.3, 641) + 0.12) * smooth(0.02, 0.14, e1);
  if (f > 0 && on > 0) { const k = v / 0.055 + 2.6 * Math.cos(u * 1.4 + bit(i1, 8) * 6) + 2.2 * g2(x * 1.7, y * 1.7, 642) + 0.8 * g2(x * 6, y * 6, 645), w = Math.sqrt(Math.sin(k) * 0.5 + 0.5); z += f * on * (0.026 * w * (0.7 + 0.5 * g2(x * 2.6, y * 2.6, 647)) + 0.007 * g2(x * 14, y * 14, 643)); }
  z += 0.006 * rough2(x, y, 0.09, 0.45, fp, 644) + 0.022 * rough2(x, y, 0.5, 0.75, fp, 646);
  // Plates of skin that cracked and tilted while the inside still moved.
  { cell2(x / 0.62 + 0.4 * g2(x * 1.1, y * 1.1, 661), y / 0.44, 662, 0.95); const k = smooth(0.35, 0.65, bit(i1, 11) + 0.35 * g2(x / 1.6, y / 1.6, 663)); z += k * (0.03 * (bit(C.id, 4) - 0.5) - 0.022 * smooth(0.1, 0, C.d2 - C.d1)); }
  // Glassy skin: silver when young, dull brown-black as it weathers.
  const vit = smooth(300, 1, t), m = 1 + 0.45 * g2(x * 2.2, y * 2.2, 651) + 0.25 * rough2(x, y, 0.2, 0.4, fp, 652), skin = 576 - 140 * Math.log10(Math.max(t, 2e-3)) + 25 * g2(x * 3, y * 3, 653), seam = Math.min(e1, small ? e2 * 1.2 : 1), wide = 0.0065 * smooth(0.35, 0.02, t) * (0.35 + 1.3 * smooth(-0.1, 0.5, g2(x * 1.9, y * 1.9, 654)));
  // A seam's share of the footprint; heat adds as light, not as temperature.
  const share = wide > 5e-4 ? smooth(wide + 0.5 * fp, wide - 0.5 * fp - 2e-3, seam) * Math.min(wide / (wide + 0.25 * fp), 1) : 0, inner = 1403 - 90 * smooth(0, Math.max(wide, 1e-4), seam), kelvin = heatOf(heat(Math.min(skin, 1150)) * (1 - share) + heat(inner) * share);
  z -= 0.03 * smooth(0.03, 0, seam) * smooth(0, 0.01, wide + 0.004);
  out.z = z; out.c = [mix(0.052, 0.04, vit) * m, mix(0.045, 0.041, vit) * m, mix(0.04, 0.043, vit) * m]; out.a = 0.55 - 0.18 * vit + 0.15 * (1 - f); out.glass = vit; out.kelvin = kelvin > 640 ? kelvin : 0; return out;
}
const one: Skin = { z: 0, c: [0, 0, 0], a: 0, glass: 0, kelvin: 0 };
/** Light of a black body as the scenes here count it, by steps of 5 K. */
let table: Float64Array | null = null; const T0 = 600, STEP = 5, STEPS = 200;
export function sends(kelvin: number, out: number[], gain = 1): void {
  if (!(kelvin > T0)) return; table ??= Float64Array.from(Array.from({ length: STEPS + 2 }, (_, i) => spectrum(l => planck(l, T0 + i * STEP)).map(v => Math.log(Math.max(v, 1e-30)))).flat());
  const x = Math.min((kelvin - T0) / STEP, STEPS), i = Math.floor(x), f = x - i; for (let c = 0; c < 3; c++) out[c]! += gain * Math.exp(table[3 * i + c]! * (1 - f) + table[3 * i + 3 + c]! * f);
}
/** The melt round the eye as lights: tiles that grow with the way to them, each with the mean light of what shows in it. Middle, no side of its own, light times its area, and the area, m2. */
export function skinLights(eye: readonly number[], most = 900): Float32Array {
  const all: { v: number[]; much: number }[] = [], sum = [0, 0, 0];
  for (let r = 0.2; r < 700;) { const side = Math.max(0.25, 0.1 * r), n = Math.max(6, Math.round(2 * Math.PI * (r + side / 2) / side)), area = Math.PI * ((r + side) ** 2 - r * r) / n;
    for (let k = 0; k < n; k++) { sum.fill(0); let z = 0; for (let q = 0; q < 16; q++) { const R = r + side * (0.5 + (q >> 2)) / 4, a = 2 * Math.PI * (k + (0.5 + (q & 3)) / 4) / n; skinAt(eye[0]! + R * Math.cos(a), eye[1]! + R * Math.sin(a), side / 4, one); z += one.z / 16; sends(one.kelvin, sum, 1 / 16); }
      const R = r + side / 2, a = 2 * Math.PI * (k + 0.5) / n; if (sum[0]! > 0) all.push({ v: [eye[0]! + R * Math.cos(a), eye[1]! + R * Math.sin(a), z + 0.03, 0, 0, 0, ...sum.map(q => q * area), area], much: sum[0]! * area / Math.max(R, 1) ** 1.5 }); }
    r += side; }
  return Float32Array.from(all.sort((p, q) => q.much - p.much).slice(0, most).flatMap(p => p.v));
}

/** The place as a scene of melt. Its shine is that of its fresh glass, which is rough: six tenths of a smooth one's. */
export function skinScene(eye: readonly [number, number, number], at: readonly [number, number, number]): LavaScene {
  const fill = (n: number, size: number) => { const h = shared(n * n), c = size / n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = skinAt(eye[0] + (i + 0.5) * c - size / 2, eye[1] + (j + 0.5) * c - size / 2, c, one).z; return grid(n, size, h, eye[0], eye[1]); };
  const E: [number, number, number] = [eye[0], eye[1], base(eye[0], eye[1]) + eye[2]];
  return { gs: [fill(640, 32), fill(640, 1500)], stand: { eye: E, at: [at[0], at[1], base(at[0], at[1]) + at[2]] }, lights: skinLights(E), clots: new Float32Array(0), shutter: 1 / 125,
    height: (x, y, fp) => skinAt(x, y, fp, one).z,
    stuff(x, y, _z, _nz, fp, al, out) { const k = skinAt(x, y, fp, one); for (let c = 0; c < 3; c++) { al[c] = k.c[c]!; out[c] = 0; } sends(k.kelvin, out); return 0.6 * k.glass; } };
}
