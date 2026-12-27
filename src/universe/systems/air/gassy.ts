/**
 * Stars whose look is their gas or their dust: which one a star is, from its mass, heat, light, age and turning, with what each kind needs beyond that. Kept records hold the numbers of cloud/stars-look-3 (scenes.py); others are drawn once
 * from the body's seed. [A]: chosen here.
 */
import { draw } from '../../../core/chain';
import * as det from '../../det';
import { clamp, ten } from '../chance';
import { DAY, G, luminosity, SUN_K, SUN_KG, SUN_M, type Body, type Spec, type StarSystem } from '../record';

export type Gassy =
  /** A hot star's wind: depth of its electrons, clumps, streams from bright patches. */ | { kind: 'wind'; depth: number; clump: number; streams: number }
  /** A Wolf-Rayet star: its wind hides it. */ | { kind: 'wolf-rayet'; depth: number; clump: number; streams: number }
  /** A star that turns nearly as fast as it can: flattened, hot at the poles, with a disc of its own gas where `disc` is over 0. */ | { kind: 'fast'; disc: number }
  /** A cool giant in its own dust: where that begins, radii; its depth; radii between two puffs. */ | { kind: 'dust'; from: number; depth: number; gap: number; bipolar: number }
  | { kind: 'brown'; /** K under and on its clouds */ deep: number; top: number; bands: number; lean: number; leanAt: number; oval: number; aurora: number }
  /** A white dwarf with a ring of torn asteroids: edges, radii of the star; depth. */ | { kind: 'rubble'; inner: number; outer: number; depth: number }
  /** The nebula it has thrown off: radius, pc. */ | { kind: 'nebula'; parsecs: number; depth: number };
/** Distance from the middle to the skin of a turning star where sin(colatitude) is s: 1 / r + o2 (r s)^2 / 2 = level. */
const skin = (o2: number, level: number, s: number) => { let lo = .05, hi = Math.min(3, det.cbrt(1 / Math.max(o2 * s * s, 1e-9))); for (let i = 0; i < 45; i++) { const m = (lo + hi) / 2; if (1 / m + .5 * o2 * (m * s) ** 2 > level) lo = m; else hi = m; } return (lo + hi) / 2; };
const meanSkin = (o2: number, level: number) => { let a = 0; const n = 64; for (let i = 0; i < n; i++) a += det.whole(skin(o2, level, Math.sqrt(1 - ((i + .5) / n) ** 2)), 3) / n; return det.cbrt(a); };
/** A star that turns this fast (o2: square of its turning over G M / R^3, R its mean radius) in mean radii: level of its skin, radius of the equator, mean pull (stars-close/shape.py, `rotating`). `share`: its turning over that of a body circling at its equator. */
export function flattened(o2: number): { o2: number; level: number; equator: number; pull: number; share: number } {
  let lo = 1, hi = 1.6; for (let i = 0; i < 36; i++) { const m = (lo + hi) / 2; if (meanSkin(o2, m) > 1) lo = m; else hi = m; } const level = (lo + hi) / 2, equator = skin(o2, level, 1); let pull = 0;
  for (let i = 0; i < 64; i++) { const z = (i + .5) / 64, s = Math.sqrt(1 - z * z), r = skin(o2, level, s); pull += Math.hypot(-s / (r * r) + o2 * r * s, z / (r * r)) / 64; }
  return { o2, level, equator, pull, share: Math.sqrt(o2 * det.whole(equator, 3)) };
}
/** Square of its turning in mean radii, for a star that turns at this share of what circles at its equator. */
export const turningOf = (share: number) => share ** 2 * det.whole(meanSkin(share ** 2, 1 + .5 * share ** 2), 3);
const own = (b: Pick<Body, 'mass' | 'radius' | 'day'>) => (2 * Math.PI / b.day) ** 2 * det.whole(b.radius, 3) / (G * b.mass);
/** Its turning as `turningOf` gives it, at most just under the fastest it can bear. */
export const turning = (b: Pick<Body, 'mass' | 'radius' | 'day'>) => Math.min(own(b), turningOf(.99));
/** Turning over that of what circles at its equator, 0 to 1. */
export const spinShare = (b: Pick<Body, 'mass' | 'radius' | 'day'>) => own(b) < 1e-3 ? Math.sqrt(own(b)) : flattened(turning(b)).share;
/** Depth of a hot star's wind in electrons, from its light: .035 at the 300 000 suns of the study's star; the wind goes as light^1.7 (Kudritzki and Puls 2000), the depth as wind over radius [A]. */
export const windDepth = (suns: number, radius: number) => clamp(.035 * det.pow(suns / 3e5, 1.7) * (12 / radius), .0005, .2);
/** What a star of the record is, if one of these. `seed`: its own. */
export function gassyOf(b: Body, seed: number): Gassy | null {
  const u = (use: string) => draw(seed, `gassy.${use}`), T = b.temperature, suns = luminosity(b) / (4 * Math.PI * SUN_M ** 2 * 5.670374419e-8 * det.whole(SUN_K, 4)), m = b.mass / SUN_KG, R = b.radius / SUN_M;
  if (b.compact?.kind === 'white dwarf') return !b.feeds && u('rubble') < .04 && T < 25000 ? { kind: 'rubble', inner: 14 + 8 * u('inner'), outer: 45 + 30 * u('outer'), depth: ten(-1 + 1.5 * u('depth')) } : null;      // one in some thirty has dust that is seen (Farihi 2016)
  if (b.make !== 'star' || b.compact || b.birth) return null;
  if (m < .075) return { kind: 'brown', deep: 1.19 * T, top: .985 * T, bands: 5 + 6 * u('bands'), lean: .1 + .35 * u('lean'), leanAt: 2 * Math.PI * u('lean-at'), oval: .22 + .2 * u('oval'), aurora: u('aurora') < .1 ? .4 + 1.2 * u('strong') : .03 };
  if (T > 28000) return { kind: 'wind', depth: windDepth(suns, R), clump: .5 + .5 * u('clump'), streams: 7 * u('streams') };
  // One hot star in five throws gas off (Be stars), all of them near the fastest turning.
  if (T > 10000 && spinShare(b) > .8) return { kind: 'fast', disc: u('disc') < .4 ? 1 + 9 * u('deep') : 0 };
  if (T < 3300 && suns > 3000) return { kind: 'dust', from: 4 + 3 * u('from'), depth: ten(-.6 + 1.1 * u('depth')), gap: 5 + 6 * u('gap'), bipolar: .8 * u('poles') };
  return null;
}
export interface KeptGassy { name: string; /** suns, suns, K */ mass: number; radius: number; kelvin: number; /** share of the fastest turning */ spin: number; gas: Gassy; seed: number; /** time of the pattern in the study's picture */ t: number }
export const GASSY = {
  'o-star': { name: 'O star with its wind', mass: 35, radius: 11, kelvin: 36000, spin: .55, gas: { kind: 'wind', depth: .035, clump: .8, streams: 5 }, seed: 9, t: 7.3 },
  'wolf-rayet': { name: 'Wolf-Rayet star', mass: 15, radius: 2, kelvin: 90000, spin: 0, gas: { kind: 'wolf-rayet', depth: 1.1, clump: 1.1, streams: 1.6 }, seed: 17, t: 9.1 },
  'wolf-rayet-nebula': { name: 'Nebula round a Wolf-Rayet star', mass: 15, radius: 2, kelvin: 60000, spin: 0, gas: { kind: 'nebula', parsecs: .5, depth: 1.3 }, seed: 7, t: 0 },
  'fast-star': { name: 'Fast flattened star', mass: 5, radius: 4, kelvin: 15500, spin: .955, gas: { kind: 'fast', disc: 9 }, seed: 12, t: 2.3 },
  'be-star': { name: 'Be star with its disc', mass: 7, radius: 4.5, kelvin: 17000, spin: .92, gas: { kind: 'fast', disc: 2.2 }, seed: 12, t: 2.3 },
  'carbon-star': { name: 'Carbon star in its dust', mass: 1.5, radius: 400, kelvin: 2600, spin: 0, gas: { kind: 'dust', from: 5, depth: 2.6, gap: 7.5, bipolar: .5 }, seed: 31, t: 2 },
  'brown-dwarf': { name: 'Brown dwarf', mass: .05, radius: .09, kelvin: 1305, spin: .3, gas: { kind: 'brown', deep: 1550, top: 1285, bands: 8, lean: .24, leanAt: -1.75, oval: .33, aurora: 1 }, seed: 12, t: 9 },
  'white-dwarf-rubble': { name: 'White dwarf with a ring of rubble', mass: .6, radius: .0125, kelvin: 17000, spin: .01, gas: { kind: 'rubble', inner: 17, outer: 62, depth: 2.2 }, seed: 5, t: 1 },
} satisfies Record<string, KeptGassy>;
export type GassyName = keyof typeof GASSY;
export const isGassy = (x: unknown): x is GassyName => typeof x === 'string' && Object.hasOwn(GASSY, x);
export function gassySystem(spec: Spec): StarSystem {
  const k: KeptGassy = GASSY[spec.compact as GassyName], mass = k.mass * SUN_KG, radius = k.radius * SUN_M, day = k.spin ? 2 * Math.PI / Math.sqrt(turningOf(k.spin) * G * mass / det.whole(radius, 3)) : 30 * DAY;
  return { spec, pairs: [], belts: [], bodies: [{ id: 'A', name: k.name, kind: 'star', make: 'star', about: null, orbit: null, mass, radius, temperature: k.kelvin, day, tilt: 0, lean: 0, turn: 0, locked: false, warmth: k.kelvin, air: 0, gas: k.gas, pattern: { seed: k.seed, t: k.t } }] };
}
