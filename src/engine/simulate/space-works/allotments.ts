import { failed } from '../../../core/result';
import { allotEnclosures } from '../../../makers/built/space-works/allotments';
import type { SettlementAllotment, SettlementSupply } from '../../../makers/built/space-works/gives';
import type { Answer, Face, PlaceAsked, Take } from '../../../universe/address/faces';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { atPlace } from '../../run/fields/addressed';

export function openEnclosureAllotments(take: Take): Face<readonly SettlementAllotment[]> {
  return { async of(asked: PlaceAsked): Promise<Answer<readonly SettlementAllotment[]>> {
    const parsed = placeParts(asked.address);
    if (!parsed.ok || !parsed.value.star) return failed({ kind: 'nothing-there', address: asked.address, what: 'a system for enclosure allotments' });
    const address = placeKey({ galaxy: parsed.value.galaxy, star: parsed.value.star });
    const works = await atPlace(take, 'works', { ...asked, address });
    if (!works.ok) return works;
    const worlds = new Set<string>();
    for (const people of works.value.peoples) {
      if (people.homeBodyId === undefined) return failed({ kind: 'part-not-in-yet', what: 'the sponsor world address' });
      worlds.add(people.homeBodyId);
    }
    const supplies: SettlementSupply[] = [];
    for (const world of worlds) {
      const net = await atPlace(take, 'networks', { ...asked, address: world });
      if (!net.ok) return net;
      const supply = net.value.enclosureSupply?.();
      if (supply === undefined) return failed({ kind: 'part-not-in-yet', what: 'enclosure claims and available stock, settlers and power from the networks' });
      if (!supply.ok) return supply;
      if (supply.value.world !== world) return failed({ kind: 'outside-law', law: 'enclosure allotments', says: 'The supply must name the world that gives it.' });
      supplies.push(supply.value);
    }
    return allotEnclosures(address, asked.moment, works.value.uncommittedSystemMassKg, supplies);
  } };
}
