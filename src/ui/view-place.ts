import { cameraPlace, type CameraState, type FlightFrames } from '../core/camera';
import { finite3 } from '../core/finite3';
import { convert, type Vec3 } from '../core/frames';
import type { SavedPlace } from '../names/place';
import type { PageSession as RendererSession } from '../session/page-session';
import { written } from '../universe/clock';

type Place = NonNullable<SavedPlace['place']>;
type Extra = Omit<SavedPlace, 'hash'>;

export function viewPlace(s: RendererSession, system: SavedPlace['system'], walking: boolean, about: string | undefined): Extra {
  const view: Extra = { moment: written(s.clock.now) };
  if (system) {
    view.system = structuredClone(system);
    view.walking = walking;
    if (about) view.about = about;
  }
  if (system || s.camera.mode === 'fly') {
    const { frame, cell, offset } = cameraPlace(s.camera, s.flightFrames());
    view.place = { frame: frame.id, cell: [...cell], offset: [...offset] };
  }
  return view;
}

export function restorePlace(c: CameraState, frames: FlightFrames, place?: Place): boolean {
  if (!place || !finite3(place.offset)) return false;
  const frame = frames.known.find(f => f.id === place.frame) ?? frames.scene.parent;
  if (!frame || frame.id !== place.frame) return false;
  const cell = place.cell ?? [0, 0, 0];
  if (!finite3(cell) || !cell.every(Number.isSafeInteger) || !frame.cellSize && cell.some(Boolean)) return false;
  const at = { frame, cell: [...cell] as Vec3, offset: [...place.offset] as Vec3 };
  if (!place.cell || !c.flyPos) c.flyPos = convert(at, frames.scene).offset;
  c.place = { at, flyPos: [...c.flyPos] };
  return true;
}
