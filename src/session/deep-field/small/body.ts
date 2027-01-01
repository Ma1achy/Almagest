import { TAU } from '../../../core/math/vec';
import { childOf, draw } from '../../../core/random/chain';
import { formOf } from '../../../makers/cosmos/small-bodies/form';
import type { SmallBodies } from '../../../makers/cosmos/small-bodies/gives';
import type { Moving } from '../../../makers/cosmos/small-bodies/moving';
import { keepSmallBody, type BeltMember, type RingPiece } from '../../../makers/cosmos/small-bodies/population';
import type { Answer } from '../../../universe/address/faces';
import { WITHIN } from '../../../universe/address/place-key';
import type { Body, StarSystem } from '../../../universe/systems/record';

export interface PieceOf { readonly id: string; readonly name: string; readonly about: string; readonly warmthK: number }

const RING = /^ring (\d+)$/, MEMBER = /^\d+$/;

export function pieceNamed(debris: SmallBodies, belt: string, thing: string): Answer<(BeltMember | RingPiece) & Moving> | undefined {
  const ring = RING.exec(thing);
  return ring ? debris.piece(belt, Number(ring[1])) : MEMBER.test(thing) ? debris.member(belt, Number(thing)) : undefined;
}

export const pieceId = ({ address }: BeltMember | RingPiece) => address.split(WITHIN).slice(2).join(WITHIN);

export function pieceIn(system: StarSystem, piece: BeltMember | RingPiece): Body {
  const id = pieceId(piece);
  return pieceBody(piece, { id, name: id, about: 'hostId' in piece ? piece.hostId : system.belts.find(belt => belt.id === piece.beltId)!.about, warmthK: 'warmthK' in piece ? piece.warmthK : 0 });
}

export function pieceBody(piece: BeltMember | RingPiece, { id, name, about, warmthK }: PieceOf): Body {
  const { small, stuff, reflects, orbit } = piece, turned = childOf(piece.seed, 'world');
  const body: Body = {
    id, name, about, orbit,
    kind: 'beltId' in piece ? 'dwarf' : 'moon',
    make: stuff === 'I' || stuff === 'D' ? 'ice' : 'rock',
    mass: small.massKg, radius: small.radiusM, temperature: 0, day: small.dayS,
    tilt: Math.acos(1 - 2 * draw(turned, 'small.tilt')), lean: TAU * draw(turned, 'small.lean'), turn: draw(turned, 'small.turn'),
    locked: false, warmth: warmthK, air: 0, seed: piece.seed,
  };
  keepSmallBody(body, { small, stuff, form: formOf(small), reflects });
  return body;
}
