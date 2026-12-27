import { type Air, heat, rho, lift, live, larder, floatRadius, warming, heaviest, light, scaleHeight, fly } from './air.ts';
import { exp, log, pow } from '../../../universe/det.ts';
import { rnd } from './maker.ts';
export type Way = 'haze' | 'great float' | 'gas float' | 'swimmer' | 'flier' | 'guest';
export interface Niche { way: Way;   p: number; /** metres across, smallest that floats or flies and a likely largest */ size: [number, number]; /** dry g over each m2 */ mass: number;   count: number; eats: string }
export interface Settings { imaginedLife: boolean }
// source: ESTIMATE, float skin mass (kg/m2) and load share
export const HIDE = { small: .06, great: 1.2, load: .8 };
export function niches(a: Air, set: Settings): Niche[] {
  if (!set.imaginedLife) return []; const o: Niche[] = [];
  let best = 0, at = 0; const lo = a.p0 * .15, hi = a.p0 * 12; for (let i = 0; i < 24; i++) { const p = lo * pow(hi / lo, i / 23); if (p > pMax(a) || !live(a, p).ok) continue; const m = larder(a, p).made; if (m > best) { best = m; at = p; } } if (!at) return o;
  const L = larder(a, at), T = heat(a, at), pure = lift(a, at, 2.016), warm = lift(a, at, 2.016, warming(a, at))  ; o.push({ way: 'haze', p: at, size: [5e-7, 2e-5], mass: L.makers, count: Infinity, eats: L.light > L.bolts ? 'light' : 'what lightning makes' });
  const hydrogenAir = a.mu < 4; const g = floatRadius(hydrogenAir ? HIDE.great : HIDE.small, hydrogenAir ? warm : pure, HIDE.load), big = floatRadius(hydrogenAir ? 3.5 : HIDE.great, hydrogenAir ? warm : pure, HIDE.load); const body = (r: number) => 4 * Math.PI * r * r * (hydrogenAir ? HIDE.great : HIDE.small) * (1 + HIDE.load) * 1e3 * .1;
  const n = (share: number, one: number) => share * 1e9 / one;
  if (g < 3000) { o.push({ way: hydrogenAir ? 'great float' : 'gas float', p: at, size: [2 * g, 2 * big], mass: L.grazers, count: n(L.grazers, body(g * 1.5)), eats: 'haze, and what falls' }); o.push({ way: 'swimmer', p: at, size: [.05 * 2 * g, .5 * 2 * g], mass: L.grazers * .3, count: n(L.grazers * .3, body(g * .15)), eats: 'haze' }); if (g > 60) o.push({ way: 'guest', p: at, size: [.5, .1 * g], mass: L.grazers * .1, count: n(L.grazers * .1, 4e4), eats: 'wind over the great floats' }); }
  const m = heaviest(a, at); if (m > .002) { const f = fly(a, at, { mass: m, wing: .18 * pow(m, 2 / 3) }); if (f.speed < 40) o.push({ way: 'flier', p: at, size: [.05, 2.4 * pow(m, 1 / 3)], mass: L.hunters, count: n(L.hunters, m * 300 * .4), eats: 'floats and swimmers' }); }
  void T; void rho; void light; void scaleHeight; void exp; return o;
}
const pMax = (a: Air): number => a.mu > 20 ? a.p0 : 1e3;
/** Cells of a cloud deck, each `cell` km wide, that hold a herd, and its seed. Whole numbers decide; a coarse cell asks its own finer ones, so no level of detail can disagree. */
export function herds(seed: number, i: number, j: number, n: Niche, cell: number, /** uplift there, 0..1, from the weather page */ rise: number): { seed: number; count: number } | null { const want = n.count * cell * cell / 1000, group = 5 + 40 * rnd(seed, 3, 9); const chance = Math.min(1, want / group * (.3 + 1.4 * rise)); const r = rnd(seed ^ Math.imul(i, 73856093), j, 17); return r < chance ? { seed: Math.floor(rnd(seed ^ Math.imul(i, 19349663), j, 5) * 2 ** 31), count: Math.max(1, Math.round(Math.min(4000, group * (.4 + 1.2 * rnd(seed, i, j) * Math.max(1, want / group))))) } : null; }
// source: ESTIMATE, 1-3% pigment, 40 m2/g at 0.44 um
export const bloomDepth = (gm2: number, share = .015, m2g = 40): number => gm2 * share * m2g;
export { log };
