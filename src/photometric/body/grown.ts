/**
 * Which ground a world of a star system has that no living planet covers: laws of the old makers (land/made.ts, GrownWorld), chosen by its causes. Ice cracks and flows where a parent's tide warms it and keeps
 * its craters where nothing does; rock that a tide melts is covered by vents, as Io; the day side of a world locked to a near star melts. What lies where follows from the seed of its land.
 */
import { childOf } from '../../core/chain';
import { bodyOf, gravity, massOf, periodOf, starsUnder, type Body, type StarSystem } from '../../universe/systems/record';
import type { GrownWorld } from './land/made';

const G = 6.6743e-11, SIGMA = 5.670374419e-8, round = (x: number) => Number(x.toPrecision(4));
/** Heat that a parent's tide makes in a locked moon on an uneven orbit, W m-2 of its surface: 21/2 k2/Q G M2 R5 n e2 / a6, with k2/Q of Io, .015 (Peale et al. 1979). */
export function tide(s: StarSystem, b: Body): number {
  if (b.kind !== 'moon' || !b.orbit || !b.about) return 0; const M = massOf(s, b.about), a = b.orbit.a, n = 2 * Math.PI / periodOf(s, b.id);
  return 10.5 * .015 * G * M * M * b.radius ** 5 * n * b.orbit.e ** 2 / a ** 6 / (4 * Math.PI * b.radius ** 2);
}
/** The sun that gives it most light: temperature, W m-2 there, angular radius. */
export function sunOver(s: StarSystem, b: Body): { T: number; flux: number; radius: number } {
  let home = b, a = b.orbit?.a ?? 1.5e11; while (home.kind !== 'star' && home.about) { const up = bodyOf(s, home.about); if (!up || up.kind === 'star') break; home = up; a = home.orbit?.a ?? a; }
  const suns = home.about ? starsUnder(s, home.about) : [], sun = suns.sort((x, y) => y.radius ** 2 * y.temperature ** 4 - x.radius ** 2 * x.temperature ** 4)[0] ?? s.bodies.find(x => x.kind === 'star')!;
  return { T: round(sun.temperature), flux: round(SIGMA * sun.temperature ** 4 * (sun.radius / a) ** 2), radius: round(Math.asin(Math.min(1, sun.radius / a))) };
}
/** Warmth of black ground right under the sun, K. */
export const noon = (star: { T: number; radius: number }) => .985 * star.T * Math.sqrt(star.radius);
/** Rock runs from this warmth on, K; from the second on so much of it that a sea of it covers the day side. */
const MELTS = 1400, SEA = 2100;
/** Tide that covers a rocky moon with vents, W m-2; and that of Europa, whose ice is some 60 million years old. */
const VENTS = .8, EUROPA = .05;
/** Null: the dry ground of land/relief.ts. */
export function groundLaw(s: StarSystem, b: Body, oldest: number): GrownWorld | null {
  const star = sunOver(s, b), of = (grown: GrownWorld['grown'], age: number, axis?: [number, number, number]): GrownWorld => ({ grown, radiusM: b.radius, gravity: round(gravity(b)), age: round(age), star, ...axis ? { axis } : {} }), warm = tide(s, b);
  if (b.make === 'ice') return of('ice', Math.min(oldest, Math.max(.005, .06 * EUROPA / Math.max(warm, 1e-9))));
  if (b.make === 'cloud') return of('lava', .5);
  if (b.make !== 'rock') return null;
  if (warm > VENTS) return of('io', .001);
  // A locked ball turns the same face to its parent for ever: that face lies toward +x of its ground (systems/orbit.ts, turnOf).
  if (b.locked && b.kind === 'planet' && noon(star) > MELTS) return of(noon(star) > SEA ? 'magma' : 'lava', .05, [1, 0, 0]);
  // Under almost no air small hits have beaten the crust to flour, and lava once filled the lowest of it.
  return b.air < 50 && b.kind !== 'dwarf' ? of('moon', oldest) : null;
}
/** Seed of what the land of a dry world is laid out by (land/relief.ts, Layout). */
export const layoutSeed = (land: number): number => childOf(land, 'land', 1);
