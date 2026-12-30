import { broken, failed, succeeded, type Result } from '../../../core/result';
import type { Answer, Face, Take } from '../../../universe/address/faces';
import { placeKey } from '../../../universe/address/place-key';
import { datedSystemAt } from '../../../universe/systems/dated';
import { debrisAddress } from '../../../universe/systems/debris-address';
import { cometActivity, type CometState } from './comet';
import { cometStateOf } from './comet-now';
import type { SmallBodies } from './gives';
import { movingBody, roundHost } from './moving';
import { beltMember, beltNear, beltSummary, ringNear, ringPiece, ringPiecesSummary } from './population';
import type { Near } from './population-near';

function addressed<T extends { address: string }>(where: (member: T) => string, near: Near<T>): Near<T> {
  return { ...near, members: near.members.map(member => ({ ...member, address: where(member) })) };
}

export function smallBodyFace(take: Take): Face<SmallBodies> {
  return { async of(asked) {
    const found = await datedSystemAt(take, asked);
    if (!found.ok) return found;
    const { place, dated: { system } } = found.value;
    const { moment } = asked;
    const comets = system.bodies.filter(b => b.kind === 'comet');
    const belts = system.belts;
    const rings = system.bodies.flatMap(body => body.ring ? [body] : []);
    const absent = (address: string, what: string): Extract<Result<never, { kind: 'nothing-there'; address: string; what: string }>, { ok: false }> =>
      failed({ kind: 'nothing-there', address, what });
    const beltAddress = (belt: string, index?: number) => debrisAddress(place, 'belt', belt, index);
    const ringAddress = (body: string, index?: number) => debrisAddress(place, 'ring', body, index);
    const comet = (id: string): Answer<CometState> => {
      const address = placeKey({ ...place, body: id });
      const body = comets.find(body => body.id === id);
      if (!body) return absent(address, 'a comet');
      const state = cometStateOf(system, body, moment);
      return state ? succeeded({ ...state, address }) : absent(address, 'a comet illuminated by a star');
    };
    return succeeded({
      belts: belts.map(belt => beltSummary(system, belt)),
      rings: rings.map(body => {
        const summary = ringPiecesSummary(body);
        if (!summary.ok) return broken(`the ring on ${summary.error.body} was selected with its host`);
        return { body: body.id, ...summary.value };
      }),
      comets: comets.map(body => body.id),
      member(id, index) {
        const address = beltAddress(id, index);
        const belt = belts.find(belt => belt.id === id);
        if (!belt) return absent(address, 'a belt');
        const member = beltMember(system, belt, index);
        return member.ok ? succeeded({ ...member.value, ...roundHost(system, belt.about, moment)(member.value.orbit, 0), address }) : absent(address, 'a belt member');
      },
      piece(id, index) {
        const address = ringAddress(id, index);
        const body = rings.find(body => body.id === id);
        if (!body) return absent(address, 'a ring');
        const piece = ringPiece(system, body, index);
        return piece.ok ? succeeded({ ...piece.value, ...roundHost(system, id, moment)(piece.value.orbit, 0), address }) : absent(address, 'a ring piece');
      },
      nearBelt(id, eyeM, most) {
        const belt = belts.find(belt => belt.id === id);
        if (!belt) return absent(beltAddress(id), 'a belt');
        return succeeded(addressed(member => beltAddress(id, member.index), beltNear(system, belt, eyeM, moment, most)));
      },
      nearRing(id, eyeM, most) {
        const body = rings.find(body => body.id === id);
        if (!body) return absent(ringAddress(id), 'a ring');
        const near = ringNear(system, body, eyeM, moment, most);
        return near.ok ? succeeded(addressed(member => ringAddress(id, member.index), near.value)) : absent(ringAddress(id), 'a ring');
      },
      comet,
      cometAt(id) {
        return comets.some(body => body.id === id) ? succeeded(movingBody(system, id, moment)) : absent(placeKey({ ...place, body: id }), 'a comet');
      },
      activity(id) {
        const state = comet(id);
        return state.ok ? succeeded(cometActivity(state.value)) : state;
      },
    } satisfies SmallBodies);
  } };
}
