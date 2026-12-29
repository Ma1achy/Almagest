import { magnitude, sub } from '../../../core/math/vec';
import { places } from '../../../universe/systems/orbits/orbit';
import type { DoctorLine } from '../../plug/cards';
import { pieceBody } from './body';
import { smallThingAt, type Asked } from './things';

// source: OURS, the largest gap between a piece and the body record made of it that rounding leaves
const APART_M = 1;

export async function checkSmall(asked: Asked): Promise<DoctorLine> {
  const of = 'small things', next = 'small why ' + asked.address;
  const found = await smallThingAt(asked);
  if (!found.ok) return { of, state: 'fails', says: found.error.kind, next };
  const thing = found.value;
  if (thing.kind !== 'belt block' && thing.kind !== 'ring piece') return { of, state: 'healthy', says: `${thing.name} is there.`, next };
  const about = thing.kind === 'ring piece' ? thing.host : thing.system.belts.find(belt => belt.id === thing.piece.beltId)!.about;
  const body = pieceBody(thing.piece, { id: 'piece', name: thing.name, about, warmthK: 0 });
  const system = { ...thing.system, bodies: [...thing.system.bodies, body] };
  const apartM = magnitude(sub(places(system, asked.moment).get(body.id)!, thing.posM));
  return apartM < APART_M ? { of, state: 'healthy', says: `${thing.name} stands where its body record does.`, next }
    : { of, state: 'fails', says: `${thing.name} and its body record are ${apartM.toPrecision(3)} m apart.`, next };
}
