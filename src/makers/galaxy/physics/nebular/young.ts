/**
 * Small things round young stars, for views from inside a nebula: discs whose
 * skins boil off in teardrops (the Orion proplyds), thin two-sided jets with
 * knots and bow shocks (HH 34, HH 46/47), and the bubbles single stars blow.
 *
 * Each is a small analytic body in its own frame (unit size, x along its axis)
 * that a ray crosses in a few samples. `unit` is its light at density one,
 * summed over its volume, so `light` is exactly what it sends out.
 *
 * Whose light: a teardrop and a bubble turn ultraviolet photons they catch into
 * lines, so theirs comes off the region's (`caught`). A jet shines by its own
 * shocks, driven by the infall onto its star.
 *
 * Units: pc from the region's star. Tags: [R] read, [M] recalled, [A] assumed.
 */
import { random } from '../gas/clouds';
import type { CraftedGas, V3 } from './crafted';

export const YoungKind = { TEARDROP: 0, JET: 1, BUBBLE: 2 } as const;
export interface YoungBody {
  kind: number; at: V3; /** pc per unit of its own frame. */ size: number; /** Teardrop: toward the light. Jet: the brighter side. */ axis: V3;
  /** Line light, 1e49 photons/s turned into lines (jets: the same Ha). */
  light: number;
  /** Own random number 0..1, and its shape: teardrop tail length, jet opening, bubble lopsidedness. */
  seed: number; shape: number;
}
export interface YoungBodies { bodies: YoungBody[]; /** Share of the region's ionising light the teardrops and bubbles catch. */ caught: number }
export const YOUNG_MAX = 48;
/** Reach of each kind from its middle, in its own units. */
export const YOUNG_REACH = [6.5, 1.12, 1.35] as const;

const fract = (x: number) => x - Math.floor(x);
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Jet knots each side. */
const KNOTS = 7;
/** Cheap repeatable number in 0..1 for knot k: the shader has the same one, and 32-bit floats agree on it. */
export const knotNoise = (seed: number, k: number) => { let p = fract((k + 1 + 57 * seed) * 0.1031); p *= p + 33.33; return fract(p * 2 * p); };

/** out: light per unit volume of hydrogen-like and low-ion lines, dust (V optical depth per unit length). */
export function youngAt(kind: number, seed: number, shape: number, x: number, y: number, z: number, out: Float64Array) {
  out[0] = out[1] = out[2] = 0;
  const rho2 = y * y + z * z, rho = Math.sqrt(rho2);
  if (kind === YoungKind.TEARDROP) {
    // Head: a ball of radius 1 facing the light. Tail: narrows to a point `shape` behind.
    const s = x >= 0 ? 1 : Math.max(1 + x / shape, 0) ** 0.75, wide = Math.max(s, 0.02);
    const d = x >= 0 ? Math.sqrt(x * x + rho2) - 1 : (rho - wide) * Math.min(1, 0.4 + wide);
    const lit = x >= 0 ? 0.14 + 0.86 * Math.max(x, 0) / Math.max(Math.sqrt(x * x + rho2), 1e-6) : 0.14 * Math.exp(x / (0.55 * shape));
    const end = smooth(-1.02 * shape, -0.8 * shape, x);
    out[0] = lit * end * (d > 0 ? Math.exp(-d / 0.16) : Math.exp(d / 0.1));
    out[1] = 0.6 * lit * end * Math.exp(-Math.abs(d) / 0.1);
    // The disc: a thin dark plate, tilted by its own number.
    const a = 6.2832 * seed, t = Math.cos(1.1 * a), c = Math.sqrt(1 - t * t), nx = c * Math.cos(a), ny = c * Math.sin(a), h = nx * x + ny * y + t * z, q = Math.sqrt(Math.max(x * x + rho2 - h * h, 0));
    out[2] = 30 * Math.exp(-((q / 0.42) ** 6)) * Math.exp(-((h / (0.03 + 0.12 * q)) ** 2));
    return out;
  }
  if (kind === YoungKind.JET) {
    // The far side is dimmer and shorter by its own amounts: one half is often sunk in the cloud.
    const back = x < 0, u = Math.abs(x) / (back ? 0.5 + 0.5 * knotNoise(seed, 41) : 1), side = back ? 0.06 + 0.7 * knotNoise(seed, 40) : 1, g = seed + (x >= 0 ? 0 : 0.37);
    // The nozzle sways slowly, so the beam is a gentle S.
    const sway = (0.035 * u * Math.sin(5 * u + 6.28 * seed) + 0.16 * (knotNoise(seed, 42) - 0.5) * u * u) * Math.sign(x), yy = y - sway, r2 = yy * yy + z * z, w = 0.006 + shape * u;
    const beam = Math.exp(-r2 / (w * w)) * Math.exp(-2.6 * u) * smooth(0.015, 0.05, u) * smooth(0.72, 0.55, u);
    let e = 0.5 * beam;
    for (let k = 0; k < KNOTS; k++) {
      const n = knotNoise(g, k), at = 0.07 + 0.085 * (k + 0.75 * n), b = u - at + r2 / (1.6 * w), l = b > 0 ? 0.006 : 0.02 + 0.02 * n;
      e += (0.4 + 1.4 * knotNoise(g, k + 10)) * Math.exp(-((b / l) ** 2)) * Math.exp(-r2 / (2.2 * w * w)) * Math.exp(-1.2 * at);
    }
    // Bow shocks: open caps, the last one the widest, bright at the nose and broken along the wings.
    let bow = 0;
    for (let k = 0; k < 2; k++) {
      const nose = k ? 0.98 : 0.66 + 0.08 * knotNoise(g, 20), c = (k ? 0.055 : 0.03) * (0.8 + 0.5 * knotNoise(g, 21 + k)), b = u - (nose - r2 / (2 * c)), th = 0.007 + 0.05 * Math.sqrt(r2);
      const ragged = 0.55 + 0.45 * Math.sin(3.1 * Math.atan2(z, yy) + 60 * Math.sqrt(r2) + 40 * g);
      bow += (k ? 0.75 : 0.5) * (b > 0 ? Math.exp(-((b / 0.004) ** 2)) : Math.exp(b / th)) * Math.exp(-r2 / (3.2 * c * c)) * ragged;
    }
    out[0] = side * (0.55 * e + bow); out[1] = side * (e + 0.6 * bow);
    return out;
  }
  // Bubble: a thin shell, off centre and thicker where the gas around is denser.
  const l = Math.sqrt(x * x + rho2), mu = l > 0 ? x / l : 0, R = 1 + 0.18 * shape * mu + 0.07 * Math.sin(3.1 * y + 2 * z + 9 * seed) + 0.05 * Math.sin(5.3 * z - 4.1 * x + 17 * seed), d = l - R, thick = 0.035 + 0.02 * (1 - mu);
  // Broken and folded, never a clean ring.
  const e = (0.12 + 0.88 * smooth(-0.9, 0.7, mu)) * (0.55 + 0.45 * Math.sin(2.7 * x + 3.3 * y - 2.1 * z + 11 * seed)) * (d > 0 ? Math.exp(-d / (0.35 * thick)) : Math.exp(d / thick));
  out[0] = e; out[1] = 0.25 * e * Math.exp(Math.min(d, 0) / (0.4 * thick));
  return out;
}

/** Light of a body at unit density over its own volume (hydrogen, low ions), by cells: cached per shape. */
const units = new Map<string, number>();
export function youngUnit(kind: number, seed: number, shape: number, cells = 32) {
  // A teardrop's number only tilts its disc, which gives no light.
  if (kind === YoungKind.TEARDROP) seed = 0;
  if (kind === YoungKind.JET) cells = Math.min(cells, 18);
  const key = `${kind}|${seed}|${shape}|${cells}`, hit = units.get(key);
  if (hit !== undefined) return hit;
  const out = new Float64Array(3), [x0, x1, r] = kind === YoungKind.TEARDROP ? [-1.05 * shape, 1.9, 1.9] : kind === YoungKind.JET ? [-1.02, 1.02, 0.2] : [-1.35, 1.35, 1.35];
  const nx = kind === YoungKind.JET ? 6 * cells : 2 * cells, dx = (x1! - x0!) / nx, dr = 2 * r! / cells;
  let sum = 0;
  // Cross-section cells bunch toward the axis for the jet's thin beam.
  const at = (i: number) => { const a = 2 * (i + 0.5) / cells - 1; return kind === YoungKind.JET ? [r! * a * a * a, 3 * a * a * dr] : [r! * a, dr]; };
  for (let k = 0; k < cells; k++) { const [z, wz] = at(k) as [number, number]; for (let j = 0; j < cells; j++) { const [y, wy] = at(j) as [number, number]; for (let i = 0; i < nx; i++) { youngAt(kind, seed, shape, x0! + (i + 0.5) * dx, y, z, out); sum += (out[0]! + out[1]!) * wy * wz; } } }
  sum *= dx;
  if (units.size > 4096) units.clear();
  units.set(key, sum);
  return sum;
}

export interface YoungSite { seed: number; key: number; ageMyr: number; massMsun: number; meanR: number; /** Ionising light used by hydrogen, 1e49/s. */ qH: number; front: (d: V3) => number; craft: CraftedGas | null }
export function youngBodies(s: YoungSite): YoungBodies {
  let lane = 0;
  const u = () => random(s.seed, s.key, 6000 + lane++), into = (a: number, b: number) => a + (b - a) * u();
  const normal = () => Math.sqrt(-2 * Math.log(Math.max(1e-9, u()))) * Math.cos(2 * Math.PI * u());
  const dir = (): V3 => { const z = into(-1, 1), a = 2 * Math.PI * u(), r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; };
  const scale = (d: V3, r: number) => d.map(x => x * r) as V3, bodies: YoungBody[] = [];
  let caught = 0;
  // Teardrops live within about half a parsec of the brightest stars and are gone in a couple of Myr [M].
  const drops = s.ageMyr < 3 ? Math.min(24, Math.round(s.massMsun / 60 * Math.exp(-s.ageMyr / 1.5) * into(0.5, 1.5))) : 0;
  for (let k = 0; k < drops; k++) {
    const d = dir(), r = 0.05 + 0.45 * u() ** 1.5, size = 0.0009 * Math.exp(0.45 * normal()) * (r / 0.15) ** 0.6, part = size * size / (4 * r * r);
    bodies.push({ kind: YoungKind.TEARDROP, at: scale(d, r), size, axis: scale(d, -1), light: part * s.qH, seed: u(), shape: 3 + 0.5 * Math.floor(7 * u()) });
    caught += part;
  }
  // Jets come from stars still forming: at the heads of trunks and globules, or just inside the wall.
  const homes = (s.craft?.pieces ?? []).filter(p => p.kind !== 'lane' && p.kind !== 'arch');
  const jets = s.ageMyr < 4 ? 1 + Math.floor(5 * u()) : 0;
  for (let k = 0; k < jets; k++) {
    const h = homes.length && u() < 0.7 ? homes[Math.floor(u() * homes.length)]! : null, d = dir();
    const tip = h ? h.segments.reduce((a, g) => Math.hypot(...g.b) < Math.hypot(...a) ? g.b : a, h.segments[0]!.b) : scale(d, s.front(d) * into(0.75, 0.97));
    // Bright ones, about 0.1 Lsun in Ha [A]: ordinary jets (0.01) drown in a nebula's own glow.
    const size = 0.28 * Math.exp(0.5 * normal());
    bodies.push({ kind: YoungKind.JET, at: tip, size, axis: dir(), light: 3e-5 * (size / 0.28) * Math.exp(0.7 * normal()), seed: u(), shape: into(0.012, 0.028) });
  }
  // Bubbles of single hot stars off the middle.
  const blown = s.massMsun > 500 ? Math.floor(2.4 * u()) : 0;
  for (let k = 0; k < blown; k++) {
    const d = dir(), r = s.front(d) * into(0.35, 0.95), size = Math.min(0.12 * s.meanR, 0.5 * Math.exp(0.5 * normal())), part = Math.min(0.012, 0.25 * (size / s.meanR) ** 2 * 1.5);
    bodies.push({ kind: YoungKind.BUBBLE, at: scale(d, r), size, axis: dir(), light: part * s.qH, seed: Math.floor(8 * u()) / 8, shape: 0.2 + 0.2 * Math.floor(5 * u()) });
    caught += part;
  }
  return { bodies: bodies.slice(0, YOUNG_MAX), caught };
}

/** Pixels per unit of a body's size at which it starts to show, and shows in full. */
export const YOUNG_SHOW = [[0.7, 1.5], [8, 16], [4, 8]] as const;
export const YOUNG_SAMPLES = 32;
/**
 * One body along a ray (o + t v, pc, v unit): hydrogen and low-ion light as columns (1e49/s per pc^2) and V optical
 * depth; returns the depth t it sits at, or NaN if missed. `jitter` 0..1 moves the samples.
 */
export function youngRay(b: YoungBody, o: readonly number[], v: readonly number[], px: number, jitter: number, out: Float64Array) {
  const [lo, hi] = YOUNG_SHOW[b.kind]!, show = smooth(lo!, hi!, b.size / Math.max(px, 1e-9));
  if (show <= 0) return NaN;
  const p = [0, 1, 2].map(a => (o[a]! - b.at[a]!) / b.size), tm = -(p[0]! * v[0]! + p[1]! * v[1]! + p[2]! * v[2]!), n = [0, 1, 2].map(a => p[a]! + tm * v[a]!);
  const reach = b.kind === YoungKind.TEARDROP ? 1.1 * b.shape : YOUNG_REACH[b.kind]!, h2 = reach * reach - n[0]! ** 2 - n[1]! ** 2 - n[2]! ** 2;
  if (h2 <= 0) return NaN;
  // Its own frame: e1 along the axis.
  const e = b.axis, f0 = Math.abs(e[2]) < 0.9 ? [e[1], -e[0], 0] : [0, e[2], -e[1]], fl = Math.hypot(...f0), f = f0.map(x => x / fl), g = [e[1] * f[2]! - e[2] * f[1]!, e[2] * f[0]! - e[0] * f[2]!, e[0] * f[1]! - e[1] * f[0]!];
  const P = [e, f, g].map(w => n[0]! * w[0]! + n[1]! * w[1]! + n[2]! * w[2]!), D = [e, f, g].map(w => v[0]! * w[0]! + v[1]! * w[1]! + v[2]! * w[2]!);
  let a = -Math.sqrt(h2), z = -a;
  // Long thin bodies: only where the ray is inside a cylinder round the axis.
  if (b.kind !== YoungKind.BUBBLE) {
    const r = b.kind === YoungKind.JET ? 0.2 : 1.7, A = D[1]! ** 2 + D[2]! ** 2, B = P[1]! * D[1]! + P[2]! * D[2]!, C = P[1]! ** 2 + P[2]! ** 2 - r * r, q = B * B - A * C;
    if (q <= 0) return NaN;
    if (A > 1e-9) { a = Math.max(a, (-B - Math.sqrt(q)) / A); z = Math.min(z, (-B + Math.sqrt(q)) / A); }
    if (z <= a) return NaN;
  }
  const s = new Float64Array(3), dt = (z - a) / YOUNG_SAMPLES;
  let h = 0, l = 0, dust = 0;
  for (let i = 0; i < YOUNG_SAMPLES; i++) {
    const t = a + (i + jitter) * dt;
    youngAt(b.kind, b.seed, b.shape, P[0]! + t * D[0]!, P[1]! + t * D[1]!, P[2]! + t * D[2]!, s);
    const pass = Math.exp(-dust);
    h += s[0]! * pass; l += s[1]! * pass; dust += s[2]! * dt;
  }
  const k = show * b.light / youngUnit(b.kind, b.seed, b.shape) * dt / (b.size * b.size);
  out[0] = h * k; out[1] = l * k; out[2] = show * dust;
  return (tm + 0.5 * (a + z)) * b.size;
}
