import { scale } from '../../core/math/vec';
import type { Vec3 } from '../../core/physics/frames/coordinates';
import { mat3ToQuat } from '../../core/physics/frames/rotation';
import { failed, succeeded } from '../../core/result';
import { cameraFocalPx, defaultCamera, projectPoint3DToScreen } from '../../engine/render/camera/flight/state';
import { systemMarkPx } from '../../engine/render/level/system';
import type { Answer } from '../../universe/address/faces';
import type { MapMark, MapSign, MapViewport } from './gives';

export interface ChartSign extends MapSign { readonly positionM: Vec3; readonly radiusM: number }

type Axes = readonly [Vec3, Vec3, Vec3];

export function chartMarks(viewport: MapViewport, signs: readonly ChartSign[], reachM: number, axes: Axes): Answer<readonly MapMark[]> {
  const { widthPx, heightPx, most } = viewport;
  if (!(Number.isFinite(widthPx) && widthPx > 0 && Number.isFinite(heightPx) && heightPx > 0 && Number.isSafeInteger(most) && most >= 0)) {
    return failed({ kind: 'outside-law', law: 'map camera', says: 'Choose positive pixel dimensions and a whole mark budget' });
  }
  const camera = { ...defaultCamera(widthPx, heightPx), mode: 'fly' as const, winding: 1,
    flyQuat: mat3ToQuat(axes.flat()) };
  const focalPx = cameraFocalPx(camera);
  // source: a sphere of radius r fits in a camera with a half-angle θ at a distance r/sin(θ).
  const distanceM = reachM * Math.hypot(1, 2 * focalPx / Math.min(widthPx, heightPx));
  camera.flyPos = scale(axes[2], distanceM);
  const seen: MapMark[] = [];
  for (const { radiusM, ...sign } of signs) {
    const p = projectPoint3DToScreen(camera, ...sign.positionM);
    if (!p) continue;
    const [xPx, yPx, depthM] = p;
    if (xPx < 0 || yPx < 0 || xPx > widthPx || yPx > heightPx) continue;
    const radiusPx = Math.max(systemMarkPx / 2, radiusM * focalPx / depthM);
    seen.push({ ...sign, xPx, yPx, depthM, radiusPx });
  }
  return succeeded(seen.sort((a, b) => b.radiusPx - a.radiusPx || a.depthM - b.depthM || (a.address < b.address ? -1 : 1)).slice(0, most));
}

export function pickMark(marks: readonly MapMark[], xPx: number, yPx: number): MapMark | null {
  if (!Number.isFinite(xPx) || !Number.isFinite(yPx)) return null;
  let picked: MapMark | null = null, best = Infinity;
  for (const mark of marks) {
    const distance = Math.hypot(mark.xPx - xPx, mark.yPx - yPx);
    if (distance > mark.radiusPx || distance >= best) continue;
    picked = mark;
    best = distance;
  }
  return picked;
}
