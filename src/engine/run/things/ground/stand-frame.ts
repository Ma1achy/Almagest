import { dot, sub } from '../../../../core/math/vec';
import { inFrame, standing } from '../../../../core/physics/frames/stand';
import type { Quat, Vector3 } from '../../../../core/physics/matter/types';
import { placedOver, plumbUp, type Figured } from '../../../../makers/land/planet-sites/land/ground/datum';

export const standingOver = ({ land }: Figured, direction: Vector3, headingRad = 0): Quat =>
  standing(plumbUp(land?.datum, [...direction]), headingRad);

export function ownFrom(turn: Quat, originM: () => Vector3): (atM: Vector3) => Vector3 {
  const axes = [inFrame(turn, [1, 0, 0]), inFrame(turn, [0, 1, 0]), inFrame(turn, [0, 0, 1])] as const;
  return atM => {
    const from = sub(atM, originM());
    return [dot(from, axes[0]), dot(from, axes[1]), dot(from, axes[2])];
  };
}

// source: OURS, things stand along the plumb line, and their places are told from one point of the ground in its own east, north and up
export function groundFrame(body: Figured, direction: Vector3, reliefM: number, headingRad = 0) {
  const turn = standingOver(body, direction, headingRad), origin = placedOver(body, [...direction], reliefM);
  return { origin, turn, own: ownFrom(turn, () => origin) };
}
