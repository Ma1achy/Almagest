/**
 * How much gas and dust a comet gives off, and from where. Ice in sunlight warms until what it takes in goes out again, as heat and as vapour (as Cowan and A'Hearn 1979 have it):
 *   (1 - A) S cos = e s T^4 + L Z(T),  Z = p(T) (m / 2 pi k T)^(1/2),  p = 3.56e12 exp(-6141.667 / T) Pa (Fanale and Salvail 1984, read in a later paper)
 * So a comet beyond some three times the Earth's distance is nearly bare, and one near its star is wrapped. Most of a nucleus is crust that gives nothing: ice lies open in patches by its seed. What
 * rises from one is a jet near the ground and a fan farther out, and since the nucleus turns while the dust flies, fans bend.
 *
 * Ours, for want of a number read in a source: the share of open ice, the dust's speed, and the mean thinness of its grains, which follows from sizes by a^-3.5 (as at Halley) between half a
 * micron and a millimetre. Dust for each kilogram of vapour: 2, between what Rosetta's teams gave for 67P (.7 and 4).
 */
import { bellDraw } from '../../core/chain';
import { direction, faceOf } from './land/cube';
import { reach, type Form } from './land/small';
import { cross, dot, fbm, len, scale, smooth, unit } from './land/noise';
import type { V3 } from './light';

const STEFAN = 5.670374e-8, BOLTZMANN = 1.380649e-23, WATER_KG = 2.9915e-26, LATENT = 2.83e6, PER_GAS = 2, SPEED = 80, DUST_DENSITY = 800;
/** Cross-section of a kilogram of its dust, m2: 3 / (4 density sqrt(least size x greatest)). */
export const THIN = 3 / (4 * DUST_DENSITY * Math.sqrt(.5e-6 * 1e-3));
/** Vapour from open ice that takes in `watts` a square metre, kg a square metre and second, and its warmth, K. */
export function iceGives(watts: number): { kg: number; kelvin: number } {
  const vapour = (T: number) => 3.56e12 * Math.exp(-6141.667 / T) * Math.sqrt(WATER_KG / (2 * Math.PI * BOLTZMANN * T)); let lo = 5, hi = 420;
  for (let i = 0; i < 50; i++) { const T = (lo + hi) / 2; if (.95 * STEFAN * T ** 4 + LATENT * vapour(T) > watts) hi = T; else lo = T; }
  return { kg: vapour(lo), kelvin: lo };
}
/** Depth of the dust straight up from open ice, for a nucleus of this radius: 1 / r^2 thins it over one radius. */
export const depthOver = (kg: number, radiusM: number) => PER_GAS * kg / SPEED * THIN * radiusM;

/** `share`: of its ground that is open ice. `turn`: by how much, radians, the ground turns under the dust while that flies one radius; more than nothing where longitudes of the ground grow the way it turns. */
export interface Giving { seed: number; form: Form; radiusM: number; share: number; turn: number; /** Sunlight at its place, W m-2. */ watts: number }
export const WIDE = 96, TALL = 48;
/** Share of open ice of this comet: between 3 and 40 in a hundred, few of them much. */
export const openIce = (seed: number) => Math.min(.4, Math.max(.03, .1 * 10 ** (.33 * bellDraw(seed, 'small.ice'))));
/** `way`: 1 where longitudes of its ground grow the way it turns, -1 where they shrink. */
export const givingOf = (seed: number, form: Form, radiusM: number, dayS: number, way: 1 | -1, watts: number): Giving => ({ seed, form, radiusM, watts, share: openIce(seed), turn: way * 2 * Math.PI * radiusM / (dayS * SPEED) });
/** How far toward its star the dust gets, in radii, before the pressure of the light has turned it back. */
export const turnsBack = (watts: number, radiusM: number) => SPEED ** 2 * 299792458 / (2 * THIN * watts) / radiusM;
/** Under this depth over its open ice nothing of a head is seen. */
const FAINTEST = 2e-4, given = new WeakMap<Form, { step: number; giving: Giving }>();
/** The dust round a comet of a system, or none. What its maps are made from changes only with every tenth more light, so that they are not made anew all the time. */
export function comaOf(seed: number, form: Form, radiusM: number, dayS: number, way: 1 | -1, watts: number): { dust: number; reach: number; giving: Giving } | null {
  const dust = depthOver(iceGives(.96 * watts).kg, radiusM); if (!(dust > FAINTEST)) return null;
  const step = Math.round(10 * Math.log(watts)); let g = given.get(form); if (!g || g.step !== step) given.set(form, g = { step, giving: givingOf(seed, form, radiusM, dayS, way, Math.exp(step / 10)) });
  return { dust, reach: turnsBack(watts, radiusM), giving: g.giving };
}

const tilt = (j: number) => Math.PI * ((j + .5) / TALL - .5);
const at = (i: number, j: number): V3 => { const la = tilt(j), lo = 2 * Math.PI * (i + .5) / WIDE; return [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)]; };
/** A map softened as what spreads from the ground does: by about `wide` radians, along a row by as many more places as rows are shorter near the poles. */
function spread(m: Float64Array, wide: number): Float64Array {
  const out = new Float64Array(m.length), mid = new Float64Array(m.length), step = Math.PI / TALL, bell = (s: number, most: number) => { const n = Math.min(most, Math.ceil(2.5 * s)); return Array.from({ length: 2 * n + 1 }, (_, k) => Math.exp(-.5 * ((k - n) / s) ** 2)); };
  for (let j = 0; j < TALL; j++) { const w = bell(wide / Math.max(Math.cos(tilt(j)), .05) / step, WIDE / 2), n = w.length >> 1, all = w.reduce((a, b) => a + b, 0); for (let i = 0; i < WIDE; i++) { let a = 0; for (let k = -n; k <= n; k++) a += w[k + n]! * m[j * WIDE + (i + k + WIDE) % WIDE]!; mid[j * WIDE + i] = a / all; } }
  // Over a pole one comes down on its other side.
  const w = bell(wide / step, TALL), n = w.length >> 1;
  for (let j = 0; j < TALL; j++) { let all = 0; const from: [number, number, number][] = []; for (let k = -n; k <= n; k++) { const over = j + k < 0 || j + k >= TALL, y = j + k < 0 ? -1 - j - k : j + k >= TALL ? 2 * TALL - 1 - j - k : j + k, q = w[k + n]! * Math.cos(tilt(y)); from.push([y * WIDE, over ? WIDE / 2 : 0, q]); all += q; } for (let i = 0; i < WIDE; i++) { let a = 0; for (const [row, side, q] of from) a += q * mid[row + (i + side) % WIDE]!; out[j * WIDE + i] = a / all; } }
  return out;
}
const NEAR = .06, FAR = .4;
export interface TwoMaps { /** Close to the ground. */ near: Float64Array; /** Far out, where what rises from neighbours has run together. */ far: Float64Array }
/** Where its ice lies open, 0 to 1. */
export function patches(g: Pick<Giving, 'seed' | 'share'>): TwoMaps {
  const n = WIDE * TALL, h = Float64Array.from({ length: n }, (_, k) => fbm(at(k % WIDE, Math.floor(k / WIDE)), .75, 1, .7, .05, g.seed % 65536 + 300, .1)), area = Float64Array.from({ length: n }, (_, k) => Math.cos(tilt(Math.floor(k / WIDE))));
  // The height of noise over which that share of the ground lies.
  const all = [...h.keys()].sort((a, b) => h[b]! - h[a]!), whole = area.reduce((a, b) => a + b, 0); let sum = 0, over = 0; for (const k of all) { sum += area[k]!; over = h[k]!; if (sum >= g.share * whole) break; }
  const m = h.map(x => smooth(over - .12, over + .12, x)); return { near: spread(m, NEAR), far: spread(m, FAR) };
}
/** The coarse shape as the maps need it: how far its ground lies each way, and which way it faces there. Kept with the form: only the sun moves. */
interface Coarse { far: (d: V3) => number; p: V3[]; up: V3[] }
const shapes = new WeakMap<Form, Coarse>(), sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
function coarse(form: Form): Coarse {
  let c = shapes.get(form); if (c) return c;
  const N = 24, W = N + 1, t = new Float64Array(6 * W * W); for (let f = 0, k = 0; f < 6; f++) for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++, k++) t[k] = reach(form, direction(f, 2 * i / N - 1, 2 * j / N - 1));
  const far = (d: V3) => { const { face, u, v } = faceOf(d), x = (u + 1) / 2 * N, y = (v + 1) / 2 * N, i = Math.min(N - 1, Math.floor(x)), j = Math.min(N - 1, Math.floor(y)), s = x - i, q = y - j, k = (face * W + j) * W + i; return (t[k]! * (1 - s) + t[k + 1]! * s) * (1 - q) + (t[k + W]! * (1 - s) + t[k + W + 1]! * s) * q; }, p: V3[] = [], up: V3[] = [];
  for (let k = 0; k < WIDE * TALL; k++) {
    const d = at(k % WIDE, Math.floor(k / WIDE)), e1 = unit(cross(Math.abs(d[2]) < .9 ? [0, 0, 1] : [1, 0, 0], d)), e2 = cross(d, e1), on = (a: V3, s: number): V3 => { const q = unit([d[0] + s * a[0], d[1] + s * a[1], d[2] + s * a[2]]); return scale(q, far(q)); }, n = unit(cross(sub(on(e1, .06), on(e1, -.06)), sub(on(e2, .06), on(e2, -.06))));
    p.push(scale(d, far(d))); up.push(dot(n, d) < 0 ? scale(n, -1) : n);
  }
  shapes.set(form, c = { far, p, up }); return c;
}
/**
 * How much each place gives with its sun at `sun` (a unit vector on the ground's axes), over what ground square to the sun gives one radius from the middle; the dark side a fiftieth of that.
 * Ground nearer the middle has less of it to a solid angle, by the square.
 */
export function sunlit(g: Pick<Giving, 'form' | 'watts'>, sun: V3): TwoMaps {
  const { far, p, up } = coarse(g.form), most = iceGives(.96 * g.watts).kg, law = Array.from({ length: 33 }, (_, i) => iceGives(.96 * g.watts * i / 32).kg / most), m = new Float64Array(WIDE * TALL);
  for (let i = 0; i < m.length; i++) {
    const a = p[i]!, n = up[i]!; let lit = Math.max(dot(n, sun), 0); for (let k = 1; k <= 10 && lit > 0; k++) { const q: V3 = [a[0] + .22 * k * sun[0] + .04 * n[0], a[1] + .22 * k * sun[1] + .04 * n[1], a[2] + .22 * k * sun[2] + .04 * n[2]], l = len(q); if (l < far(scale(q, 1 / l))) lit = 0; }
    const x = lit * 32, z = Math.min(31, Math.floor(x)); m[i] = Math.max(.02, law[z]! + (x - z) * (law[z + 1]! - law[z]!)) * dot(a, a);
  }
  return { near: spread(m, NEAR), far: spread(m, FAR) };
}
/** Both maps as the shader reads them, four numbers a place: open ice near and far, what is sunlit near and far; then for each row the mean of its open ice, for where the turning has wound it up. */
export function comaMaps(ice: TwoMaps, lit: TwoMaps, out: Float32Array): void {
  for (let j = 0, k = 0; j < TALL; j++) { let row = 0; for (let i = 0; i < WIDE; i++, k++) { out.set([ice.near[k]!, ice.far[k]!, lit.near[k]!, lit.far[k]!], 4 * k); row += ice.far[k]!; } out[4 * (WIDE * TALL + j)] = row / WIDE; }
}
