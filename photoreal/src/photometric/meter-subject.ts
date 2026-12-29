/** What the camera is aimed at or flying to: the light meter counts it as a stated share of the picture however small it is. */
import { cameraEye, cameraFocalPx, cameraRotationMatrix, type CameraState } from '../rosse-core/camera';

type V3 = readonly [number, number, number];
/** A ball about something one can aim at: its middle seen from the camera (right, down, back; any unit) and its radius. */
export interface Thing { at: V3; radius: number; /** Only counts when the camera is locked on it or flies to it: a sun in a landscape is not its subject. */ sun?: boolean; /** The camera is locked on it or flies to it. */ chosen?: boolean }
/** Middle and radius in pixels, and the weight of each block on it over one beside it. */
export type Subject = [x: number, y: number, radius: number, weight: number];

/** The subject weighs at least this much of what the whole picture does. */
export const SUBJECT_SHARE = 0.5;
const smooth = (a: number, b: number, x: number) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };

/** Pixels of the picture inside a disc. */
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
  for (const { at, radius, sun, chosen } of things) {
    const d = Math.hypot(...at), ahead = -at[2];
    // From inside it, or beside the picture's half of space, there is no disc.
    if ((sun && !chosen) || d <= radius || ahead <= 0) continue;
    const r = focal * radius / Math.sqrt(d * d - radius * radius) * d / ahead, x = width / 2 + focal * at[0] / ahead, y = height / 2 + focal * at[1] / ahead, area = discArea(x, y, r, width, height);
    if (area <= 0) continue;
    const off = Math.hypot(x - width / 2, y - height / 2), aimed = chosen ? 1 : 1 - smooth(0.15, 0.5, Math.max(off - r, 0) / (height / 2));
    // Three blocks wide it is a disc; under one it is a point, and its light is spread over the block anyway.
    const seen = aimed * smooth(2, 6, r);
    // What was chosen goes before what is merely in the middle; of two there, the nearer to it.
    const rank = seen + Number(!!chosen);
    if (rank < first || (rank === first && off >= near)) continue;
    first = rank; near = off;
    best = [x, y, r, 1 + seen * Math.max(SUBJECT_SHARE * width * height / Math.max(area, 16) - 1, 0)];
  }
  return best;
}

/** Radius of a galaxy's bright disc about the scene's origin, scale lengths. */
const DISC = 3;
/** What there is to aim at. `balls`: middles in km on the camera's axes; `kmPerUnit` turns them into the scene's lengths. */
export function thingsSeen(camera: CameraState, balls: readonly { eyeKm: V3; radiusKm: number; shines: boolean }[], kmPerUnit: number): Thing[] {
  const eye = cameraEye(camera), r = cameraRotationMatrix(camera), chosen = camera.goToFlight?.targetPos ?? camera.aim;
  const seen = (p: V3): V3 => { const d = p.map((x, i) => x - eye[i]!); return [0, 3, 6].map(i => r[i]! * d[0]! + r[i + 1]! * d[1]! + r[i + 2]! * d[2]!) as unknown as V3; };
  const goal = chosen && seen(chosen), is = (at: V3, radius: number) => !!goal && Math.hypot(...goal.map((x, i) => x - at[i]!)) <= radius * 1.01 + 1e-9 * Math.hypot(...at);
  return [
    { at: seen([0, 0, 0]), radius: DISC, chosen: is(seen([0, 0, 0]), DISC) && !balls.some(b => is(b.eyeKm.map(x => x / kmPerUnit) as unknown as V3, b.radiusKm / kmPerUnit)) },
    ...balls.map(b => { const at = b.eyeKm.map(x => x / kmPerUnit) as unknown as V3, radius = b.radiusKm / kmPerUnit; return { at, radius, sun: b.shines, chosen: is(at, radius) }; }),
  ];
}
export const subjectOf = (camera: CameraState, balls: Parameters<typeof thingsSeen>[1], kmPerUnit: number): Subject =>
  meterSubject(thingsSeen(camera, balls, kmPerUnit), camera.width, camera.height, cameraFocalPx(camera));
