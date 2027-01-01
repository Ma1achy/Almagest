import { len } from '../../core/math/vec';
import type { CometInScene } from '../../engine/simulate/worlds/scene';
import { comesOff } from '../../makers/cosmos/small-bodies/comet';
import { cometStateOf, starOver } from '../../makers/cosmos/small-bodies/comet-now';
import { tailAxes } from '../../makers/cosmos/small-bodies/tails/axes';
import type { StarSystem } from '../../universe/systems/record';
import type { SceneOrbits } from './placement';

// source: OURS, a comet that gives less than this has no tail to see, and light of one is followed so far
const LEAST_KG_S = .1, SEEN_M = 1e10;

export function cometsPart(system: StarSystem, { flip, positionM, moment }: SceneOrbits): CometInScene[] {
  return system.bodies.flatMap(body => {
    const state = body.kind === 'comet' ? cometStateOf(system, body, moment) : undefined, star = state && starOver(system, body);
    if (!state || !star) return [];
    const { seed, radiusM, starWatts, starKg, fromStarM, velocityMs } = state, tail = { seed, radiusM, starWatts, starKg, fromStarM, velocityMs };
    if (!(comesOff(tail, len(fromStarM)).dustKgS > LEAST_KG_S)) return [];
    return [{ id: body.id, position: positionM(body.id), tail, axes: tailAxes(tail).map(flip), star: { kelvin: star.temperature, radiusM: star.radius, watts: starWatts }, brightM: SEEN_M }];
  });
}
