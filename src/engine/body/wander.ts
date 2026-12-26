/**
 * Sky light inside a moon's shadow (many-suns/src/shade.rs, cloud/many-suns b0bae97b1). Light that has been turned more than once has gone sideways first, so under a small shadow it comes from the lit land round it:
 * `wander` follows light backward from the ground by chance paths and says how far across the star's way it came from; `softRows` spreads the uncovered share of a star by those distances, against the distance from the
 * middle line of the shadow. Even air, haze taken as turning light evenly after its forward peak, the same spread in every direction round the shadow (APPROXIMATE, as there). What is kept (wander.json) is for the air of
 * this Earth; for other air its distances go with the height of the air.
 */
import kept from './wander.json';
import { dustAt } from './air';
import { STRIPS, discShare, type V3 } from '../../core/sunlight';

/** Shares that the wandered light is kept in, heights of the star, degrees, for which it is, and rows of the spread share. */
export const PARTS = 32, HEIGHTS_DEG = [6, 20, 60] as const, SOFT = 96;
/** Share k: its weight, and the part of all light nearer than its middle. They shrink outward: the last ones light the middle of a total eclipse. */
export function partOf(k: number): [weight: number, nearer: number] { const a = 1 - k / PARTS, b = 1 - (k + 1) / PARTS, m = 1 - (k + 0.5) / PARTS; return [a ** 3 - b ** 3, 1 - m ** 3]; }
/** Metres, by [0: light on the ground from the whole sky, 1: light turned twice or more][height of the star][channel][share]. */
export type Wander = readonly (readonly (readonly (readonly number[])[])[])[];
/** Of one channel: what gas and haze turn and take a metre at the ground. */
export interface Turns { gas: number; haze: number; hazeTakes: number }
const TOP = 8;
export function wander(air: { H: number; radiusM: number; ground: number; turns: Turns }, elDeg: number, paths: number, seed: number): [number[], number[]] {
  const { H, radiusM: R, ground, turns: { gas, haze, hazeTakes } } = air, top = TOP * H, el = elDeg * Math.PI / 180, s: V3 = [Math.cos(el), 0, Math.sin(el)], most = gas + haze + hazeTakes, N = 48;
  let state = (seed * 2654435761 + 88675123) >>> 0; const f = () => { state = (state + 0x6d2b79f5) >>> 0; let t = state; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  /** What is left of the star's light at a height, by the sine of its height there. */
  const left = new Float64Array(N * N), mus = (j: number) => -0.2 + 1.2 * j / (N - 1);
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const r = R + top * (i / (N - 1)) ** 2, mu = mus(j), low = mu < 0 && r * Math.sqrt(1 - mu * mu) < R, far = -r * mu + Math.sqrt(Math.max(0, r * r * (mu * mu - 1) + (R + top) ** 2)); let d = 0; if (!low) for (let k = 0; k < 80; k++) { const x = (k + 0.5) / 80, t = far * x * x, h = Math.sqrt(r * r + t * t + 2 * r * t * mu) - R; d += 2 * x * far / 80 * (gas * Math.exp(-h / H) + (haze + hazeTakes) * dustAt(h, H)); } left[i * N + j] = low ? 0 : Math.exp(-d); }
  const beam = (h: number, mu: number) => { const x = Math.min(N - 1.001, Math.sqrt(Math.max(h, 0) / top) * (N - 1)), y = (mu + 0.2) / 1.2 * (N - 1); if (y < 0) return 0; const i = Math.floor(x), j = Math.min(N - 2, Math.floor(y)), a = x - i, b = y - j, q = (m: number, n: number) => left[m * N + n]!; return (q(i, j) * (1 - b) + q(i, j + 1) * b) * (1 - a) + (q(i + 1, j) * (1 - b) + q(i + 1, j + 1) * b) * a; };
  const out: [number, number][][] = [[], []], TAU = 2 * Math.PI;
  const put = (order: number, w: number, p: V3) => { if (w <= 0) return; const v = [p[0], p[1], p[2] - R], b = v[0]! * s[0] + v[2]! * s[2], d = Math.hypot(v[0]! - s[0] * b, v[1]!, v[2]! - s[2] * b); out[0]!.push([d, w]); if (order >= 2) out[1]!.push([d, w]); };
  /** Up from the ground at p, evenly over what it sees. */
  const lift = (u: V3): V3 => { const c = Math.sqrt(f()), t = TAU * f(), q = Math.sqrt(1 - c * c), k = Math.hypot(u[1], u[2]) > 0.1 ? 1 / Math.hypot(u[1], u[2]) : 1, x: V3 = [0, u[2] * k, -u[1] * k], y: V3 = [u[1] * x[2] - u[2] * x[1], u[2] * x[0] - u[0] * x[2], u[0] * x[1] - u[1] * x[0]]; return [0, 1, 2].map(i => u[i]! * c + x[i]! * q * Math.cos(t) + y[i]! * q * Math.sin(t)) as V3; };
  for (let n = 0; n < paths; n++) {
    let p: V3 = [0, 0, R + 1], d = lift([0, 0, 1]), w = 1, order = 0;
    path: for (let turn = 0; turn < 40; turn++) {
      for (;;) {
        // Free flight by trial: thin air is skipped by chance, exactly.
        const step = -Math.log(1 - f()) / most, b = p[0] * d[0] + p[1] * d[1] + p[2] * d[2], rr = p[0] ** 2 + p[1] ** 2 + p[2] ** 2, k = b * b - rr + R * R, hit = b < 0 && k > 0 ? -b - Math.sqrt(k) : Infinity;
        if (hit < step) { p = p.map((v, i) => v + d[i]! * hit) as V3; const l = Math.hypot(...p), u = p.map(v => v / l) as V3; p = u.map(v => v * (R + 1)) as V3; const m = u[0] * s[0] + u[2] * s[2]; w *= ground; if (m > 0) put(order, w * m / Math.PI * beam(0, m), p); if (w <= 0) break path; d = lift(u); order++; continue; }
        p = p.map((v, i) => v + d[i]! * step) as V3; const l = Math.hypot(...p), h = l - R; if (h > top) break path;
        const g = gas * Math.exp(-h / H), z = dustAt(h, H), all = g + (haze + hazeTakes) * z; if (f() * most < all) { w *= (g + haze * z) / all; order++; put(order, w / (4 * Math.PI) * beam(h, (p[0] * s[0] + p[2] * s[2]) / l), p); break; }
      }
      if (w < 0.02) break; const c = 2 * f() - 1, t = TAU * f(), q = Math.sqrt(1 - c * c); d = [q * Math.cos(t), q * Math.sin(t), c];
    }
  }
  return out.map(v => { v.sort((a, b) => a[0] - b[0]); const all = v.reduce((a, x) => a + x[1], 0), o: number[] = []; let c = 0; for (const [d, w] of v) { c += w; while (o.length < PARTS && c >= all * partOf(o.length)[1]) o.push(d); } while (o.length < PARTS) o.push(v[v.length - 1]?.[0] ?? 0); return o; }) as [number[], number[]];
}
/** Height of the air that the kept distances are for, m. */
export const KEPT_H = 7455;
/** A star and what stands before it, seen across the middle line of the shadow: half widths of both, rad; m from the place to the cover; darkening of the star's edge. */
export interface Eclipse { star: number; cover: number; farM: number; limb: V3 }
/** Out to here the rows go, m. */
export const softReach = (e: Eclipse): number => 1.02 * e.farM * (e.star + e.cover) + 1e5;
/** `SOFT` rows of three for each kind of light, by the root of the distance from the middle line over `softReach`: the share of the star that lights what is seen there. `H`: height of the air, m. */
export function softRows(e: Eclipse, elDeg: number, H: number, w: Wander = kept): Float32Array {
  const far = softReach(e), n = 512, reach = far + 3e6, line = Array.from({ length: n }, (_, k): V3 => { const off = Math.atan(reach * (k / (n - 1)) ** 2 / e.farM) / e.star; return off >= 1 + e.cover / e.star ? [1, 1, 1] : discShare([{ x: off, y: 0, r: e.cover / e.star }], { x: 1, y: 0, at: -2 }, e.limb, 2 * STRIPS).share; });
  const share = (d: number, c: number) => { const u = Math.sqrt(Math.min(d / reach, 1)) * (n - 1), k = Math.min(Math.floor(u), n - 2); return line[k]![c]! + (line[k + 1]![c]! - line[k]![c]!) * (u - k); };
  const [a, b, c] = HEIGHTS_DEG, i = elDeg < b ? 0 : 1, x = Math.min(1, Math.max(0, i ? (elDeg - b) / (c - b) : (elDeg - a) / (b - a))), out = new Float32Array(2 * SOFT * 3), turn = Array.from({ length: 12 }, (_, t) => Math.cos((t + 0.5) / 12 * Math.PI)), scale = H / KEPT_H;
  for (let kind = 0; kind < 2; kind++) for (let ch = 0; ch < 3; ch++) { const lo = w[kind]![i]![ch]!, hi = w[kind]![i + 1]![ch]!; for (let j = 0; j < SOFT; j++) { const d = far * (j / (SOFT - 1)) ** 2; let s = 0; for (let k = 0; k < PARTS; k++) { const r = scale * (lo[k]! + (hi[k]! - lo[k]!) * x), g = partOf(k)[0] / 12; for (const t of turn) s += g * share(Math.sqrt(Math.max(0, d * d + r * r + 2 * d * r * t)), ch); } out[3 * (kind * SOFT + j) + ch] = s; } }
  return out;
}
