/** For kinds that put down what a piece of land made by hand has on it (photometric/body/land/placed.ts): a cell seen on the place's own axes, and back. */
import { faceOf } from '../photometric/body/land/cube';
import { onPlace, type PlacedLand } from '../photometric/body/land/placed';
import { worldFor } from './fields/near';
import type { Cell, PlaceContext, Quat } from './kind';
import type { V3 } from './matter/types';
import { cellMiddle, inCell } from './place';
import { inFrame, standing } from './stand';

const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
type Body = NonNullable<PlaceContext['body']>;
/** How much of the ground is the made place's, 0 to 1. */
export function madeShare(body: Body): (dir: V3) => number {
  const p = body.land?.place && worldFor(body.land, body.radiusM).placed;
  return p ? dir => onPlace(p.lie, [...dir], body.radiusM).share : () => 0;
}
export interface MadeCell {
  place: PlacedLand; /** Level of the place, m. */ zero: number; /** The cell on the place's axes, m. */ box: [number, number, number, number]; /** Radius within which the ground is all the place's, m. */ wholeM: number;
  /** One origin and one way round for all of the cell. All cells have the axes of the place itself: over its few kilometres the ground turns by a thousandth. */ origin: V3; turn: Quat;
  /** A point of the place, m on its axes, in the body's frame; its place in the cell, or null outside; and on the axes of `turn` from `origin`. */
  there(x: number, y: number, z: number): V3; uv(p: V3): readonly [number, number] | null; own(p: V3): V3;
}
/** Null where the cell has nothing of a made place. */
export function madeCell(body: Body, cell: Cell): MadeCell | null {
  const place = body.land?.place;
  if (!place) return null;
  const { lie, level: zero } = worldFor(body.land!, body.radiusM).placed!, R = body.radiusM, middle = cellMiddle(cell, R), on = (v: V3) => [dot(v, lie.x) * R, dot(v, lie.y) * R] as const, [mx, my] = on(middle.dir);
  if (dot(middle.dir, lie.mid) <= 0 || Math.hypot(mx, my) > lie.reachM + middle.reachM) return null;
  const corners = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([u, v]) => on(inCell(cell, u!, v!))), xs = corners.map(c => c[0]), ys = corners.map(c => c[1]);
  const turn = standing(lie.mid, place.heading), axes = [inFrame(turn, [1, 0, 0]), inFrame(turn, [0, 1, 0]), inFrame(turn, [0, 0, 1])] as const, n = 2 ** cell.level;
  const there = (x: number, y: number, z: number): V3 => { const up = Math.sqrt(1 - (x * x + y * y) / (R * R)), k = R + zero + z; return [0, 1, 2].map(i => (lie.mid[i]! * up + lie.x[i]! * x / R + lie.y[i]! * y / R) * k) as unknown as V3; }, origin = there(mx, my, 0);
  return {
    place, zero, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], wholeM: 0.8 * lie.reachM, origin, turn, there,
    uv: p => { const a = faceOf([...p]), u = (a.u + 1) / 2 * n - cell.at[1], v = (a.v + 1) / 2 * n - cell.at[2]; return a.face !== cell.at[0] || u < 0 || u >= 1 || v < 0 || v >= 1 ? null : [u, v]; },
    own: p => { const q = [p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]]; return [dot(q, axes[0]), dot(q, axes[1]), dot(q, axes[2])]; },
  };
}
