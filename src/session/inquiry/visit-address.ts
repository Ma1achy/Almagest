import { convert, UNIVERSE_CELL_PC } from '../../core/physics/frames/coordinates';
import { cameraPlace } from '../../engine/render/camera/flight/state';
import { placeOf } from '../../universe/catalogue/place';
import type { Place, Vec3 } from '../../universe/interface';
import type { BareSession } from '../index';
import { placeKey } from '../../universe/address/place-key';

export function addressOfVisit(session: BareSession): string | null {
  const design = session.travel?.stars.focus.design;
  if (design) {
    const body = session.travel?.target || undefined;
    return placeKey({ galaxy: design.scene.frame.parent!.id, star: design.scene.of, body });
  }
  const galaxy = session.flat?.answer?.reading.eye?.address;
  if (!galaxy) return null;
  const star = session.travel?.stars.star?.in;
  return placeKey({ galaxy, star, body: star ? session.travel?.target || undefined : undefined });
}


export function placeOfVisit(session: BareSession): Place | undefined {
  if (!addressOfVisit(session)) return undefined;
  const eye = cameraPlace(session.camera, session.flightFrames());
  let root = eye.frame;
  while (root.parent) root = root.parent;
  if (root.kind !== 'universe') return undefined;
  const at = convert(eye, root);
  if (root.unitPc === 1 && root.cellSize === UNIVERSE_CELL_PC) return { cell: at.cell, offset: at.offset };
  return placeOf(at.cell.map((cell, axis) => (cell * root.cellSize + at.offset[axis]!) * root.unitPc / UNIVERSE_CELL_PC) as Vec3);
}
