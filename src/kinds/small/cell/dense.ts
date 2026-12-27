/**
 * Electron density seen through, nuclei, and the colours they are shown in (dense.py, quartz.py and the last steps of clip.py of cloud/inner-zoom). The projected density
 * of a round atom is a function of one distance, so an atom costs one table read a pixel. atoms.json is that branch's own: atoms solved there by atoms.py. Angstrom; fermi for nuclei.
 */
import atoms from '../atoms.json';
import { Generator, blur, clip, gradient, interp, linspace, percentiles } from '../numpy';
import type { Picture } from '../view/scope';

export const EL = ['H', 'He', 'C', 'N', 'O', 'Na', 'Mg', 'Si', 'S', 'Cl', 'Fe'] as const;
export type Element = (typeof EL)[number];
export interface Atoms { E: Element[]; P: [number, number, number][] }

const kept = new Map<Element, Float64Array>();
const QLOG = linspace(Math.log(3e-5), Math.log(5.5), 220);
/** The logarithm of the sum of an element's density along a line, by the line's distance from the middle. Electrons a square angstrom. */
function table(e: Element): Float64Array {
  const had = kept.get(e); if (had) return had;
  const r = Float64Array.from(atoms.r), logR = r.map(Math.log), f = Float64Array.from(atoms[e].n, x => Math.log(Math.max(x, 1e-30))), z = [0, ...linspace(Math.log(1e-6), Math.log(6), 700).map(Math.exp)];
  const t = QLOG.map(q => {
    const d2 = Math.exp(q) ** 2; let sum = 0, last = 0;
    for (let i = 0; i < z.length; i++) { const v = Math.exp(interp(Math.log(Math.max(Math.sqrt(d2 + z[i]! ** 2), r[0]!)), logR, f, -80)); if (i) sum += (v + last) / 2 * (z[i]! - z[i - 1]!); last = v; }
    return Math.log(Math.max(2 * sum, 1e-30));
  });
  kept.set(e, t); return t;
}
export const line = (t: Float64Array, d: number): number => {
  const x = Math.log(Math.max(d, 3e-5)), n = QLOG.length, a = QLOG[0]!, b = QLOG[n - 1]!;
  if (x > b) return Math.exp(-80);
  if (x <= a) return Math.exp(t[0]!);
  // The points stand evenly.
  const i = Math.min(Math.floor((x - a) / (b - a) * (n - 1)), n - 2);
  return Math.exp(t[i]! + (t[i + 1]! - t[i]!) / (QLOG[i + 1]! - QLOG[i]!) * (x - QLOG[i]!));
};
/** Sum over atoms. eye > 0: seen from that height over z = 0, nearer atoms larger. fade: light lost by depth, 1/angstrom. cx, cy: the picture's middle. */
export function project({ E, P }: Atoms, field: number, W: number, H: number, eye = 0, fade = 0, cx0 = 0, cy0 = 0, reach = 3.2): Float64Array {
  const out = new Float64Array(W * H), px = field / W;
  E.forEach((e, k) => {
    const p = P[k]!, s = eye ? eye / (eye - p[2]) : 1;
    if (s <= 0) return;
    const cx = W / 2 + (p[0] * s - cx0) / px, cy = H / 2 - (p[1] * s - cy0) / px, R = Math.min(reach * s / px, 6000) + 1, x0 = Math.max(0, Math.trunc(cx - R)), x1 = Math.min(W, Math.trunc(cx + R) + 2), y0 = Math.max(0, Math.trunc(cy - R)), y1 = Math.min(H, Math.trunc(cy + R) + 2);
    if (x0 >= x1 || y0 >= y1) return;
    const t = table(e), w = fade ? Math.exp(fade * Math.min(p[2], 0)) : 1;
    for (let j = y0; j < y1; j++) { const Y = (j + 0.5 - cy) * px / s; for (let i = x0; i < x1; i++) { const X = (i + 0.5 - cx) * px / s; out[j * W + i]! += w * line(t, Math.sqrt(X * X + Y * Y)); } }
  });
  return out;
}

/** Charge number, then c, a, w of the three-parameter Fermi shape, fermi. */
const NUC: Partial<Record<Element, readonly [number, number, number, number]>> = { O: [8, 2.608, 0.513, -0.051], Si: [14, 3.340, 0.580, -0.233], Mg: [12, 3.108, 0.607, -0.163], Na: [11, 2.90, 0.57, 0], C: [6, 2.355, 0.5224, -0.149] };
/** Charge of a nucleus, e a cubic fermi, at r fermi. */
export function nuclear(e: Element): (r: number) => number {
  if (e === 'H') { const k = Math.sqrt(12) / 0.8409; return r => k ** 3 / (8 * Math.PI) * Math.exp(-k * r); }
  const [Z, c, a, w] = NUC[e]!, f = (r: number) => Math.max((1 + w * r * r / (c * c)) / (1 + Math.exp(clip((r - c) / a, -60, 60))), 0), q = linspace(0, 14, 4001); let n = 0;
  for (const r of q) n += 4 * Math.PI * r * r * f(r);
  n *= q[1]! - q[0]!;
  return r => Z * f(r) / n;
}
/** Charge along the line of sight, field in fermi. */
export function nucleus(e: Element, field: number, W: number, H: number, cx = 0, cy = 0): Float64Array {
  const f = nuclear(e), far = Math.hypot(Math.abs(cx) + 0.5 * field * (1 - 1 / W), Math.abs(cy) + 0.5 * field * (H - 1) / W), q = linspace(0, Math.max(far, 1) + 0.1, 500), z = linspace(0, 14, 1500);
  const t = q.map(d => { let s = 0; for (const v of z) s += f(Math.sqrt(d * d + v * v)); return 2 * s * (z[1]! - z[0]!); }), out = new Float64Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) out[j * W + i] = interp(Math.sqrt(((i + 0.5 - W / 2) * field / W + cx) ** 2 + ((H / 2 - j - 0.5) * field / W + cy) ** 2), q, t);
  return out;
}

// ---- colours
/** The usual brown scale of probe pictures: brightness is height, and only that. */
export function warm(z: Float64Array): Float64Array {
  const o = new Float64Array(3 * z.length);
  z.forEach((v, i) => { const t = clip(v, 0, 1); o[3 * i] = clip(t * 1.75, 0, 1) ** 0.9; o[3 * i + 1] = clip(t * 1.15 - 0.08, 0, 1) ** 1.05; o[3 * i + 2] = clip(t * 1.25 - 0.42, 0, 1) ** 1.1; });
  return o;
}
const most = (a: Float64Array) => a.reduce((m, x) => Math.max(m, x), -Infinity);
/** Density by lightness alone, dark to pale. */
export function ink(d: Float64Array, top = most(d)): Float64Array {
  const o = new Float64Array(3 * d.length);
  d.forEach((v, i) => { const t = clip(v / top, 0, 1); o[3 * i] = 0.035 + 0.95 * t ** 1.12; o[3 * i + 1] = 0.05 + 0.92 * t ** 0.92; o[3 * i + 2] = 0.085 + 0.84 * t ** 0.74; });
  return o;
}
/** Density over many powers of ten: its logarithm over the least in the picture. */
export function deepInk(a: Float64Array, sink = 1): Float64Array {
  const lo = percentiles(a, [0.5])[0]!, t = a.map(x => Math.log(Math.max(x, lo) / lo)), hi = Math.max(most(t), 0.06), k = Math.min(1, 0.82 + 0.4 * hi) * sink / hi;
  return ink(t.map(x => x * k), 1);
}
/** What the scanner adds: each line its own small offset, thermal noise, and a hint of the fast axis. */
export function trace(z: Float64Array, w: number, h: number, noise: number, seed: number, slope = 0): Float64Array {
  const g = new Generator(seed), rows = Float64Array.from({ length: h }, () => noise * g.gauss()), heat = blur(Float64Array.from({ length: w * h }, () => noise * g.gauss()), w, h, 1), along = gradient(z, w, h)[1];
  return z.map((v, i) => v + rows[Math.floor(i / w)]! * 0.5 + heat[i]! * 1.8 + slope * along[i]!);
}
export function scale01(z: Float64Array): Float64Array { const [a, b] = percentiles(z, [1, 99.5]) as [number, number]; return z.map(v => (v - a) / (b - a + 1e-9) * 0.82 + 0.08); }

/**
 * The atom in the middle and its nucleus, both in one picture (clip.py, drawn, under 0.4 angstrom): electrons by their logarithm; the nucleus a dot of its own light until it
 * is wider than a pixel, then its measured charge; the even mist of electrons sinks behind it. A: angstrom across.
 */
export function deep(all: Atoms, e: Element, A: number, W: number, H: number, cx = 0, cy = 0): Picture {
  const a = project(all, A, W, H, 0, 0, cx, cy), fm = A * 1e5, px = fm / W, s = clip((Math.log10(14) - Math.log10(A * 100)) / 0.9, 0, 1), on = s * s * (3 - 2 * s);
  if (on <= 0) return { w: W, h: H, a: deepInk(a) };
  let n: Float64Array;
  if (px > 1.2) { const g = Math.hypot(1.7 / px, 1.5); n = new Float64Array(W * H); for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) n[j * W + i] = Math.exp(-((i + 0.5 - W / 2 + cx * 1e5 / px) ** 2 + (H / 2 - j - 0.5 + cy * 1e5 / px) ** 2) / (2 * g * g)); }
  else { n = nucleus(e, fm, W, H, cx * 1e5, cy * 1e5); const top = nuclearTop(e); n = n.map(x => x / top); }
  const mist = deepInk(a, 1 - 0.72 * clip((Math.log10(1.4e4) - Math.log10(fm)) / 1.5, 0, 1)), dot = ink(n, 1);
  return { w: W, h: H, a: mist.map((x, i) => Math.max(x, dot[i]! * on)) };
}
/** Charge along the line through the middle. The old picture divided by the largest value in it, which is this one while the nucleus is in the picture. */
const nuclearTop = (e: Element): number => { const f = nuclear(e), z = linspace(0, 14, 1500); return 2 * z.reduce((s, v) => s + f(v), 0) * (z[1]! - z[0]!); };
