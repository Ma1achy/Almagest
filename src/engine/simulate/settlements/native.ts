import { failed, succeeded } from '../../../core/result';
import { deriveWorldPeople, isWorldHabitableForPeople, type WorldPeopleRecord } from '../../../makers/built/settlements/people';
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
    if (!first || origin.since < first.since || (origin.since === first.since && origin.speciesId < first.speciesId)) first = origin;
  }
  return first;
}

function originRefusal(fault: AnswerFault, lineage: ToolUseOrigin): Answer<never> {
  if (fault.kind !== 'nothing-there') return failed(fault);
  return failed({ kind: 'outside-law', law: 'native origin',
    says: `The recorded origin of ${lineage.speciesId} could not be read. ${answerWords(fault)}.` });
}

export async function openNativePeoples(take: Take, { seed, how }: UniverseAsked): Promise<Face<WorldPeopleRecord>> {
  return { async of(asked): Promise<Answer<WorldPeopleRecord>> {
    const absent = (what: string): Answer<never> => failed({ kind: 'nothing-there', address: asked.address, what });
    const ages = await atPlace(take, 'ages', asked);
    if (!ages.ok) return ages;
    const { body, system } = ages.value;
    if (!body || !system || (body.kind !== 'planet' && body.kind !== 'moon')) return absent('a world for native peoples');
    if (body.air === 0) return absent('air for native peoples on this surface');
    if (carried(system.system, body, 'peoples', how) === null) return absent('native peoples at this rarity');
    const life = await atPlace(take, 'life', asked);
    if (!life.ok) return life;
    const { evolution } = life.value;
    if (!evolution) return failed({ kind: 'part-not-in-yet', what: 'dated stages of life' });
    const { complexLifeSince, toolUsers } = evolution;
    if (complexLifeSince === null || asked.moment < complexLifeSince) return absent('complex life at this date');
    if (!toolUsers.ok) return toolUsers;
    const lineage = firstLineage(toolUsers.value, asked.moment);
    if (!lineage) return absent('tool-using life at this date');
    const origin = { ...asked, moment: lineage.since };
    const foundingLife = origin.moment === asked.moment ? life : await atPlace(take, 'life', origin);
    if (!foundingLife.ok) return originRefusal(foundingLife.error, lineage);
    const history = await lifeHistory(foundingLife.value);
    if (!history.ok) return history;
    const causes = await habitatAt(take, origin, seed, history.value);
    if (!causes.ok) return originRefusal(causes.error, lineage);
    const imagined = how.imagined > 0;
    const habitat = isWorldHabitableForPeople(causes.value, imagined);
    if (!habitat.fit || habitat.origin !== 'native') return absent('a native habitat (' + habitat.reason + ')');
    const people = deriveWorldPeople(causes.value, {
      peoplesRarity: how.peoples, includeOtherSocieties: imagined, referenceOriginMoment: lineage.since,
    });
    return people ? succeeded(people) : absent('wild food to support the first native peoples');
  } };
}
