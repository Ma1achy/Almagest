import type { Vector3 } from '../../../core/math/vec';
import { failed, succeeded } from '../../../core/result';
import type { SmallBodies } from '../../../makers/cosmos/small-bodies/gives';
import type { Moving } from '../../../makers/cosmos/small-bodies/moving';
import type { BeltMember, RingPiece } from '../../../makers/cosmos/small-bodies/population';
import type { Answer, PlaceAsked, Take } from '../../../universe/address/faces';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import type { DrifterWorldRecord } from '../../../universe/births/types';
import type { Common } from '../../../universe/common';
import { datedSystemAt } from '../../../universe/systems/dated';
import { bodyOf, type StarSystem } from '../../../universe/systems/record';
import { beltBlockName, ringPieceName, smallNames } from './names';
import { wandererAt } from './wanderers';

export interface Asked extends PlaceAsked { readonly seed: number; readonly how: Common; readonly take: Take }

interface Thing { readonly address: string; readonly name: string; readonly radiusM: number; readonly massKg: number }
interface InSystem extends Thing, Moving { readonly system: StarSystem }
export type SmallThing =
  | InSystem & { readonly kind: 'comet'; readonly id: string; readonly debris: SmallBodies }
  | InSystem & { readonly kind: 'belt block'; readonly piece: BeltMember }
  | InSystem & { readonly kind: 'ring piece'; readonly piece: RingPiece; readonly host: string }
  | Thing & { readonly kind: 'free world'; readonly atGalaxyUnits: Vector3; readonly world: DrifterWorldRecord };

const RING = /^ring (\d+)$/, MEMBER = /^\d+$/;

export async function smallThingAt(asked: Asked): Promise<Answer<SmallThing>> {
  const { address, moment, seed, take } = asked;
  const absent = failed({ kind: 'nothing-there', address, what: 'a small or dark thing' } as const);
  const parts = placeParts(address);
  if (!parts.ok || !parts.value.star) return absent;
  const { galaxy, body, thing } = parts.value;
  if (!body) {
    const world = wandererAt(seed, address, moment);
    if (!world.ok) return world;
    const { primary, atGalaxyUnits } = world.value;
    return succeeded({ kind: 'free world', address, name: smallNames(seed, galaxy).freeWorld(world.value.seed), radiusM: primary.radius, massKg: primary.mass, atGalaxyUnits, world: world.value });
  }
  const dated = await datedSystemAt(take, asked);
  if (!dated.ok) return dated;
  const { system } = dated.value.dated;
  const face = await take('small-bodies');
  if (!face.ok) return face;
  const read = await face.value.of({ address: placeKey(dated.value.place), moment });
  if (!read.ok) return read;
  const debris = read.value, names = smallNames(seed, galaxy, system);
  const ring = thing === undefined ? null : RING.exec(thing);
  if (ring) {
    const found = debris.piece(body, Number(ring[1]));
    if (!found.ok) return found;
    const piece = found.value, { posM, velMs, index, small } = piece;
    return succeeded({ kind: 'ring piece', address, name: ringPieceName(names.body(body), index), radiusM: small.radiusM, massKg: small.massKg, posM, velMs, system, piece, host: body });
  }
  if (thing !== undefined && MEMBER.test(thing)) {
    const found = debris.member(body, Number(thing));
    if (!found.ok) return found;
    const piece = found.value, { posM, velMs, index, small } = piece;
    return succeeded({ kind: 'belt block', address, name: beltBlockName(names.belt(body), index), radiusM: small.radiusM, massKg: small.massKg, posM, velMs, system, piece });
  }
  const comet = thing === undefined ? bodyOf(system, body) : undefined;
  if (comet?.kind !== 'comet') return absent;
  const at = debris.cometAt(comet.id);
  if (!at.ok) return at;
  return succeeded({ kind: 'comet', address, name: names.body(comet.id), radiusM: comet.radius, massKg: comet.mass, ...at.value, system, id: comet.id, debris });
}
