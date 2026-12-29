import { succeeded, unhandled, type Result } from '../../core/result';
import { placeParts } from '../../universe/address/place-key';
import { debrisAddress } from '../../universe/systems/debris-address';
import { bodyOf, type StarSystem, type Vector3 } from '../../universe/systems/record';
import type { Moment } from '../../universe/time/clock';
import { cometNow } from '../../makers/cosmos/small-bodies/comet-now';
import { roundHost } from '../../makers/cosmos/small-bodies/moving';
import { beltMember, beltNear, beltSummary, ringNear, ringPiece, ringPiecesSummary } from '../../makers/cosmos/small-bodies/population';
import { say } from '../../search/place-asked';
import type { VerbAsk, VerbFault } from '../plug/contract';

function eyeOf(raw: string): Result<Vector3, VerbFault> {
  const parts = raw.split(',');
  if (parts.length !== 3 || parts.some(value => !value.trim() || !Number.isFinite(Number(value)))) return say('Give --eyeM three comma-separated coordinates in system metres');
  return succeeded(parts.map(Number) as Vector3);
}

function debrisAsked(system: StarSystem, moment: Moment, address: string | null, kind: 'belt' | 'ring', id: string, index: number, eyeM?: Vector3): Result<unknown, VerbFault> {
  const place = address ? placeParts(address) : undefined;
  const anchored = <T extends { readonly address: string; readonly index: number }>(piece: T): T =>
    place?.ok && place.value.star ? { ...piece, address: debrisAddress(place.value, kind, id, piece.index) } : piece;

  if (kind === 'belt') {
    const belt = system.belts.find(belt => belt.id === id);
    if (!belt) return say(`No belt ${id} here`);
    if (eyeM) {
      const near = beltNear(system, belt, eyeM, moment);
      return succeeded({ ...near, members: near.members.map(anchored) });
    }
    const member = beltMember(system, belt, index);
    if (!member.ok) return say(`${id} has ${member.error.count} members, counted from 0`);
    return succeeded({ ...anchored(member.value), ...roundHost(system, belt.about, moment)(member.value.orbit, 0) });
  }

  const host = bodyOf(system, id);
  if (!host) return say(`No body ${id} here`);
  if (eyeM) {
    const near = ringNear(system, host, eyeM, moment);
    return near.ok ? succeeded({ ...near.value, members: near.value.members.map(anchored) }) : say(`${id} has no ring`);
  }
  const piece = ringPiece(system, host, index);
  if (piece.ok) return succeeded({ ...anchored(piece.value), ...roundHost(system, id, moment)(piece.value.orbit, 0) });
  const { error } = piece;
  switch (error.kind) {
    case 'no-ring': return say(`${id} has no ring`);
    case 'no-such-member': return say(`${id} has ${error.count} ring pieces, counted from 0`);
    default: return unhandled(error);
  }
}

export function beltsAsked({ args, flags, system, moment, address }: VerbAsk): Result<unknown, VerbFault> {
  if (!system) return say('Visit a star first with go star');
  const [belt, index] = args;
  const ring = flags.ring, number = flags.number, eye = flags.eyeM;
  if (args.length > 2 || (belt && ring) || (index && number) || (eye && (index || number)) || ((number || eye) && !belt && !ring))
    return say('Give a belt or --ring BODY, then an index or --eyeM X,Y,Z');
  const memberIndex = Number(index ?? number ?? 0);
  if (!Number.isSafeInteger(memberIndex) || memberIndex < 0) return say('Give a non-negative whole index');
  if (belt || ring) {
    const coords = eye ? eyeOf(eye) : succeeded(undefined);
    if (!coords.ok) return coords;
    return debrisAsked(system, moment, address, ring ? 'ring' : 'belt', ring ?? belt!, memberIndex, coords.value);
  }
  const rings = system.bodies.flatMap(b => { const ring = ringPiecesSummary(b); return ring.ok ? [{ body: b.id, ...ring.value }] : []; });
  const comets = system.bodies.flatMap(b => { const now = b.kind === 'comet' ? cometNow(system, b, moment) : undefined; return now ? [{ body: b.id, distanceAu: now.distanceAu, gasKgS: now.gasKgS, dustKgS: now.dustKgS }] : []; });
  return succeeded({ belts: system.belts.map(b => beltSummary(system, b)), rings, comets });
}
