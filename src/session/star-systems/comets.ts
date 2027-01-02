import { len } from '../../core/math/vec';
import type { CometInScene } from '../../engine/simulate/worlds/scene';
import { comesOff, dustSpeedMs, GRAINS_M, THIN } from '../../makers/cosmos/small-bodies/comet';
import { cometStateOf, starOver } from '../../makers/cosmos/small-bodies/comet-now';
import { tailAxes } from '../../makers/cosmos/small-bodies/tails/axes';
import { solarLuminosityW } from '../../core/physics/constants';
import { LEAST_GLOW } from '../../kinds/cosmos/birth-disc/from-birth';
import { AU, type StarSystem } from '../../universe/systems/record';
import type { SceneOrbits } from './placement';

// source: OURS, the light of a tail is followed no farther than this
const MOST_M = 1e10;
const MIDDLE_GRAIN_M = Math.sqrt(GRAINS_M[0] * GRAINS_M[1]);
// source: what leaves a comet evenly at one speed v lies Q / (4 v r) deep at a distance r beside it; OURS, it is seen as far as it glows like the faintest belt that is drawn. eso.org/public/news/eso0328: Halley at 28 au, a point without coma or tail after nearly nine hours of the VLT
export function seenReachM(tail: CometInScene['tail']): number {
  const distanceM = len(tail.fromStarM), off = comesOff(tail, distanceM), speedMs = dustSpeedMs(off, tail.radiusM, MIDDLE_GRAIN_M);
  if (!(speedMs > 0)) return 0;
  const sunned = tail.starWatts / solarLuminosityW * (AU / distanceM) ** 2;
  return Math.min(MOST_M, off.dustKgS * THIN / (4 * speedMs) * sunned / LEAST_GLOW);
}

export function cometsPart(system: StarSystem, { flip, positionM, moment }: SceneOrbits): CometInScene[] {
  return system.bodies.flatMap(body => {
    const state = body.kind === 'comet' ? cometStateOf(system, body, moment) : undefined, star = state && starOver(system, body);
    if (!state || !star) return [];
    const { seed, radiusM, starWatts, starKg, fromStarM, velocityMs } = state, tail = { seed, radiusM, starWatts, starKg, fromStarM, velocityMs };
    const brightM = seenReachM(tail);
    if (!(brightM > radiusM)) return [];
    return [{ id: body.id, position: positionM(body.id), tail, axes: tailAxes(tail).map(flip), star: { kelvin: star.temperature, radiusM: star.radius, watts: starWatts }, brightM }];
  });
}
