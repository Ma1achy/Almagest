import { broken } from '../../../../src/core/result';
import { FarStars } from '../../../../src/search/distance/far';
import { openCatalogue, keyOf } from '../../../../src/universe/catalogue';
import type { AgeState } from '../../../../src/universe/ages/face';
import type { Face } from '../../../../src/universe/address/faces';
import { placeKey } from '../../../../src/universe/address/place-key';
import { ageMyrAtMoment, momentAtAgeMyr, systemAt } from '../../../../src/universe/births/face';
import { ysoClassAt } from '../../../../src/universe/births/infall';
import type { Address } from '../../../../src/universe/interface';
import { NONE } from '../../../../src/universe/common';
import { YEAR_STEPS } from '../../../../src/universe/time/clock';
import { momentFromDeltaGyr, nowAt } from '../../../../src/universe/time/now';
import { valueOf } from '../../names/value';

// source: the galaxy used by the original seed-one catalogue journey.
const galaxy: Address = { level: 10, cell: [297, 449, 222], path: [0] };

export async function catalogueJourney(ages: Face<AgeState>) {
  const field = valueOf(new FarStars(openCatalogue({ seed: 1 }), 1).open(galaxy));
  for (const candidate of field.ring([0, 0, 0], 1)) {
    if (candidate.dead) continue;
    const address = placeKey({ galaxy: keyOf(galaxy), star: candidate.in });
    const journey = await lifeJourney(ages, address);
    if (journey) return journey;
  }
  return broken('Choose a catalogue sample containing a living star with a dated white dwarf');
}

export async function lifeJourney(ages: Face<AgeState>, address: string) {
  const today = valueOf(await ages.of({ address, moment: 0n }));
  const { star, born, system } = today;
  if (born === null || star?.stage !== 'main-sequence' || star.remnantKind !== 'white dwarf' || !system || system.system.pairs.length) return;
  const giant = born + momentFromDeltaGyr(star.dates.giantTipGyr);
  const death = today.changes.find(event => event.what === 'planetary nebula' && event.moment > giant);
  if (!death || !nowAt(NONE, death.moment + YEAR_STEPS).ok) return;
  const formation = valueOf(systemAt(system.system.spec, 0n));
  const dispersal = formation.events.find(event => event.kind === 'disc-dispersed');
  if (!dispersal) return;
  const disc = dispersal.peakMoment - YEAR_STEPS;
  if (ysoClassAt(ageMyrAtMoment(formation.birthMoment, disc), dispersal.ageMyr) !== 'transition') return;
  const cloud = momentAtAgeMyr(formation.birthMoment, -formation.cloud.freeFallMyr / 2);
  const dates: readonly [bigint, bigint, bigint, bigint, bigint] = [cloud, disc, 0n, giant, death.moment + YEAR_STEPS];
  return { address, dates, spec: system.system.spec };
}
