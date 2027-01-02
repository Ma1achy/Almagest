import { convert, UNIVERSE_CELL_PC } from '../../core/physics/frames/coordinates';
import { cameraPlace } from '../../engine/render/camera/flight/state';
import type { BareRequest } from '../../engine/render/frame/choice';
import { pictureMode } from '../../engine/render/picture/mode';
import type { Common } from '../../universe/common';
import { cosmologyIn } from '../../universe/cosmology';
import { cosmicGyrAt } from '../../universe/time/now';
import type { Plug } from './contract';

type Need = NonNullable<NonNullable<Plug['world']>['when']>;

export function neededAt(id: string, need: Need, { camera, frames, time, debug, pictureBands }: BareRequest, how: Common): boolean {
  if (debug.system?.startsWith(id + '/') || pictureMode(debug.system) && debug.overlays?.some(({ marks }) => marks.world?.startsWith(id + '/')) ||
      need.pictureModes && !!pictureBands) return true;
  if (need.earlyRedshift === undefined) return false;
  const cosmos = cosmologyIn(how), ageGyr = cosmicGyrAt(time, how, cosmos);
  if (ageGyr > 0 && ageGyr <= cosmos.ageGyr(need.earlyRedshift)) return true;
  const eye = cameraPlace(camera, frames);
  let root = eye.frame;
  while (root.parent) root = root.parent;
  if (root.kind !== 'universe') return false;
  const place = convert(eye, root), cellMpc = root.cellSize * root.unitPc / UNIVERSE_CELL_PC, unitMpc = root.unitPc / UNIVERSE_CELL_PC;
  const distanceMpc = Math.hypot(...place.cell.map((cell, axis) => cell * cellMpc + place.offset[axis]! * unitMpc));
  return distanceMpc >= cosmos.comovingMpc(need.earlyRedshift);
}
