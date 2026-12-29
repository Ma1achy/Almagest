/** A camera's way among grown clouds, as part of a view's record: even speed along a smooth line through its points, looking where it goes and leaning into its turns. */
import { frameAt, type V3 } from './march/sky';

/** `about`: a direction on the weather's axes; `points`: km east and north of it along the ground, and up. */
export interface Flight { about: V3; seconds: number; points: readonly V3[] }
/** It looks at where it will be so far on, km. */
const AHEAD = 2.2;
/** Lean for each 1/km of bend, and at most, radians. */
const LEAN = 0.9, MOST = 0.3;
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], long = (a: V3) => Math.hypot(...a), unit = (a: V3): V3 => { const l = long(a); return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lines = new WeakMap<Flight, { at: V3[]; far: number[] }>();
/** The line in short pieces, and how far along each begins. Straight on beyond its ends. */
function line(f: Flight) {
  const had = lines.get(f); if (had) return had; const p = f.points, n = p.length, at: V3[] = [], far: number[] = [0], get = (i: number): V3 => i < 0 ? add(p[0]!, add(p[1]!, p[0]!, -1), -1) : i >= n ? add(p[n - 1]!, add(p[n - 1]!, p[n - 2]!, -1)) : p[i]!;
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < 64 + Number(i === n - 2); k++) { const t = k / 64, [a, b, c, d] = [get(i - 1), get(i), get(i + 1), get(i + 2)]; at.push([0, 1, 2].map(q => 0.5 * (2 * b[q]! + (c[q]! - a[q]!) * t + (2 * a[q]! - 5 * b[q]! + 4 * c[q]! - d[q]!) * t * t + (3 * b[q]! - a[q]! - 3 * c[q]! + d[q]!) * t ** 3)) as unknown as V3); }
  for (let i = 1; i < at.length; i++) far.push(far[i - 1]! + long(add(at[i]!, at[i - 1]!, -1))); const o = { at, far }; lines.set(f, o); return o;
}
export const flightKm = (f: Flight) => line(f).far.at(-1)!;
/** Its place so many km along, east, north and up. */
export function placeAt(f: Flight, km: number): V3 {
  const { at, far } = line(f), n = at.length; let i = 1; while (i < n - 1 && far[i]! < km) i++; return add(at[i - 1]!, add(at[i]!, at[i - 1]!, -1), (km - far[i - 1]!) / (far[i]! - far[i - 1]!));
}
/** The camera after so many seconds: metres from the planet's middle, on the axes of `about`. */
export function flightAt(f: Flight, seconds: number, radiusKm: number): { eye: V3; fwd: V3; up: V3 } {
  const [E, N] = frameAt(f.about), Z = f.about, km = flightKm(f) * Math.min(Math.max(seconds / f.seconds, 0), 1);
  const stand = (p: V3): V3 => { const l = Math.hypot(p[0], p[1]) / radiusKm, k = l < 1e-12 ? 1 / radiusKm : Math.sin(l) / l / radiusKm; return [0, 1, 2].map(q => (Z[q]! * Math.cos(l) + (E[q]! * p[0] + N[q]! * p[1]) * k) * (radiusKm + p[2]) * 1e3) as unknown as V3; };
  const here = placeAt(f, km), eye = stand(here), fwd = unit(add(stand(placeAt(f, km + AHEAD)), eye, -1)), top = unit(eye), side = unit(cross(fwd, top));
  const way = (k: number) => { const d = add(placeAt(f, k + 0.5), placeAt(f, k - 0.5), -1); return Math.atan2(d[1], d[0]); }, turn = way(km + 1) - way(km - 1), bend = (turn - 2 * Math.PI * Math.round(turn / 2 / Math.PI)) / 2, lean = Math.min(Math.max(LEAN * bend, -MOST), MOST);
  return { eye, fwd, up: add(add([0, 0, 0], unit(cross(side, fwd)), Math.cos(lean)), side, -Math.sin(lean)) };
}
