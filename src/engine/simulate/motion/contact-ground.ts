import { add, dot, scale, sub, unit } from '../../../core/math/vec';
import { failed, succeeded } from '../../../core/result';
import type { MotionFrame } from '../../../makers/shared/motion/gives';
import type { Answer, Spot } from '../../../universe/address/faces';
import type { Contact } from '../solid/gives';

interface GroundSurface { readonly radiusM: number; at(spot: Spot): Answer<{ readonly reliefM: number; readonly figureRiseM: number }> }

export function contactGround(
  ground: GroundSurface,
  contact: Contact,
  address: string,
  { originM, axes: [east, north, up] }: MotionFrame,
  cellM: number,
  reachM: number,
): (xM: number, yM: number) => Answer<number> {
  return (xM, yM): Answer<number> => {
    const along = add(scale(east, xM), north, yM);
    const rough = ground.at({ direction: unit(add(originM, along)), cellM });
    if (!rough.ok) return rough;
    const { reliefM, figureRiseM } = rough.value;
    const raisedM = ground.radiusM + figureRiseM + reliefM, alongM2 = dot(along, along);
    if (alongM2 >= raisedM * raisedM) {
      return failed({ kind: 'outside-law', law: 'foothold coordinates', says: 'Give a path inside its local tangent frame.' });
    }
    const radialM = Math.sqrt(raisedM * raisedM - alongM2);
    const start = add(add(along, up, radialM), up, reachM);
    const stopped = contact.sweep(start, scale(up, -2 * reachM), 0);
    if (!stopped.ok) return stopped;
    return stopped.value
      ? succeeded(dot(sub(stopped.value.atM, originM), up))
      : failed({ kind: 'nothing-there', address, what: 'solid ground within reach of the foot' });
  };
}
