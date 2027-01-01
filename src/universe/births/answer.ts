import { failed, succeeded, unhandled, type Result } from '../../core/result';
import type { AnswerFault, PlaceAsked, Take, UniverseAsked } from '../address/faces';
import { placeKey, placeParts } from '../address/place-key';
import { catalogueAddress } from '../catalogue/address';
import { datedFrom, datedSystemAt } from '../systems/dated';
import { isDrifterCell } from './drifters';
import { systemAt } from './face';
import type { SystemAtMoment, SystemBirthFault } from './types';

export async function birthAt(take: Take, { seed, how }: UniverseAsked, asked: PlaceAsked): Promise<Result<SystemAtMoment, AnswerFault>> {
  const parted = placeParts(asked.address);
  if (parted.ok && parted.value.star && isDrifterCell(parted.value.star)) {
    const { galaxy: galaxyKey, star: cell } = parted.value;
    const galaxy = catalogueAddress(galaxyKey);
    if (!galaxy.ok) return failed({ kind: 'nothing-there', address: asked.address, what: 'a catalogue galaxy' });
    const address = placeKey({ galaxy: galaxyKey, star: cell });
    const told = systemAt({ kind: 'drifter', universeSeed: seed, galaxy: galaxy.value, cell, how }, asked.moment);
    if (!told.ok) return birthFault(address, told.error);
    if (told.value.ageMyr < 0) return failed({ kind: 'nothing-there', address, what: 'a wanderer at this date' });
    const drifter = told.value.company.drifter;
    return succeeded({ ...told.value, address, company: { ...told.value.company, drifter: drifter && { ...drifter, address } } });
  }
  const found = await datedSystemAt(take, asked);
  if (!found.ok) return found;
  const { place, dated } = found.value;
  const address = placeKey(place);
  const { imagined, peoples } = how;
  const made = systemAt({ kind: 'spec', address, spec: dated.system.spec }, asked.moment, { how: { imagined, peoples }, datedSystem: dated.system });
  if (made.ok) {
    datedFrom(dated.system, made.value.system);
    return made;
  }
  return birthFault(address, made.error);
}

function birthFault(address: string, error: SystemBirthFault): Result<never, AnswerFault> {
  switch (error.kind) {
    case 'kept-record': return failed({ kind: 'part-not-in-yet', what: error.say });
    case 'invalid-address': return failed({ kind: 'outside-law', law: 'system formation', says: error.say });
    case 'no-drifter-at-cell': return failed({ kind: 'nothing-there', address, what: 'a wanderer' });
    default: return unhandled(error);
  }
}
