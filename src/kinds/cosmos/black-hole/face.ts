import { solarMassKg } from '../../../core/physics/constants';
import { failed, succeeded, type Result } from '../../../core/result';
import type { AnswerFault, Face, PlaceAsked, Take } from '../../../universe/address/faces';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { gravityRadius } from '../../../universe/systems/stars/hole';
import type { Hole } from '../../../makers/cosmos/discs/gives';
import type { HoleRecord, Holes } from './gives';

const missing = (what: string) => ({ kind: 'part-not-in-yet', what } as const);

export function holeRecordsFace(take: Take): Face<Holes> {
  return { async of(asked: PlaceAsked): Promise<Result<Holes, AnswerFault>> {
    const parts = placeParts(asked.address);
    if (!parts.ok || parts.value.ground || parts.value.thing) {
      return failed({ kind: 'nothing-there', address: asked.address, what: 'a galaxy, star system or black hole' });
    }
    const ages = await take('ages');
    if (!ages.ok) return ages;
    const age = await ages.value.of(asked);
    if (!age.ok) return age;
    const { galaxy, star, body: namedBody } = parts.value;
    if (!star) {
      const record = age.value.galaxy?.record;
      if (!record) return failed({ kind: 'nothing-there', address: asked.address, what: 'a nucleus at this date' });
      const massKg = record.galaxy.blackHole * solarMassKg;
      return succeeded({ holes: [{
        address: placeKey({ galaxy }), kind: 'nucleus', massKg, gravityRadiusM: gravityRadius(massKg),
        eddingtonRatio: record.galaxy.eddington,
        missing: [missing('the spin of the nucleus'), missing('the kind of accretion disc'), missing('the history of the jet and lobes')],
      }] });
    }

    const system = age.value.system?.system;
    if (!system) return failed(missing('the star system at this date'));
    const holes: HoleRecord[] = [];
    for (const body of system.bodies) {
      if (namedBody && body.id !== namedBody || body.make !== 'hole' && body.gone?.kind !== 'black hole') continue;
      const donors = system.bodies.flatMap(donor => donor.feeds?.to === body.id ? [{
        address: placeKey({ galaxy, star, body: donor.id }), rateKgS: donor.feeds.rate,
      }] : []);
      const firstMissing = missing('the spin of the black hole');
      const unknown = [];
      if (!body.fed) unknown.push(missing('the Eddington ratio of the flow'));
      if (!body.fed?.disc) unknown.push(missing('the kind of accretion disc'));
      holes.push({ address: placeKey({ galaxy, star, body: body.id }), kind: 'stellar',
        massKg: body.mass, gravityRadiusM: gravityRadius(body.mass),
        ...body.fed && { eddingtonRatio: body.fed.eddington },
        ...body.fed?.disc && { discState: body.fed.disc },
        donors, missing: [firstMissing, ...unknown] });
    }
    if (namedBody && !holes.length) return failed({ kind: 'nothing-there', address: asked.address, what: 'a black hole at this date' });
    return succeeded({ holes });
  } };
}

export function holesFace(take: Take): Face<Hole> {
  return { async of(asked: PlaceAsked): Promise<Result<Hole, AnswerFault>> {
    const records = await take('hole-records');
    if (!records.ok) return records;
    const found = await records.value.of(asked);
    if (!found.ok) return found;
    const hole = found.value.holes.find(record => record.address === asked.address);
    if (!hole) return failed({ kind: 'nothing-there', address: asked.address, what: 'a black hole' });
    return 'light' in hole ? succeeded(hole.light) : failed(hole.missing[0]);
  } };
}
