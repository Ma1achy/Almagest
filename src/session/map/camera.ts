import { add, cross, len, scale, spin, sub, unit } from '../../core/math/vec';
import type { Vec3 } from '../../core/physics/frames/coordinates';
import { mat3ToQuat } from '../../core/physics/frames/rotation';
import { failed, succeeded } from '../../core/result';
import { cameraFocalPx, defaultCamera, projectPoint3DToScreen, type CameraState } from '../../engine/render/camera/flight/state';
import type { Answer } from '../../universe/address/faces';
import type { PlaceKey } from '../../universe/address/place-key';
import type { MapViewport } from './gives';

export type Stand = readonly [right: Vec3, down: Vec3, back: Vec3];

export interface MapCamera {
  readonly focus: PlaceKey;
  readonly offsetM: Vec3;
  readonly spanM: number;
  readonly turnRad: number;
  readonly tiltRad: number;
}

export const framing = (focus: PlaceKey, reachM: number): MapCamera => ({ focus, offsetM: [0, 0, 0], spanM: 2 * reachM, turnRad: 0, tiltRad: 0 });

export function standing([right, down, back]: Stand, { turnRad, tiltRad }: MapCamera): Stand {
  const turned = spin(right, back, turnRad), under = spin(down, back, turnRad);
  return [turned, spin(under, turned, tiltRad), spin(back, turned, tiltRad)];
}

export interface Lens {
  readonly focalPx: number;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly eyeM: Vec3;
  see(atM: Vec3): ReturnType<typeof projectPoint3DToScreen>;
}

export function lensOf(viewport: MapViewport, camera: MapCamera, axes: Stand): Answer<Lens> {
  const { widthPx, heightPx, most } = viewport;
  if (!(Number.isFinite(widthPx) && widthPx > 0 && Number.isFinite(heightPx) && heightPx > 0 && Number.isSafeInteger(most) && most >= 0)) {
    return failed({ kind: 'outside-law', law: 'map camera', says: 'Choose positive pixel dimensions and a whole mark budget' });
  }
  if (!(camera.spanM > 0 && Number.isFinite(camera.spanM) && camera.offsetM.every(Number.isFinite))) {
    return failed({ kind: 'outside-law', law: 'map camera', says: 'Choose a positive span in metres and a finite centre' });
  }
  const stand = standing(axes, camera);
  const pose: CameraState = { ...defaultCamera(widthPx, heightPx), mode: 'fly', winding: 1, flyQuat: mat3ToQuat(stand.flat()) };
  const focalPx = cameraFocalPx(pose);
  // source: a sphere of radius r fits in a camera with a half-angle θ at a distance r/sin(θ).
  const distanceM = camera.spanM / 2 * Math.hypot(1, 2 * focalPx / Math.min(widthPx, heightPx));
  const eyeM = add(camera.offsetM, stand[2], distanceM);
  pose.flyPos = [0, 0, 0];
  return succeeded({ focalPx, widthPx, heightPx, eyeM, see: atM => projectPoint3DToScreen(pose, ...sub(atM, eyeM)) });
}

export const zoomed = (camera: MapCamera, factor: number): MapCamera => ({ ...camera, spanM: camera.spanM / factor });
export const turned = (camera: MapCamera, turnRad: number, tiltRad: number): MapCamera => ({ ...camera, turnRad: camera.turnRad + turnRad, tiltRad: camera.tiltRad + tiltRad });

export function panned(camera: MapCamera, axes: Stand, viewport: MapViewport, dxPx: number, dyPx: number): MapCamera {
  const [right, down] = standing(axes, camera);
  const metresPerPx = camera.spanM / Math.min(viewport.widthPx, viewport.heightPx);
  return { ...camera, offsetM: add(add(camera.offsetM, right, -dxPx * metresPerPx), down, -dyPx * metresPerPx) };
}

export function onto(camera: MapCamera, offsetM: Vec3, spanM: number, share: number): MapCamera {
  const s = Math.min(1, Math.max(0, share)), ease = s * s * (3 - 2 * s);
  const span = camera.spanM * Math.pow(spanM / camera.spanM, ease);
  const way = sub(offsetM, camera.offsetM), k = Math.abs(spanM - camera.spanM) > 1e-9 * camera.spanM ? (span - camera.spanM) / (spanM - camera.spanM) : ease;
  return { ...camera, offsetM: add(camera.offsetM, way, k), spanM: span };
}

// source: rulers are read at 1, 2 and 5 times a power of ten.
export function roundLength(aboutM: number): number {
  const decade = Math.pow(10, Math.floor(Math.log10(aboutM))), share = aboutM / decade;
  return (share < 1.5 ? 1 : share < 3.5 ? 2 : share < 7.5 ? 5 : 10) * decade;
}

export function uprightTo(up: Vec3): Stand {
  const back = unit(up), seed: Vec3 = Math.abs(back[2]) < .9 ? [0, 0, 1] : [1, 0, 0];
  const right = unit(cross(seed, back));
  return [right, len(right) ? cross(right, scale(back, -1)) : [0, -1, 0], back];
}
