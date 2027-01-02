import { failed, type Result } from '../../../core/result';
import { byName } from '../../../core/random/chain';
import { bodyOf } from '../../../makers/life/creatures/face';
import { makeProceduralCreatureBase } from '../../../makers/life/creatures/growth/grown-base';
import type { BodyBuildFault, GrownBody } from '../../../makers/life/creatures/growth/types';
import type { WorldPeopleRecord } from '../../../makers/built/settlements/people';
import type { Moment } from '../../../universe/time/clock';

export function peopleBody(people: WorldPeopleRecord, town: string, number: number, ageShare: number, sex: 'female' | 'male', moment: Moment): Result<GrownBody, BodyBuildFault> {
  const { baseRecord: base, causes } = people, inWater = base.environment.medium === 'water';
  const seed = byName(byName(people.peopleSeed, 'species', town), 'individual', String(number));
  const media = inWater ? { water: 0.55, climb: 0.45 } : { land: 0.55, climb: 0.45 };
  const legPairs = Math.max(1, Math.floor(base.body.limbs / 2));
  const design = makeProceduralCreatureBase(`people:${base.id}`, people.peopleSeed, { massKg: base.body.massKg, heightM: base.body.heightM, media, trophic: 'omnivore', legPairs });
  const built = bodyOf({
    id: `people:${base.id}`, seed: people.peopleSeed, design, media, massKg: base.body.massKg, heightM: base.body.heightM, trophic: 'omnivore',
    world: { gravityMS2: causes.gravityMs2, pressurePa: causes.pressurePa, oxygenShare: causes.oxygenFraction, temperatureK: causes.temperatureK, medium: inWater ? 'water' : 'air', imaginedLife: true },
  }, { id: `${town}#${number}`, seed, ageShare, sex }, moment);
  return built.ok ? built : failed(built.error);
}
