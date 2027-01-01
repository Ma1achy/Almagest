import { faceOf } from '../../../../core/math/geometry/cube';
import { two } from '../../../../core/math/det';
import { add, scale } from '../../../../core/math/vec';
import { bornIn, inParticleFrame, type BirthSite } from '../../../../makers/shared/particles/birth';
import { PARTICLE_DESIGNS } from '../../../../makers/shared/particles/designs';
import { meanParticleMassKg } from '../../../../makers/shared/particles/settled';
import type { ParticleSourceRecord } from '../../../../makers/shared/particles/types';
import { burstsOf } from '../../../../makers/land/waters/shore/bursts';
import { shoreLevel } from '../../../../makers/land/waters/shore/frame';
import type { ShoreMap } from '../../../../makers/land/waters/shore/solve';
import type { TileAt } from '../../../../universe/address/place-key';
import type { Moment } from '../../../../universe/time/clock';

// source: OURS, a reading of particles stands for a second, so what begins in the next one is told ahead
const AHEAD_S = 1.2;
// source: ESTIMATE, of the speed that throws the water up a wall this share carries it back off the wall
const BACK = 0.3;

export const shoreTileAt = (direction: BirthSite['anchor']['direction'], radiusM: number): TileAt => {
  const level = shoreLevel(radiusM), { face, u, v } = faceOf(direction), wide = two(level), at = (x: number) => Math.min(wide - 1, Math.floor((x + 1) / 2 * wide));
  return { face, level, i: at(u), j: at(v) };
};

// source: OURS, each wave that meets a wall is a source of spray of its own, which lasts as long as the wave takes to spend itself there and holds the water that it throws
export function burstsAt(site: BirthSite, map: ShoreMap, waterKgM3: number, now: Moment): ParticleSourceRecord[] {
  const { ground } = site.place, design = PARTICLE_DESIGNS.spray!, { emission } = design.parts;
  if (!ground) return [];
  const wide = two(ground.level), inside = (x: number, n: number) => Math.min(wide - 1, Math.floor((x + 1) / 2 * wide)) === n;
  return burstsOf(map, site.gravityMS2, now, emission.maxLifeS * (1 + emission.lifeJitter), AHEAD_S).flatMap(burst => {
    const { face, u, v } = faceOf(burst.direction);
    if (face !== ground.face || !inside(u, ground.i) || !inside(v, ground.j)) return [];
    const here: BirthSite = { ...site, place: { ...site.place, thing: ['burst', burst.named].join(' ') }, anchor: { ...site.anchor, direction: burst.direction }, widthM: burst.wideM };
    const made = bornIn(here, design, 0, burst.wideM, 0, 1);
    if (!made) return [];
    const thrown = add(scale(burst.direction, burst.speedMS), scale(burst.away, BACK * burst.speedMS));
    const source: ParticleSourceRecord = { ...made, epoch: burst.begins, durationS: burst.lastsS, parts: { ...made.parts,
      body: { ...made.parts.body, particleDensityKgM3: waterKgM3 },
      emission: { ...made.parts.emission, halfExtentM: [burst.wideM / 2, burst.wideM / 2, 0.3], initialVelocityMps: inParticleFrame(burst.direction, thrown), velocitySpreadMps: 0.35 * burst.speedMS,
        maxLifeS: Math.max(emission.maxLifeS, 2 * burst.speedMS / site.gravityMS2) } } };
    return [{ ...source, peakRatePerS: burst.waterM3 * waterKgM3 / meanParticleMassKg(source) / burst.lastsS }];
  });
}
