import { broken } from '../../../core/result';
import { solveBodyEnvironment } from '../../../makers/cosmos/magnetism/face';
import { makeSystem } from '../../../universe/systems/make';
import { stars, type StarSystem } from '../../../universe/systems/record';
import { steps, YEAR_S, type Moment } from '../../../universe/time/clock';
import { assembleStarLifeFace, type StarLifeFace } from '../../../makers/life/star-life/face';
import { NEIGHBOURS_NEEDED_PC, queryNearbyOrigins, spreadToStarAt, type SpreadArrival } from '../../../makers/life/star-life/growth/spread';
import type { Vec3 } from '../../../makers/life/star-life/growth/surface-noise';
import { evaluateHostSuitability, starHostFromSystem, type StarHost } from '../../../makers/life/star-life/spread/host';

// source: tests/unit/engine/render/star-life/seeded-proofs.test.ts, the first system of like age and mass to the Sun with a warm world of carbon dioxide for them to breed at, an origin near it in the galaxy 10/273/448/247/0 of universe 1, and the year in which most of its star is covered
const SYSTEM_SEED = 13, GALAXY_SEED_AT: Vec3 = [-550, 0, 0], PEAK: Moment = 386838251089298366464n, ASKED: Moment = steps(9000 * YEAR_S);
const HOW = { imagined: 1, peoples: 0 };

export interface SeededBloom { readonly system: StarSystem; readonly host: StarHost; readonly face: StarLifeFace; readonly arrival: SpreadArrival; readonly moment: Moment }

export function seededBloom(galaxySeed: number): SeededBloom {
  const system = makeSystem({ seed: SYSTEM_SEED, mass: 1, age: 4.6, metals: 0 }), star = stars(system)[0]!;
  const magnetic = solveBodyEnvironment(system, star.id, 0n);
  if (!magnetic.ok || magnetic.value.kind !== 'star') broken('The star of the bloom has a field');
  const found = starHostFromSystem(system, star.id, { magneticDipoleG: magnetic.value.field.surfaceEquatorialDipoleT * 1e4, spotCoverShare: magnetic.value.activity.spotCoverShare });
  const origins = queryNearbyOrigins(galaxySeed, GALAXY_SEED_AT, ASKED, HOW), origin = origins.ok ? origins.value.find(({ born }) => born < ASKED - steps(5000 * YEAR_S)) : undefined;
  if (!found || !origin) broken('The star of the bloom can host the life, and an origin stands near it');
  const [x, y, z] = origin.at, host: StarHost = { ...found, gasPerCm3: .1 };
  const arrival = spreadToStarAt({
    galaxySeed, how: HOW, starPositionPc: [x + .25, y, z], host, moment: PEAK, neighboursWithinPc: NEIGHBOURS_NEEDED_PC,
    neighbours: [{ host: { ...host, starSeed: (host.starSeed ^ 0x101) >>> 0 }, positionPc: origin.at }],
  }, [origin]);
  if (!arrival.ok || !arrival.value) broken('The life has reached the star of the bloom');
  const face = assembleStarLifeFace({ host, suitability: evaluateHostSuitability(host, HOW), arrival: arrival.value, moment: PEAK });
  if (face.stage !== 'bloom') broken('The life covers the star of the bloom at its peak');
  return { system, host, face, arrival: arrival.value, moment: PEAK };
}
