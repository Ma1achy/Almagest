import { TAU } from '../../../core/math/vec';
import { childOf, draw } from '../../../core/random/chain';
import { formOf } from '../../../makers/cosmos/small-bodies/form';
import { keepSmallBody, type BeltMember, type RingPiece } from '../../../makers/cosmos/small-bodies/population';
import type { Body } from '../../../universe/systems/record';

export interface PieceOf { readonly id: string; readonly name: string; readonly about: string; readonly warmthK: number }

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
