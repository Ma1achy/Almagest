import type { Kelvin, Radians, WattsPerM2 } from '../../../core/units';
import { STEFAN, bodyOf, gravity, massOf, periodOf, starsUnder, type Body, type StarSystem } from '../../../universe/systems/record';
import type { GrownWorld } from '../../../makers/land/planet-sites/made';

const G = 6.6743e-11, round = (x: number) => Number(x.toPrecision(4));
/** Heat that a parent's tide makes in a locked moon on an uneven orbit, W m-2 of its surface: 21/2 k2/Q G M2 R5 n e2 / a6, with k2/Q of Io, .015 (Peale et al. 1979). */
export function tide(s: StarSystem, b: Body): number {
  if (b.kind !== 'moon' || !b.orbit || !b.about) return 0; const M = massOf(s, b.about), a = b.orbit.a, n = 2 * Math.PI / periodOf(s, b.id);
  return 10.5 * .015 * G * M * M * b.radius ** 5 * n * b.orbit.e ** 2 / a ** 6 / (4 * Math.PI * b.radius ** 2);
}
// source: Stefan–Boltzmann law and geometric dilution
export const sunFluxWm2 = (sun: Body, distanceM: number) => STEFAN * sun.temperature ** 4 * (sun.radius / distanceM) ** 2;

export function sunOver(s: StarSystem, b: Body): { T: Kelvin; flux: WattsPerM2; radius: Radians } {
  let home = b, a = b.orbit?.a ?? 1.5e11;
  while (home.kind !== 'star' && home.about) { const up = bodyOf(s, home.about);
  if (!up || up.kind === 'star') break;
  home = up;
  a = home.orbit?.a ?? a; }
  const suns = home.about ? starsUnder(s, home.about) : [],
    sun = suns.sort((x, y) => y.radius ** 2 * y.temperature ** 4 - x.radius ** 2 * x.temperature ** 4)[0] ?? s.bodies.find(x => x.kind === 'star')!;
  return { T: round(sun.temperature), flux: round(sunFluxWm2(sun, a)), radius: round(Math.asin(Math.min(1, sun.radius / a))) };
}
export const noon = (star: { T: Kelvin; radius: Radians }): Kelvin => .985 * star.T * Math.sqrt(star.radius);
const MELTS_K = 1400, SEA_K = 2100;
const VENTS_W_M2 = .8, EUROPA_W_M2 = .05;
export function groundLaw(s: StarSystem, b: Body, oldest: number): GrownWorld | null {
  const star = sunOver(s, b),
    of = (grown: GrownWorld['grown'], age: number, axis?: [number, number, number]): GrownWorld => ({
      grown,
      radiusM: b.radius,
      gravity: round(gravity(b)),
      age: round(age),
      star,
      ...axis ? { axis } : {} }),
    warm = tide(s, b);
  if (b.make === 'ice') return of('ice', Math.min(oldest, Math.max(.005, .06 * EUROPA_W_M2 / Math.max(warm, 1e-9))));
  if (b.make === 'cloud') return of('lava', .5);
  if (b.make !== 'rock') return null;
  if (warm > VENTS_W_M2) return of('io', .001);
  if (b.locked && b.kind === 'planet' && noon(star) > MELTS_K) return of(noon(star) > SEA_K ? 'magma' : 'lava', .05, [1, 0, 0]);
  return b.air < 50 && b.kind !== 'dwarf' ? of('moon', oldest) : null;
}
