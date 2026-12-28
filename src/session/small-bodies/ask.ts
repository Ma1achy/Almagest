import { succeeded, type Result } from '../../core/result';
import { cometNow } from '../../makers/cosmos/small-bodies/comet-now';
import { beltMember, beltSummary, ringPiecesSummary } from '../../makers/cosmos/small-bodies/population';
import { say } from '../../search/place-asked';
import type { VerbAsk, VerbFault } from '../plug/contract';

export function beltsAsked({ args: [belt, index], system, moment }: VerbAsk): Result<unknown, VerbFault> {
  if (!system) return say('Visit a star first with go star');
  if (belt) {
    const found = system.belts.find(b => b.id === belt), member = found && beltMember(system, found, Number(index ?? 0));
    return !member ? say(`No belt ${belt} here`) : member.ok ? member : say(`${belt} has ${member.error.count} members, counted from 0`);
  }
  const rings = system.bodies.flatMap(b => { const ring = ringPiecesSummary(b); return ring.ok ? [{ body: b.id, ...ring.value }] : []; });
  const comets = system.bodies.flatMap(b => { const now = b.kind === 'comet' ? cometNow(system, b, moment) : undefined; return now ? [{ body: b.id, distanceAu: now.distanceAu, gasKgS: now.gasKgS, dustKgS: now.dustKgS }] : []; });
  return succeeded({ belts: system.belts.map(b => beltSummary(system, b)), rings, comets });
}
