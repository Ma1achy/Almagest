import { each } from '../../../../core/math/components';
import { cameraEye, cameraFocalPx, cameraRotationMatrix, type CameraState } from '../../../../core/camera/state';

type V3 = readonly [number, number, number];
export interface Thing {
  at: V3;
  radius: number;
  sun?: boolean;
  chosen?: boolean;
  byArea?: boolean;
}
export type Subject = [xPx: number, yPx: number, radiusPx: number, weight: number];

export const SUBJECT_SHARE = 0.5;
const smooth = (a: number, b: number, x: number) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };

export function discArea(x: number, y: number, r: number, width: number, height: number): number {
  const rows = 64, from = Math.max(y - r, 0), to = Math.min(y + r, height);
  if (to <= from) return 0;
  let sum = 0;
  for (let i = 0; i < rows; i++) {
    const v = from + (i + 0.5) / rows * (to - from) - y, half = Math.sqrt(Math.max(r * r - v * v, 0));
    sum += Math.max(Math.min(x + half, width) - Math.max(x - half, 0), 0);
  }
  return sum * (to - from) / rows;
}

export function meterSubject(things: readonly Thing[], width: number, height: number, focal: number): Subject {
  let best: Subject = [0, 0, 0, 1], first = -1, near = Infinity;
  for (const { at, radius, sun, chosen, byArea } of things) {
    const d = Math.hypot(...at), ahead = -at[2];
    if ((sun && !chosen) || d <= radius || ahead <= 0) continue;
    const r = focal * radius / Math.sqrt(d * d - radius * radius) * d / ahead, x = width / 2 + focal * at[0] / ahead, y = height / 2 + focal * at[1] / ahead, area = discArea(x, y, r, width, height);
    if (area <= 0) continue;
    const off = Math.hypot(x - width / 2, y - height / 2), aimed = chosen ? 1 : 1 - smooth(0.15, 0.5, Math.max(off - r, 0) / (height / 2));
    const seen = aimed * smooth(2, 6, r);
    const rank = seen + Number(!!chosen);
    if (rank < first || (rank === first && off >= near)) continue;
    first = rank; near = off;
    best = [x, y, r, byArea ? 1 : 1 + seen * Math.max(SUBJECT_SHARE * width * height / Math.max(area, 16) - 1, 0)];
  }
  return best;
}

const DISC = 3;
export function thingsSeen(camera: CameraState, balls: readonly { eyeKm: V3; radiusKm: number; shines: boolean }[], kmPerUnit: number): Thing[] {
  const eye = cameraEye(camera), r = cameraRotationMatrix(camera), chosen = camera.goToFlight?.targetPos ?? camera.aim;
  const seen = (p: V3): V3 => {
    const d = each(i => p[i]! - eye[i]!);
    const row = (i: number) => r[i]! * d[0] + r[i + 1]! * d[1] + r[i + 2]! * d[2];
    return [row(0), row(3), row(6)];
  };
  const scenePosition = (eyeKm: V3) => each(i => eyeKm[i]! / kmPerUnit);
  const goal = chosen && seen(chosen), is = (at: V3, radius: number) => !!goal && Math.hypot(...goal.map((x, i) => x - at[i]!)) <= radius * 1.01 + 1e-9 * Math.hypot(...at);
  return [
    { at: seen([0, 0, 0]), radius: DISC, chosen: is(seen([0, 0, 0]), DISC) && !balls.some(b => is(scenePosition(b.eyeKm), b.radiusKm / kmPerUnit)) },
    ...balls.map(b => { const at = scenePosition(b.eyeKm), radius = b.radiusKm / kmPerUnit;
    return { at, radius, sun: b.shines, byArea: !b.shines, chosen: is(at, radius) }; }),
  ];
}
export const subjectOf = (camera: CameraState, balls: Parameters<typeof thingsSeen>[1], kmPerUnit: number): Subject =>
  meterSubject(thingsSeen(camera, balls, kmPerUnit), camera.width, camera.height, cameraFocalPx(camera));
