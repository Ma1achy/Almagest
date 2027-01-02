import { broken, succeeded } from '../../core/result';
import { outward } from '../../universe/systems/orbits/outward';
import type { Answer, Face, PlaceAsked, Take } from '../../universe/address/faces';
import { placeParts } from '../../universe/address/place-key';
import { rootOf, systemOf } from '../worlds/bodies';
import type { Journeys, LocateCourse } from './gives';
import type { TransferLeg } from '../../makers/built/space-works/ship';
import { planJourney } from './plan';
import { journeyArc, journeyAt } from './sampling';
import { inspectTransfer } from './transfer';

export function journeyFace(take: Take, imagined: boolean, locate?: LocateCourse): Face<Journeys> {
  return { of: async (asked: PlaceAsked): Promise<Answer<Journeys>> => {
    const parts = placeParts(asked.address);
    const births = parts.ok && parts.value.star ? await take('births') : undefined;
    if (births && !births.ok) return births;
    const birth = births && await births.value.of(asked);
    if (birth && !birth.ok) return birth;
    const record = birth?.value.system;
    const system = record && systemOf(record, asked.moment);
    const local = birth && record && system && { address: birth.value.address, system, root: rootOf(system), sceneVector: outward(record) };
    const journeys: Journeys = {
      now: [],
      plan: order => planJourney(asked, order, take, imagined, record, locate),
      async transfer(to): Promise<Answer<TransferLeg>> {
        const planned = await journeys.plan({ to, mode: 'coast' });
        return planned.ok ? inspectTransfer(journeys, planned.value) : planned;
      },
      at: (journey, when) => journeyAt(journey, when, local),
      arc: (journey, from, to, most) => journeyArc(journey, from, to, most, local),
      arcM: (journey, from, to, most) => {
        const arc = journeyArc(journey, from, to, most, local);
        if (!arc.ok) broken(`Journey arc needs a valid record in its departure frame (${arc.error.kind})`);
        return arc.value;
      },
    };
    return succeeded(journeys);
  } };
}
