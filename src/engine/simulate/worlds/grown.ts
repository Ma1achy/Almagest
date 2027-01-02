import { luminosityW, starIrradianceWm2 } from '../../../core/physics/light/stellar';
import { solvents } from '../../../core/physics/matter/solvents';
import { surfaceHeat } from '../../../makers/cosmos/interiors/heat';
import { insideInputFromBody } from '../../../makers/cosmos/interiors/face';
import type { Kelvin, Radians, WattsPerM2 } from '../../../core/units';
import { bodyOf, gravity, starsUnder, type Body, type StarSystem } from '../../../universe/systems/record';
import type { GrownWorld } from '../../../makers/land/planet-sites/made';

const round = (x: number) => Number(x.toPrecision(4));
export function tide(s: StarSystem, b: Body): number {
  if (b.kind !== 'moon' || !b.orbit || !b.about) return 0;
  return b.tide ?? surfaceHeat(insideInputFromBody(s, b)).tidalFluxWm2;
}
// source: Stefan–Boltzmann law and geometric dilution
export const sunFluxWm2 = (sun: Body, distanceM: number) => starIrradianceWm2(sun.radius, sun.temperature, distanceM);

export function sunOver(s: StarSystem, b: Body): { T: Kelvin; flux: WattsPerM2; radius: Radians } {
  let home = b, a = b.orbit?.a ?? 1.5e11;
  while (home.kind !== 'star' && home.about) { const up = bodyOf(s, home.about);
  if (!up || up.kind === 'star') break;
  home = up;
  a = home.orbit?.a ?? a; }
  const suns = home.about ? starsUnder(s, home.about) : [],
    sun = suns.sort((x, y) => luminosityW(y.radius, y.temperature) - luminosityW(x.radius, x.temperature))[0] ?? s.bodies.find(x => x.kind === 'star')!;
  return { T: round(sun.temperature), flux: round(sunFluxWm2(sun, a)), radius: round(Math.asin(Math.min(1, sun.radius / a))) };
}
export const noon = (star: { T: Kelvin; radius: Radians }): Kelvin => .985 * star.T * Math.sqrt(star.radius);
const MELTS_K = solvents.rock.melt, SEA_K = 2100;
const VENTS_W_M2 = .8, EUROPA_W_M2 = .05;
export function groundLaw(s: StarSystem, b: Body, oldest: number, icy = b.make === 'ice'): GrownWorld | null {
  const star = sunOver(s, b),
    of = (grown: GrownWorld['grown'], age: number, axis?: [number, number, number]): GrownWorld => ({
      grown,
      radiusM: b.radius,
      gravity: round(gravity(b)),
      age: round(age),
      star,
      ...axis ? { axis } : {} }),
    warm = tide(s, b);
  if (icy) return of('ice', Math.min(oldest, Math.max(.005, .06 * EUROPA_W_M2 / Math.max(warm, 1e-9))));
  if (b.make === 'cloud') return b.surfaceWarmthK === undefined || b.surfaceWarmthK >= MELTS_K ? of('lava', .5) : null;
  if (b.make !== 'rock') return null;
  if (warm > VENTS_W_M2) return of('io', .001);
  if (b.locked && b.kind === 'planet' && noon(star) > MELTS_K) return of(noon(star) > SEA_K ? 'magma' : 'lava', .05, [1, 0, 0]);
  if (b.air >= 50 || b.kind === 'dwarf') return null;
  // source: Wieczorek et al. 2013, the crust of the Moon is thinner on the side it turns to its planet, along x here; ESTIMATE that it is so for other locked bodies, and that a ground which nothing wears is as old as the Moon's, 4.07 of 4.57 Gyr
  return of('moon', Math.max(oldest, Math.min(4.07, .89 * s.spec.age)), b.locked ? [1, 0, 0] : undefined);
}
