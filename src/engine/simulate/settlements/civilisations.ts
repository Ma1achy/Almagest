import { failed, succeeded } from '../../../core/result';
import { MOST_REACH_PC, expeditionSites, homesNearExpedition, starFromPeoples, type Polity, type StarAnswer } from '../../../makers/built/settlements/people/polities';
import { spaceDistance3Pc } from '../../../makers/built/settlements/units';
import { galaxySeed } from '../../../universe/address';
import type { Answer, Face, Take, UniverseAsked } from '../../../universe/address/faces';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { catalogueAddress } from '../../../universe/catalogue/address';
import { atPlace } from '../../run/fields/addressed';
import { starWorlds, type StarWorldReadings } from './stars/homes';

export async function openCivilisations(take: Take, { seed, how }: UniverseAsked): Promise<Face<StarAnswer>> {
  return { async of(asked): Promise<Answer<StarAnswer>> {
    const parts = placeParts(asked.address);
    if (!parts.ok || !parts.value.star) return failed({ kind: 'nothing-there', address: asked.address, what: 'a star for civilisations' });
    const { galaxy, star } = parts.value;
    const catalogue = catalogueAddress(galaxy);
    if (!catalogue.ok) return failed({ kind: 'nothing-there', address: galaxy, what: 'a catalogue galaxy' });
    const address = placeKey({ galaxy, star });
    const tree = await atPlace(take, 'star-tree', { address: placeKey({ galaxy }), moment: asked.moment });
    if (!tree.ok) return tree;
    if (!tree.value.branches) return failed({ kind: 'part-not-in-yet', what: 'addressable stars for civilisation claims' });
    const wanted = tree.value.branches.star(address);
    if (!wanted.ok) return wanted;
    const local = await starWorlds(take, galaxy, wanted.value, asked, seed, false);
    if (!local.ok) return local;
    const origins = expeditionSites(galaxySeed(seed, catalogue.value), how, wanted.value.atPc, asked.moment);
    const homes = new Map<string, Answer<StarWorldReadings>>([[address, local]]);
    const polities = new Map<number, Polity>(), notInYet = new Map<string, Answer<never>>();
    let known = 0;
    for (const origin of origins) {
      for (const starNear of homesNearExpedition(tree.value, origin.at)) {
        if (spaceDistance3Pc(starNear.atPc, wanted.value.atPc) > MOST_REACH_PC) continue;
        const reading = homes.get(starNear.address) ?? await starWorlds(take, galaxy, starNear, asked, seed, false);
        homes.set(starNear.address, reading);
        if (!reading.ok) {
          if (reading.error.kind === 'part-not-in-yet') notInYet.set(starNear.address, reading);
          else if (reading.error.kind !== 'nothing-there') return reading;
          continue;
        }
        known++;
        const record = reading.value.native.find(people => people.plan.steps.stars.firstReachedYears !== null && people.originMoment <= origin.born);
        if (!record) continue;
        if (!polities.has(record.peopleSeed)) polities.set(record.peopleSeed, {
          seed: record.peopleSeed, home: { ...starNear, worlds: reading.value.worlds },
          record, expeditionSince: origin.born,
        });
        break;
      }
    }
    const [unknown] = notInYet.values();
    if (unknown && !known) return unknown;
    const cost = { beginnings: origins.length, starsAsked: homes.size, ...notInYet.size && { homesNotInYet: notInYet.size } };
    const forces = [...polities.values()];
    const target = { ...wanted.value, worlds: local.value.worlds };
    const claim = starFromPeoples(target, asked.moment, forces, local.value.native, cost);
    const needSurvey = claim.status === 'colony' && claim.record === null
      || claim.status === 'ruins' && claim.ruins.some(hold => hold.arrivedYears > 0 && !hold.colony);
    if (!needSurvey) return succeeded(claim);
    const survey = await starWorlds(take, galaxy, wanted.value, asked, seed, true);
    if (!survey.ok) return survey;
    return succeeded(starFromPeoples({ ...target, worlds: survey.value.worlds }, asked.moment, forces, local.value.native, cost));
  } };
}
