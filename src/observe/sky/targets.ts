/** Things people point at. Brightness and size as the common Messier and NGC lists print them (widths to where the eye or a plate loses them). */
import { ARCSEC2_PER_SR, blackBody, kelvinOf, lines, log10, ofSurface, type Spectrum } from '../light';
import type { Equatorial, PlanetName } from './ephemeris';

export type Kind = 'galaxy' | 'glowing gas' | 'reflecting dust' | 'star cluster' | 'star' | 'planet' | 'moon' | 'Milky Way';
export interface Target extends Equatorial {
  name: string; kind: Kind;
  /** Whole light, V. */ v: number;
  /** Degrees: long and short width. A star: none. */ size?: readonly [number, number];
  /** Bright middle: V a square arc second. Left out: twice the mean. */ middle?: number;
  bv?: number; planet?: PlanetName;
}
const t = (name: string, kind: Kind, raDeg: number, decDeg: number, v: number, longMin = 0, shortMin = longMin, more: Partial<Target> = {}): Target => ({ name, kind, raDeg, decDeg, v, ...(longMin ? { size: [longMin / 60, shortMin / 60] as const } : {}), ...more });
export const TARGETS: readonly Target[] = [
  t('Andromeda Galaxy (M31)', 'galaxy', 10.685, 41.269, 3.4, 178, 63, { bv: .9, middle: 18 }), t('Triangulum Galaxy (M33)', 'galaxy', 23.462, 30.66, 5.7, 71, 42, { bv: .55 }),
  t('Whirlpool Galaxy (M51)', 'galaxy', 202.47, 47.195, 8.4, 11, 7, { bv: .6 }), t('Large Magellanic Cloud', 'galaxy', 80.89, -69.76, .9, 645, 550, { bv: .5 }), t('Small Magellanic Cloud', 'galaxy', 13.19, -72.83, 2.7, 320, 185, { bv: .45 }),
  t('Orion Nebula (M42)', 'glowing gas', 83.822, -5.391, 4, 85, 60, { middle: 17 }), t('Lagoon Nebula (M8)', 'glowing gas', 270.92, -24.38, 6, 90, 40), t('Eagle Nebula (M16)', 'glowing gas', 274.7, -13.81, 6, 35, 28), t('Swan Nebula (M17)', 'glowing gas', 275.2, -16.17, 6, 20, 15),
  t('North America Nebula (NGC 7000)', 'glowing gas', 314.75, 44.37, 4, 120, 100), t('Dumbbell Nebula (M27)', 'glowing gas', 299.9, 22.72, 7.5, 8, 5.6), t('Ring Nebula (M57)', 'glowing gas', 283.4, 33.03, 8.8, 1.4, 1), t('Crab Nebula (M1)', 'glowing gas', 83.63, 22.015, 8.4, 6, 4),
  t('Pleiades (M45)', 'star cluster', 56.75, 24.12, 1.6, 110, 110, { bv: 0 }), t('Beehive (M44)', 'star cluster', 130.1, 19.67, 3.7, 95), t('Hercules Cluster (M13)', 'star cluster', 250.42, 36.46, 5.8, 20), t('Omega Centauri', 'star cluster', 201.7, -47.48, 3.9, 36), t('Double Cluster', 'star cluster', 34.75, 57.13, 3.7, 60, 30),
  t('Milky Way core', 'Milky Way', 266.42, -29.01, -1, 1200, 600), t('Milky Way in Cygnus', 'Milky Way', 305, 40, 0, 1200, 600), t('Milky Way in Orion and Monoceros', 'Milky Way', 95, 0, 1, 1200, 600),
  ...(['venus', 'mars', 'jupiter', 'saturn', 'mercury', 'uranus', 'neptune'] as const).map(p => t(p[0]!.toUpperCase() + p.slice(1), 'planet', 0, 0, 0, 0, 0, { planet: p, bv: p === 'mars' ? 1.36 : .8 })),
];
export const findTarget = (text: string) => { const q = text.toLowerCase(); return TARGETS.find(x => x.name.toLowerCase() === q) ?? TARGETS.find(x => x.name.toLowerCase().includes(q)); };

/** Photons of a nebula like Orion's for each photon of H-beta (ratios of energy: H-alpha 3.2 as reddened, [O III] 5007 3, [O II] 1.2, [N II] .6: from memory of optical surveys). */
export const NEBULA_LINES: readonly (readonly [number, number])[] = ([[372.8, 1.2], [434, .45], [486.1, 1], [495.9, 1], [500.7, 3], [587.6, .15], [656.3, 3.2], [658.4, .6], [671.7, .06]] as const).map(([nm, energy]) => [nm, energy * nm / 486.1] as const);
export const NEBULA = lines(NEBULA_LINES);
/** Shape of a target's light. */
export const shapeOf = (x: Target): Spectrum => x.kind === 'glowing gas' ? NEBULA : blackBody(kelvinOf(x.bv ?? .7));
/** V a square arc second: mean over the whole, and the bright middle. */
export function surfaceOf(x: Target): { mean: number; middle: number } | null {
  if (!x.size) return null;
  const mean = x.v + 2.5 * log10(Math.PI / 4 * x.size[0] * x.size[1] * 3600 ** 2);
  return { mean, middle: x.middle ?? mean - .75 };
}
export const glowOf = (x: Target, v: number) => ofSurface(shapeOf(x), v);
export { ARCSEC2_PER_SR };
