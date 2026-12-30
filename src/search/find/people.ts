import { nextTurn } from '../../core/workers/turn';
import type { FactPreview, MissingFact } from '../../session/inquiry/gives';
import type { Answer, Take } from '../../universe/address/faces';
import { placeKey, placeParts } from '../../universe/address/place-key';
import type { Moment } from '../../universe/time/clock';
import type { ReadPreviews } from '../catalogue/near';
import { succeeded } from '../../core/result';

export async function peopleAt(take: Take, moment: Moment, found: ReadPreviews): Promise<Answer<ReadPreviews>> {
  const people = await take('native-peoples');
  if (!people.ok) return people;
  const candidates = new Map<string, FactPreview>();
  const unavailable: MissingFact[] = [...found.unavailable];
  const previews: FactPreview[] = [];
  for (const item of found.previews) {
    const parts = placeParts(item.address);
    if (!parts.ok || !parts.value.star) continue;
    const { galaxy, star, body } = parts.value;
    if (parts.value.ground || parts.value.thing) continue;
    if (body) {
      candidates.set(placeKey({ galaxy, star, body }), item);
      continue;
    }
    await nextTurn();
    const ages = await take('ages');
    if (!ages.ok) return ages;
    const age = await ages.value.of({ address: item.address, moment });
    if (!age.ok) {
      if (age.error.kind !== 'nothing-there') unavailable.push({ address: item.address, stage: 'ages', fault: age.error });
      continue;
    }
    const system = age.value.system?.system;
    if (!system) continue;
    for (const world of system.bodies) {
      if ((world.kind !== 'planet' && world.kind !== 'moon') || world.air <= 0) continue;
      const address = placeKey({ galaxy, star, body: world.id });
      const name = item.name.name + ' ' + world.id;
      candidates.set(address, { address, name: { name, full: name }, tags: [world.kind], numbers: [] });
    }
  }
  for (const [address, item] of candidates) {
    await nextTurn();
    const read = await people.value.of({ address, moment });
    if (!read.ok) {
      if (read.error.kind !== 'nothing-there') unavailable.push({ address, stage: 'people', fault: read.error });
      continue;
    }
    const { census } = read.value;
    if (!census) {
      unavailable.push({ address, stage: 'people', fault: { kind: 'part-not-in-yet', what: 'population at this date' } });
      continue;
    }
    if (!census.alive || census.populationCount <= 0) continue;
    previews.push({ ...item, address, tags: [...new Set([...item.tags, 'people', 'peopled', census.stage])],
      numbers: [...item.numbers, { what: 'Population', value: census.populationCount, unit: 'people' }] });
  }
  return succeeded({ previews, unavailable });
}
