import { failed, succeeded, unhandled } from '../../../core/result';
import { galaxySeed } from '../../../universe/address';
import type { Answer, AnswerFault, Faces, PlaceAsked, Take, UniverseAsked } from '../../../universe/address/faces';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { catalogueAddress } from '../../../universe/catalogue/address';
import { assembleStarLifeFace, starLifeFaceAt, type StarLifeFace } from './face';
import type { StarLifeTree } from './gives';
import { NEIGHBOURS_NEEDED_PC, queryNearbyOrigins, type PlacedHost, type SpreadFault } from './growth/spread';
import { catalogueHost } from './spread/catalogue-host';
import { evaluateHostSuitability } from './spread/host';

export function catalogueStarLife(take: Take, universe: UniverseAsked): Faces['star-life'] {
  return { of: asked => starLifeAt(take, universe, asked) };
}

async function starLifeAt(take: Take, { seed, how }: UniverseAsked, asked: PlaceAsked): Promise<Answer<StarLifeFace>> {
  const { address, moment } = asked;
  const parts = placeParts(address);
  if (!parts.ok || !parts.value.star) return failed({ kind: 'nothing-there', address, what: 'a catalogue star' });
  const place = parts.value;
  const galaxy = catalogueAddress(place.galaxy);
  if (!galaxy.ok) return failed({ kind: 'nothing-there', address, what: 'a catalogue galaxy' });
  const ages = await take('ages');
  if (!ages.ok) return ages;
  const magnetism = await take('magnetism');
  if (!magnetism.ok) return magnetism;
  const target = await catalogueHost(ages.value, magnetism.value, asked, place);
  if (!target.ok) return target;
  const host = target.value;
  if (!host) return failed({ kind: 'nothing-there', address, what: 'a living star that can host star life' });
  const suitability = evaluateHostSuitability(host, how);
  const noArrival = () => succeeded(assembleStarLifeFace({ host, suitability, moment, arrival: undefined }));
  if (host.unrecordedAirWorlds?.length)
    return failed({ kind: 'part-not-in-yet', what: 'the atmospheres of ' + host.unrecordedAirWorlds.join(', ') + ' at ' + address });
  if (!suitability.canHostShelledLife) return noArrival();

  const tree = await take('star-tree');
  if (!tree.ok) return tree;
  const opened = await tree.value.of({ ...asked, address: placeKey({ galaxy: place.galaxy }) });
  if (!opened.ok) return opened;
  const { starLife } = opened.value as Partial<StarLifeTree>;
  if (!starLife) return failed({ kind: 'part-not-in-yet', what: 'exact star addresses and complete neighbourhoods with gas density' });
  const at = starLife.locate(placeKey({ galaxy: place.galaxy, star: place.star, body: host.starId }));
  if (!at.ok) return at;
  const seedOfGalaxy = galaxySeed(seed, galaxy.value);
  const origins = queryNearbyOrigins(seedOfGalaxy, at.value.atPc, moment, how);
  if (!origins.ok) return failed(spreadRefusal(origins.error));
  if (!origins.value.length) return noArrival();

  const near = starLife.within(at.value.atPc, NEIGHBOURS_NEEDED_PC);
  if (!near.ok) return near;
  const neighbours: PlacedHost[] = [];
  for (const star of near.value) {
    if (star.address === at.value.address) continue;
    const neighbourPlace = placeParts(star.address);
    if (!neighbourPlace.ok || !neighbourPlace.value.star)
      return failed({ kind: 'nothing-there', address: star.address, what: 'a catalogue star' });
    const next = await catalogueHost(ages.value, magnetism.value, { address: star.address, moment }, neighbourPlace.value);
    if (!next.ok) return next;
    if (!next.value) continue;
    if (next.value.unrecordedAirWorlds?.length)
      return failed({ kind: 'part-not-in-yet', what: 'the atmospheres of ' + next.value.unrecordedAirWorlds.join(', ') + ' at ' + star.address });
    neighbours.push({ host: { ...next.value, gasPerCm3: star.gasPerCm3 }, positionPc: star.atPc });
  }
  const life = starLifeFaceAt({
    galaxySeed: seedOfGalaxy, how, moment, starPositionPc: at.value.atPc,
    host: { ...host, gasPerCm3: at.value.gasPerCm3 }, neighbours, neighboursWithinPc: NEIGHBOURS_NEEDED_PC,
  }, origins.value);
  return life.ok ? life : failed(spreadRefusal(life.error));
}

function spreadRefusal(fault: SpreadFault): AnswerFault {
  switch (fault.kind) {
    case 'neighbours-not-known': return { kind: 'part-not-in-yet', what: 'the full star neighbourhood for this outbreak' };
    case 'origins-range-exceeded': return { kind: 'outside-law', law: 'star life origins', says: fault.message };
    default: return unhandled(fault);
  }
}
