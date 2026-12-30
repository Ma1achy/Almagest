import { succeeded } from '../../../../core/result';
import type { Answer } from '../../../../universe/address/faces';
import type { TownPlot } from '../../settlements/town';
import { pointInPolygon } from '../settlements/land/polygon';
import { screenWall } from '../architecture/buildings/house/front';
import { yard } from '../architecture/buildings/kinds';
import type { Hands, Vector3 } from '../architecture/buildings/solid';
import { flagDepthM, flagMarginM, type ShedBase } from '../architecture/shed';
import { handcart } from '../architecture/handcart';
import { localPoint, plotPoint, type Range } from './footprint';
import type { Foundation } from './foundation';

export interface Backyard {
  wall: [Vector3, Vector3];
  line?: [Vector3, Vector3];
  logs?: Vector3;
  cart?: Vector3;
  shed?: ShedBase;
}

export function backyard(plot: TownPlot, ranges: Range[], ground: Foundation): Answer<Backyard | undefined> {
  const { frame, widthM, depthM } = ground;
  const ring = plot.ring.map(point => localPoint(frame, point));
  const startM = Math.max(depthM, ...ranges.map(({ atM, depthM }) => atM[1] + depthM));
  const endM = Math.max(...ring.map(point => point[1]));
  // source: ESTIMATE, leave 0.5–1 m from each garden boundary, 3–5 m clear behind the last wing.
  const left = 0.6, right = widthM - left, back = endM - left, front = startM + 1;
  if (back - front < 3 || right - left < 3) return succeeded(undefined);
  const corners: Vector3[] = [];
  for (const x of [left, right]) for (const y of [front, back]) {
    if (!pointInPolygon(ring, x, y)) return succeeded(undefined);
    const sample = ground.heightAt(...plotPoint(frame, x, y));
    if (!sample.ok) return sample;
    corners.push([x, y, sample.value - frame.originM[2]]);
  }
  const space: Backyard = { wall: [corners[1]!, corners[3]!] };
  if (plot.residents > 0) space.line = [corners[0]!, corners[2]!];
  if (plot.building.timber && plot.residents > 0) {
    const y = back - 0.5;
    const sample = ground.heightAt(...plotPoint(frame, left, y));
    if (!sample.ok) return sample;
    space.logs = [left, y, sample.value - frame.originM[2]];
  }
  if (plot.workers > 0 && plot.building.cart && back - front > 4 && right - left > 4) {
    const x = right - 0.8, y = front + 1.6;
    const sample = ground.heightAt(...plotPoint(frame, x, y));
    if (!sample.ok) return sample;
    space.cart = [x, y, sample.value - frame.originM[2]];
  }
  // source: ESTIMATE, one covered work bay 2.5–3.5 m across, with 1 m left for the eaves and access.
  if (plot.workers > 0 && plot.building.timber && right - left >= 7 && back - front >= 8) {
    const widthM = 3, depthM = 2.5, x = right - widthM - 1, y = back - depthM - 1;
    let topM = -Infinity, bottomM = Infinity;
    // source: architecture/shed.ts, the flagged base projects 0.4 m on each side and extends 0.2 m into the ground.
    for (const u of [x - flagMarginM, x + widthM + flagMarginM]) for (const v of [y - flagMarginM, y + depthM + flagMarginM]) {
      const read = ground.heightAt(...plotPoint(frame, u, v));
      if (!read.ok) return read;
      const heightM = read.value - frame.originM[2];
      topM = Math.max(heightM, topM);
      bottomM = Math.min(heightM - flagDepthM, bottomM);
    }
    space.shed = { atM: [x, y, topM], widthM, depthM, bottomM };
  }
  return succeeded(space);
}

export function layYard(hands: Hands, space: Backyard): void {
  const { wall: [a, b], line, logs, cart } = space;
  // source: ESTIMATE, dry-stone yard boundary 0.8–1.2 m high, 0.3–0.5 m thick.
  const baseM = Math.min(a[2], b[2]);
  screenWall(hands, [a[0], a[1]], [b[0], b[1]], baseM, Math.max(a[2], b[2]) + 1,
    0.4, 'fieldstone', [], { top: x => a[2] + 1 + (b[2] - a[2]) * x / (b[0] - a[0]) });
  yard(hands, { line: line && [line], wood: logs && [logs] });
  if (cart) handcart(hands, cart);
}
