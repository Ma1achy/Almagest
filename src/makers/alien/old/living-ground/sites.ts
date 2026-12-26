// The old maker's own text (cloud/wild-worlds a1f5b459d, photoreal/tools/objects/living-ground/sites.ts, `planet`): the seeded planet's own land near a wooded valley, by the two grids that its solver of tectonics and rivers
// (planet-land) made, a minute's work, kept in ../../holm-site.bin: 7 m apart near by and 40 m farther out; heights to 1 and 3 cm, upstream area and water to 1/255 of their range. Left out: the solver, and other places than the one asked for.
import { heldFile } from '../../../../core/wasm';
import { noise, sat, smooth } from './kit.ts';
import type { Site, Spot } from './place.ts';
export { gentle } from '../../../flora/old/sites';
const file = heldFile('land of the floating islands', () => new URL('../../holm-site.bin', import.meta.url)), SIZES = [560, 420] as const;
export const siteHere = file.here, siteSoon = file.soon;
function grid(k: 0 | 1): Float32Array[] {
  const b = file.bytes(), head = new Float64Array(b, 0, 8), N = SIZES[k] ** 2, at = 64 + (k ? 4 * SIZES[0] ** 2 : 0), [lo, hi, al, ah] = [0, 1, 2, 3].map(i => head[4 * k + i]!) as [number, number, number, number];
  return [Float32Array.from(new Uint16Array(b, at, N), v => lo + v / 65535 * (hi - lo)), Float32Array.from(new Uint8Array(b, at + 2 * N, N), v => al + v / 255 * (ah - al)), Float32Array.from(new Uint8Array(b, at + 3 * N, N), v => v / 255)];
}
let kept: Site | undefined;
/** Asked for one place only (makers/alien/old/alien-lands/views.ts `under`): -9.4 E -35.5 N on the planet of seed 21. */
export function planet(_: { lon: number; lat: number; find?: boolean; seed?: number }): Site {
  if (kept) return kept;
  /** Climate there: warmth at sea level, K, and run-off. */ const inp = { T: 282.988, run: 1.0827 };
  const near = { c: 7, N: 560, a: grid(0) }, far = { c: 40, N: 420, a: grid(1) }, read = (G: typeof near, k: number, x: number, y: number) => { const u = Math.min(Math.max(x / G.c + (G.N - 1) / 2, 0), G.N - 1.001), v = Math.min(Math.max(y / G.c + (G.N - 1) / 2, 0), G.N - 1.001), i = u | 0, j = v | 0, p = u - i, q2 = v - j, a = G.a[k]!, z = j * G.N + i, sp = (t: number) => t * t * (3 - 2 * t); void sp; return (a[z]! * (1 - p) + a[z + 1]! * p) * (1 - q2) + (a[z + G.N]! * (1 - p) + a[z + G.N + 1]! * p) * q2; };
  const all = (k: number, x: number, y: number) => { const m = Math.max(Math.abs(x), Math.abs(y)), t = smooth(1500, 1850, m); return t <= 0 ? read(near, k, x, y) : t >= 1 ? read(far, k, x, y) : read(near, k, x, y) * (1 - t) + read(far, k, x, y) * t; }, z0 = read(near, 0, 0, 0), sd = 21;
  const H = (x: number, y: number) => all(0, x, y) - z0 + 0.7 * noise(x / 31, y / 31, 1, sd) + 0.25 * noise(x / 9, y / 9, 2, sd);
  const site: Site = { seed: sd, cover: smooth(0.08, 0.5, inp.run) * 0.93, land: (x, y) => 0.03 + 0.97 * smooth(-0.30, -0.02, noise(x / 260, y / 260, 3.3, sd + 9) + 0.5 * noise(x / 75, y / 75, 1.3, sd + 10) + 0.2 * noise(x / 20, y / 20, 1.3, sd + 11)), at(x, y): Spot { const z = H(x, y), e2 = 4, gx = (H(x + e2, y) - H(x - e2, y)) / (2 * e2), gy = (H(x, y + e2) - H(x, y - e2)) / (2 * e2), sl = Math.hypot(gx, gy), A = all(1, x, y), wat = all(2, x, y); const low = sat((A - 11.5) / 10 - sl * 0.7); return { z, gx, gy, T: inp.T - 273.15 - 0.0065 * (z + z0), wet: sat(0.40 + 0.30 * smooth(0.3, 1.2, inp.run) * 0.6 + 0.45 * low + 0.5 * wat), soil: sat(smooth(1.25, 0.6, sl) * (0.70 + 0.24 * noise(x / 40, y / 40, 8, sd)) + 0.2) * (1 - sat(wat * 2)) }; } }; return kept = site;
}
