import { add, dot, scale, sub, unit, type Vector3 } from '../../../core/math/vec';
import { failed, succeeded } from '../../../core/result';
import { figureRiseM } from '../../../makers/land/planet-sites/land/ground/datum-radius';
import type { MotionFrame } from '../../../makers/shared/motion/gives';
import type { Answer, Spot } from '../../../universe/address/faces';
import type { Contact } from '../solid/gives';

type Figured = Parameters<typeof figureRiseM>[0];
export interface GroundSurface { readonly radiusM: number; readonly land?: { readonly datum?: Figured }; at(spot: Spot): Answer<{ readonly reliefM: number; readonly figureRiseM: number }>; reliefAt?(spot: Spot): Answer<number> }

export function landHeightM(ground: GroundSurface, spot: Spot): Answer<number> {
  if (ground.reliefAt && ground.land) {
    const relief = ground.reliefAt(spot);
    return relief.ok ? succeeded(relief.value + figureRiseM(ground.land.datum, ground.radiusM, spot.direction)) : relief;
  }
  const here = ground.at(spot);
  return here.ok ? succeeded(here.value.figureRiseM + here.value.reliefM) : here;
}

function radialAt(ground: GroundSurface, { originM, axes: [east, north] }: MotionFrame, cellM: number, xM: number, yM: number): Answer<{ readonly along: Vector3; readonly radialM: number }> {
  const along = add(scale(east, xM), north, yM), rough = landHeightM(ground, { direction: unit(add(originM, along)), cellM });
  if (!rough.ok) return rough;
  const raisedM = ground.radiusM + rough.value, alongM2 = dot(along, along);
  return alongM2 >= raisedM * raisedM
    ? failed({ kind: 'outside-law', law: 'foothold coordinates', says: 'Give a path inside its local tangent frame.' })
    : succeeded({ along, radialM: Math.sqrt(raisedM * raisedM - alongM2) });
}

export function landHeights(ground: GroundSurface, frame: MotionFrame, cellM: number): (xM: number, yM: number) => Answer<number> {
  return (xM, yM) => {
    const at = radialAt(ground, frame, cellM, xM, yM);
    return at.ok ? succeeded(at.value.radialM - ground.radiusM) : at;
  };
}

export function contactGround(
  ground: GroundSurface,
  contact: Contact,
  address: string,
  frame: MotionFrame,
  cellM: number,
  reachM: number,
): (xM: number, yM: number) => Answer<number> {
  const { originM, axes: [, , up] } = frame;
  return (xM, yM): Answer<number> => {
    const rough = radialAt(ground, frame, cellM, xM, yM);
    if (!rough.ok) return rough;
    const { along, radialM } = rough.value;
    const start = add(add(along, up, radialM), up, reachM);
    const stopped = contact.sweep(start, scale(up, -2 * reachM), 0);
    if (!stopped.ok) return stopped;
    return stopped.value
      ? succeeded(dot(sub(stopped.value.atM, originM), up))
      : failed({ kind: 'nothing-there', address, what: 'solid ground within reach of the foot' });
  };
}
