import { isPrimordial } from '../../../makers/cosmos/holes/primordial';
import { stellarDisc, stellarHole, stellarLight } from '../../../makers/cosmos/holes/stellar';
import { starsUnder } from '../../../universe/systems/record';
import { ringOf } from './ring';
import { pasts } from '../../../makers/cosmos/holes/past';
import { heartAddress, heartAt } from './heart';
import { failed, succeeded, type Result } from '../../../core/result';
import type { AnswerFault, Face, PlaceAsked, Take, UniverseAsked } from '../../../universe/address/faces';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { gravityRadius } from '../../../universe/systems/stars/hole';
import type { Hole } from '../../../makers/cosmos/discs/gives';
import type { HoleRecord, Holes } from './gives';

const missing = (what: string) => ({ kind: 'part-not-in-yet', what } as const);

export function holeRecordsFace(take: Take, universe: UniverseAsked): Face<Holes> {
  const pastOf = pasts();
  return { async of(asked: PlaceAsked): Promise<Result<Holes, AnswerFault>> {
    const parts = placeParts(asked.address);
    if (!parts.ok || parts.value.ground || parts.value.thing) {
      return failed({ kind: 'nothing-there', address: asked.address, what: 'a galaxy, star system or black hole' });
    }
    const { galaxy, star, body: namedBody } = parts.value;
    if (star && isPrimordial(star)) {
      return (await import('./primordial')).primordialAt(take, universe, { address: galaxy, moment: asked.moment }, star, namedBody);
    }
    const ages = await take('ages');
    if (!ages.ok) return ages;
    if (!star || asked.address === heartAddress(galaxy)) return heartAt(ages.value, { ...asked, address: galaxy }, universe, pastOf);
    const age = await ages.value.of(asked);
    if (!age.ok) return age;
    const system = age.value.system?.system;
    if (!system) return failed(missing('the star system at this date'));
    const holes: HoleRecord[] = [];
    for (const body of system.bodies) {
      if (namedBody && body.id !== namedBody || !stellarHole(body)) continue;
      const donors = system.bodies.flatMap(donor => donor.feeds?.to === body.id ? [{
        address: placeKey({ galaxy, star, body: donor.id }), rateKgS: donor.feeds.rate,
      }] : []);
      const disc = stellarDisc(system, body);
      const light = stellarLight(system, body, asked.moment, disc);
      if (!light.ok) return light;
      const gravityRadiusM = gravityRadius(body.mass);
      const companions = system.pairs.filter(pair => pair.members.includes(body.id)).flatMap(pair =>
        pair.members.filter(id => id !== body.id).flatMap(id => starsUnder(system, id).map(other => placeKey({ galaxy, star, body: other.id }))));
      holes.push({ address: placeKey({ galaxy, star, body: body.id }), kind: 'stellar',
        massKg: body.mass, gravityRadiusM, eddingtonRatio: light.value.eddington, light: light.value,
        ring: ringOf(light.value.spin, gravityRadiusM), ...disc && { disc, discState: disc.state }, donors, companions });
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
    const hole = found.value.holes.find(record => record.address === asked.address || record.kind === 'nucleus' && record.address === heartAddress(asked.address));
    if (!hole) return failed({ kind: 'nothing-there', address: asked.address, what: 'a black hole' });
    return 'light' in hole ? succeeded(hole.light) : failed(hole.missing[0]);
  } };
}
