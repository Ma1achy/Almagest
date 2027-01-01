import type { FlightFrames } from '../../../../core/physics/frames/flight';
import { positionAt, convert, convertVector, move, PC_PER_KM, settle, type FramePosition, type Vec3 } from '../../../../core/physics/frames/coordinates';

type Solid = NonNullable<FlightFrames['solid']>[number];
// Source: flyBy's eye clearance and relief range in camera.ts.
const EYE_M = 0.005;
const RELIEF_RANGE = 0.05;
const inGround = (metres: number, s: Solid) => metres * (PC_PER_KM / 1000) / s.ground.unitPc;

function height(s: Solid, offset: Vec3): number {
  const distance = Math.hypot(...offset), high = distance - s.radius;
  const range = s.top !== undefined ? Math.max(s.top, RELIEF_RANGE * s.radius) : RELIEF_RANGE * s.radius;
  if (!(distance > 0) || !s.height && !s.levelM) return high;
  const way = offset.map(x => x / distance) as Vec3;
  return high - (s.height && high < range ? s.height(way) : s.levelM?.(way) ?? 0);
}

export const above = (s: Solid, p: FramePosition) => height(s, convert(p, s.ground).offset);

// Source: project the centre onto the line, then subtract half the chord by Pythagoras.
function chord(start: Vec3, step: Vec3) {
  const length = Math.hypot(...step);
  if (!(length > 0)) return;
  const direction = step.map(x => x / length) as Vec3;
  const along = -start.reduce((sum, x, i) => sum + x * direction[i]!, 0);
  if (along <= 0) return;
  const closest = start.map((x, i) => x + along * direction[i]!) as Vec3;
  const back = (distance: number) => closest.map((x, i) => x - distance * direction[i]!) as Vec3;
  return { length, along, closest, back };
}

export function ballEntry(radiusM: number, startM: Vec3, stepM: Vec3) {
  const path = chord(startM, stepM);
  if (!path || Math.hypot(...startM) < radiusM) return;
  const halfSquared = radiusM ** 2 - path.closest.reduce((sum, x) => sum + x * x, 0);
  if (halfSquared <= 0) return;
  const half = Math.sqrt(halfSquared);
  if (path.along - half > path.length) return;
  const point = path.back(half), distance = Math.hypot(...point);
  return { normal: point.map(x => x / distance) as Vec3, fraction: (path.along - half) / path.length };
}

const LOOKS = 64, HALVINGS = 48;
function unevenCrossing(s: Solid, start: Vec3, step: Vec3, least: number) {
  const at = (t: number) => start.map((x, i) => x + t * step[i]!) as Vec3, length = Math.hypot(...step);
  if (!(length > 0)) return;
  const along = -start.reduce((sum, x, i) => sum + x * step[i]!, 0) / length ** 2, room = (s.radius + s.top!) ** 2 - Math.hypot(...at(along)) ** 2;
  if (room <= 0) return;
  const half = Math.sqrt(room) / length, from = Math.max(0, along - half), to = Math.min(1, along + half);
  for (let i = 1, before = from; i <= LOOKS && to > from; i++) {
    const t = from + (to - from) * i / LOOKS;
    if (height(s, at(t)) < least) {
      let outside = before, inside = t;
      for (let k = 0; k < HALVINGS; k++) {
        const middle = (outside + inside) / 2;
        if (height(s, at(middle)) < least) inside = middle; else outside = middle;
      }
      return { offset: at(outside), fraction: outside };
    }
    before = t;
  }
}

function crossing(s: Solid, start: Vec3, step: Vec3, least: number) {
  if (height(s, start) <= least) return { offset: start, fraction: 0 };
  if (s.top !== undefined && (s.height || s.levelM)) return unevenCrossing(s, start, step, least);
  const path = chord(start, step);
  if (!path || path.along > path.length || height(s, path.closest) >= least) return;
  let inside = 0, outside = path.along;
  while (outside - inside > Number.EPSILON * Math.max(outside, s.radius)) {
    const middle = (inside + outside) / 2;
    if (height(s, path.back(middle)) < least) inside = middle;
    else outside = middle;
  }
  return { offset: path.back(outside), fraction: (path.along - outside) / path.length };
}

export function onGround(from: FramePosition, step: Vec3, frames: FlightFrames): FramePosition {
  const end = settle(move(from, convertVector(step, frames.scene, from.frame)), frames.known);
  let first = Infinity, stop = end;
  for (const s of frames.solid ?? []) {
    const least = inGround(EYE_M, s);
    const hit = crossing(s, convert(from, s.ground).offset, convertVector(step, frames.scene, s.ground), least);
    if (hit && hit.fraction < first) {
      first = hit.fraction;
      stop = settle(positionAt(s.ground, hit.offset), frames.known);
    }
    if (first < Infinity) continue;
    const up = least - above(s, end);
    if (!(up > 0)) continue;
    const offset = convert(end, s.ground).offset, distance = Math.hypot(...offset);
    if (distance > 0) stop = move(end, convertVector(offset.map(x => x / distance * up) as Vec3, s.ground, end.frame));
  }
  return stop;
}
