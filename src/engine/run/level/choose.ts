import { motionErrorPx } from './forecast';
import { largest } from './visible';
import type { AnyKind, Level } from '../things/kind';
import type { Seen } from '../things/items';

export const ERROR_PX = 1;
export const LIGHT_ERROR = 0.01;
export const LEAST_PX = 0.4;
export const POINT_PX = { point: 3, mesh: 1.5 } as const;
export const MOST_ITEMS = 4096;

export interface LevelChoice { lengthM: number; light: number; pxPerM?: number }
export const inPixels = (distM: number, focalPx: number, e: number): LevelChoice => ({ lengthM: e * distM / focalPx, light: LIGHT_ERROR * e, pxPerM: focalPx / distM });
export const inMotionPixels = (distM: number, focalPx: number, baseErrorPx: number, speedMPerS: number, leadS: number): LevelChoice =>
  inPixels(distM, focalPx, motionErrorPx(baseErrorPx, speedMPerS, distM, focalPx, leadS));
export const DETAIL_STEP = 1.19;
export function wanted<R>(levels: readonly Level<R>[], data: R, off: LevelChoice,
  errorAt: (i: number) => LevelChoice = i => levels[i]!.error(data), previous = -1): number {
  const i = levels.findIndex((_, index) => {
    const x = errorAt(index);
    const margin = index < previous ? DETAIL_STEP : 1;
    return x.lengthM * margin < off.lengthM && x.light * margin <= off.light;
  });
  return i < 0 ? levels.length - 1 : i;
}
export function choose(kind: AnyKind, data: object, off: LevelChoice, ready: (level: number) => boolean,
  errorAt?: (i: number) => LevelChoice, previous?: number): { want: number; draw: number } {
  const preview = import.meta.env.DEV ? kind.previewLevel?.(data) : undefined;
  const want = preview ?? wanted(kind.levels, data, off, errorAt, previous);
  let draw = want;
  while (draw > 0 && !ready(draw)) draw--;
  return { want, draw };
}

export function sphereInView([x, y, z]: Seen['at'], r: number, camera: { width: number; height: number }, focalPx: number): boolean {
  if (Math.hypot(x, y, z) <= r) return true;
  if (z > r) return false;
  const w = 0.5 * camera.width / focalPx, h = 0.5 * camera.height / focalPx;
  return (Math.abs(x) + w * z) / Math.hypot(1, w) < r && (Math.abs(y) + h * z) / Math.hypot(1, h) < r;
}
export const inView = (s: Seen, camera: { width: number; height: number }, focalPx: number): boolean => sphereInView(s.at, s.entry.reachM, camera, focalPx);

export const outOfRange = (s: Seen): boolean => { const r = s.entry.kind.rangeM?.(s.entry.item.data);
return !s.entry.holds && !!r && (s.originM + s.entry.reachM < r[0] || s.distM > r[1]); };
const wide = (s: Seen) => s.originM <= s.entry.reachM ? Infinity : s.entry.reachM / s.originM;
export function pick(
  all: Iterable<Seen>,
  camera: { width: number; height: number },
  focalPx: number,
  most = MOST_ITEMS,
  previous?: ReadonlySet<string>
): { items: Seen[]; small: number; over: number } {
  let small = 0;
  const kept: Seen[] = [];
  for (const s of all) {
    if (outOfRange(s)) continue;
    if (s.entry.kind.point && s.entry.reachM * focalPx < POINT_PX.mesh * s.originM) continue;
    if (s.entry.reachM * focalPx < LEAST_PX * s.originM) { small++; continue; }
    if (inView(s, camera, focalPx)) kept.push(s);
  }
  const near = (a: Seen, b: Seen) => a.distM - b.distM || a.originM - b.originM || (a.entry.key < b.entry.key ? -1 : 1), over = Math.max(0, kept.length - most);
  if (over) {
    const selected = largest(kept.map(s => ({ s, key: s.entry.key, radiusPx: wide(s) * focalPx })), most, previous);
    kept.length = 0;
    for (const { s } of selected) kept.push(s);
  }
  return { items: kept.sort(near), small, over };
}

export const unit = (x: number) => Math.min(Math.max(x, 0), 1);
export function asPoint(s: Seen, focalPx: number): number {
  if (!s.entry.kind.point) return 0;
  const x = unit((POINT_PX.point - s.entry.reachM * focalPx / Math.max(s.originM, 1e-9)) / (POINT_PX.point - POINT_PX.mesh));
  return x * x * (3 - 2 * x);
}
