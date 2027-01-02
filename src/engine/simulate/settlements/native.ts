import { BoundedMap } from '../../../core/memory/cache';
import { failed, succeeded } from '../../../core/result';
import { deriveWorldPeople, isWorldHabitableForPeople, mayRaisePeople, settledWarmthFits } from '../../../makers/built/settlements/people';
import type { NativePeople } from '../../../makers/built/settlements/gives';
import { evaluateCivilisationAt } from '../../../makers/built/settlements/people/evaluate';
import { celsiusToKelvin } from '../../../makers/built/settlements/units';
import type { ToolUseOrigin } from '../../../makers/life/biospheres/gives';
import type { Answer, AnswerFault, Face, Take, UniverseAsked } from '../../../universe/address/faces';
import { carried } from '../../../universe/common';
import type { Moment } from '../../../universe/time/clock';
import { atPlace } from '../../run/fields/addressed';
import { answerWords } from './face-fault';
import { habitatAt } from './habitat';
import { lifeHistory } from './life-history';

function firstLineage(origins: readonly ToolUseOrigin[], moment: Moment): ToolUseOrigin | undefined {
  let first: ToolUseOrigin | undefined;
  for (const origin of origins) {
    if (origin.since > moment) continue;
    if (origin.evidence && !settledWarmthFits(celsiusToKelvin(origin.evidence.meanWarmthC))) continue;
    if (!first || origin.since < first.since || (origin.since === first.since && origin.speciesId < first.speciesId)) first = origin;
  }
  return first;
}

function originRefusal(fault: AnswerFault, lineage: ToolUseOrigin): Answer<never> {
  if (fault.kind !== 'nothing-there') return failed(fault);
  return failed({ kind: 'outside-law', law: 'native origin',
    says: `The recorded origin of ${lineage.speciesId} could not be read. ${answerWords(fault)}.` });
}

function census(people: NativePeople, moment: Moment): Answer<NativePeople> {
  const { alive, populationCount, stage } = evaluateCivilisationAt(people, moment);
  return succeeded({ ...people, census: { alive, populationCount, stage } });
}

export async function openNativePeoples(take: Take, { seed, how }: UniverseAsked): Promise<Face<NativePeople>> {
  // source: same world history budget as session/life-web/lineages.ts.
  const origins = new BoundedMap<string, NativePeople>(64);
  return { async of(asked): Promise<Answer<NativePeople>> {
    const absent = (what: string): Answer<never> => failed({ kind: 'nothing-there', address: asked.address, what });
    const ages = await atPlace(take, 'ages', asked);
    if (!ages.ok) return ages;
    const { body, system } = ages.value;
    if (!body || !system || (body.kind !== 'planet' && body.kind !== 'moon')) return absent('a world for native peoples');
    if (body.air === 0) return absent('air for native peoples on this surface');
    if (!mayRaisePeople({ air: body.air, ageGyr: ages.value.ageGyr })) return absent('air or an age for native peoples');
    if (carried(system.system, body, 'peoples', how) === null) return absent('native peoples at this rarity');
    const life = await atPlace(take, 'life', asked);
    if (!life.ok) return life;
    const { evolution } = life.value;
    if (!evolution) return failed({ kind: 'part-not-in-yet', what: 'dated stages of life' });
    const { complexLifeSince, toolUsers } = evolution;
    if (complexLifeSince === null || asked.moment < complexLifeSince) return absent('complex life at this date');
    if (!toolUsers) return failed({ kind: 'part-not-in-yet', what: 'dated tool-using lineages in the life web' });
    if (!toolUsers.ok) return toolUsers;
    const lineage = firstLineage(toolUsers.value, asked.moment);
    if (!lineage) return absent('a temperate home for a fed social lineage with a grip and enough surviving teachers and generations for tools');
    const origin = { ...asked, moment: lineage.since };
    const changes = await atPlace(take, 'changes', origin);
    if (!changes.ok) return changes;
    const key = JSON.stringify([origin.address, String(origin.moment), lineage.speciesId, changes.value.version]);
    const known = origins.get(key);
    if (known) return census(known, asked.moment);
    const foundingLife = origin.moment === asked.moment ? life : await atPlace(take, 'life', origin);
    if (!foundingLife.ok) return originRefusal(foundingLife.error, lineage);
    let localK: number | undefined;
    if (lineage.evidence) {
      const web = foundingLife.value.web(lineage.evidence.spot);
      if (!web.ok) return originRefusal(web.error, lineage);
      const founder = web.value.species.find(animal => animal.record.id === lineage.speciesId);
      if (!founder || !web.value.place.dry) {
        return failed({ kind: 'part-not-in-yet', what: `founding habitat for ${lineage.speciesId}` });
      }
      if (!(founder.eatsGM2Yr > 0 && founder.densityPerM2 > 0)) return absent('a fed founding population');
      localK = celsiusToKelvin(web.value.place.dry.meanWarmthC);
    }
    const history = await lifeHistory(foundingLife.value);
    if (!history.ok) return history;
    const causes = await habitatAt(take, origin, seed, history.value);
    if (!causes.ok) return originRefusal(causes.error, lineage);
    const imagined = how.imagined > 0;
    const water = await atPlace(take, 'waters', origin);
    if (!water.ok) return originRefusal(water.error, lineage);
    const supply = await water.value.supply?.();
    if (supply && !supply.ok && supply.error.kind !== 'part-not-in-yet') return originRefusal(supply.error, lineage);
    const left = supply?.ok ? supply.value.afterUse : undefined;
    if (left && !left.ok && left.error.kind !== 'part-not-in-yet') return originRefusal(left.error, lineage);
    const { gives } = causes.value;
    const home = { ...causes.value, foundingTemperatureK: localK,
      gives: gives && left?.ok ? { ...gives, availableRunoffM3Yr: left.value.availableM3Yr } : gives };
    const habitat = isWorldHabitableForPeople(home, imagined);
    if (!habitat.fit || habitat.origin !== 'native') return absent('a native habitat (' + habitat.reason + ', ' + (home.foundingTemperatureK ?? home.temperatureK) + ' K, ' + causes.value.pressurePa + ' Pa, water ' + causes.value.waterShare + ', oxygen ' + causes.value.oxygenFraction + ')');
    const people = deriveWorldPeople(home, {
      peoplesRarity: how.peoples, includeOtherSocieties: imagined, referenceOriginMoment: lineage.since,
    });
    if (!people) return absent('wild food to support the first native peoples');
    const native = { ...people, lineage, originReason: `${lineage.speciesId} used tools here. ${habitat.reason}` };
    origins.set(key, native);
    return census(native, asked.moment);
  } };
}
