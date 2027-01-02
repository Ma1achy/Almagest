import { scale } from '../../../core/math/vec';
import { failed, succeeded } from '../../../core/result';
import type { Answer, AnswerFault, PlaceAsked, Take } from '../../../universe/address/faces';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { habitatBases } from '../anywhere/bases';
import { habitatAddress } from '../anywhere/commission';
import type { Enclosure, WorksWithEnclosureSites } from './gives';

function rowOf(place: Enclosure) {
  const { address, name, shape, recipe, gravityMS2, airPa, power, settlement, areaM2 } = place;
  const floor = place.at({ direction: [0, 0, -1], cellM: Math.sqrt(areaM2) });
  if (!floor.ok) return floor;
  const downMS2 = scale(floor.value.up, -gravityMS2);
  return succeeded({ address, name, shape, recipe, areaM2, gravityMS2, airPa, downMS2, powerW: power.powerW,
    ...settlement && { reason: settlement.reason, people: settlement.people, spanM: settlement.survey.spanM,
      carrier: settlement.carrier, support: settlement.survey.support, heatW: settlement.services.heatOutW,
      stage: settlement.stage, location: settlement.location, left: settlement.left } });
}

export async function enclosureSheet(take: Take, asked: PlaceAsked): Promise<Answer<unknown>> {
  const parsed = placeParts(asked.address);
  if (!parsed.ok || !parsed.value.star || !parsed.value.body)
    return failed({ kind: 'outside-law', law: 'enclosure sheet', says: 'Choose a body address to survey its enclosures.' });
  const { galaxy, star, body } = parsed.value;
  const home = { galaxy, star, body };
  const address = placeKey(home), { moment } = asked;
  const works = await take('works');
  if (!works.ok) return works;
  const found = await works.value.of({ address, moment });
  if (!found.ok) return found;
  const all: WorksWithEnclosureSites = found.value;
  const face = await take('enclosures');
  if (!face.ok) return face;
  const addresses = new Set<string>();
  if (all.enclosurePlans) {
    const plans = all.enclosurePlans();
    if (!plans.ok) return plans;
    for (const plan of plans.value) addresses.add(plan.colony.address);
  } else {
    for (const base of habitatBases) addresses.add(habitatAddress(home, base));
  }
  for (const { record } of all.stations) if (record.crewCapacity > 0) addresses.add(record.address);
  const rows = [], refused: { address: string; fault: AnswerFault }[] = [];
  for (const key of addresses) {
    const host = placeParts(key);
    if (!host.ok || host.value.body !== body || host.value.galaxy !== galaxy || !host.value.star ||
      placeKey({ ...host.value, ground: undefined, thing: undefined }) !== address) continue;
    const result = await face.value.of({ address: key, moment });
    const row = result.ok ? rowOf(result.value) : result;
    if (row.ok) rows.push(row.value);
    else refused.push({ address: key, fault: row.error });
  }
  return succeeded({ address, moment, rows, refused });
}
