import type { Metres, Radians, UnitInterval } from '../../../../core/units';
import { each } from '../../../../core/math/geometry/components';
import { faceOf } from '../../../../core/math/geometry/cube';
import type { MadeKind } from '../../../../makers/land/planet-sites/made/index';
import { EAST, NORTH, PLACE } from '../../../../makers/land/terrain/landforms/scene';
import { blockLevel, blockOf, onBlock, wideOf, type Strewn } from '../../../../makers/land/planet-sites/made/strewn';
import { broadAt, reachOf, type Maker } from '../../../../makers/land/local-ground/makers';
import { Ground, growthOf } from '../../../../makers/life/flora/sites/grown';
import type { Fields } from '../../fields/index';
import { worldFor } from '../../fields/near';
import type { Cell, PlaceContext } from '../kind';
import type { Quat } from '../../../../core/physics/matter/types';
import type { Vector3 } from '../../../../core/physics/matter/types';
import { grows, onPlace, siteOf, type Lie } from '../../../../makers/land/planet-sites/site-place';
import { recordedLie } from '../../../../makers/land/planet-sites/land/ground/relief';
import { cellMiddle, inCell } from '../place';
import { placedOver } from '../../../../makers/land/planet-sites/land/ground/datum-radius';
import { ownFrom, standingOver } from './stand-frame';

const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
type Body = NonNullable<PlaceContext['body']>;
const placedOf = (body: Body) => body.land?.place && (recordedLie(body.land) ?? worldFor(body.land, body.radiusM, body.terrain).placed);
export function madeShare(body: Body): (dir: Vector3) => UnitInterval {
  const p = placedOf(body);
  if (body.land?.strewn || grows(body.land)) return () => 1;
  return p ? dir => onPlace(p.lie, [...dir], body.radiusM).share : () => 0;
}
export interface MadeCell {
    maker: Maker; grown?: Ground; heading: Radians; zero: Metres; box: [Metres, Metres, Metres, Metres]; wholeM: number;
    origin: Vector3; turn: Quat;
  there(x: Metres, y: Metres, z: Metres): Vector3; uv(p: Vector3): readonly [number, number] | null; own(p: Vector3): Vector3;
}
const LOADS: Readonly<Record<string, Maker>> = { 'lava-embers': 'lava cinder' };
export const hasLoad = (land: { made?: MadeKind } | undefined): boolean => { const m = land?.made && siteOf(land.made); return !!m && m.site in LOADS; };
function loadOn(body: Body): { maker: Maker; heading: number; lie: Lie; level: number } | null {
  const m = body.land?.made && siteOf(body.land.made), maker = m && LOADS[m.site]; if (!maker) return null;
  return { maker, heading: 0, lie: { mid: PLACE, x: EAST, y: NORTH, reachM: reachOf(maker) }, level: 0 };
}
const SITE_REACH_M = 2000;
export const siteCell = (body: Body, cell: Cell): MadeCell | null =>
  cellAbout(body, cell, { maker: 'grown' as Maker, heading: 0, lie: { mid: PLACE, x: EAST, y: NORTH, reachM: SITE_REACH_M }, level: 0 });
// source: makers/land/planet-sites/made/strewn.ts, ground height in metres
export function madeCell(body: Body, cell: Cell, height?: (dir: Vector3) => number): MadeCell | null {
  if (body.land?.strewn && height) return strewnCell(body, body.land.strewn, cell, height);
  const place = body.land?.place ?? loadOn(body);
  if (!place) return null;
  return cellAbout(body, cell, 'lie' in place ? place : { ...placedOf(body)!, maker: place.maker, heading: place.heading });
}
function cellAbout(body: Body, cell: Cell, place: { maker: Maker; heading: Radians; lie: Lie; level: Metres }): MadeCell | null {
  const { lie, level: zero } = place,
    R = body.radiusM,
    middle = cellMiddle(cell, R),
    on = (v: Vector3) => [dot(v, lie.x) * R, dot(v, lie.y) * R] as const,
    [mx, my] = on(middle.dir);
  if (dot(middle.dir, lie.mid) <= 0 || Math.hypot(mx, my) > lie.reachM + middle.reachM) return null;
  const corners = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([u, v]) => on(inCell(cell, u!, v!))), xs = corners.map(c => c[0]), ys = corners.map(c => c[1]);
  const n = 2 ** cell.level;
  const there = (x: number, y: number, z: number): Vector3 => {
    const up = Math.sqrt(1 - (x * x + y * y) / (R * R));
    return placedOver(body, each(i => lie.mid[i]! * up + lie.x[i]! * x / R + lie.y[i]! * y / R), zero + z);
  };
  const turn = standingOver(body, lie.mid, place.heading), origin = there(mx, my, 0);
  return {
    maker: place.maker, heading: place.heading, zero, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], wholeM: 0.8 * lie.reachM, origin, turn, there,
    uv: p => {
      const a = faceOf([...p]), u = (a.u + 1) / 2 * n - cell.at[1], v = (a.v + 1) / 2 * n - cell.at[2];
      return a.face !== cell.at[0] || u < 0 || u >= 1 || v < 0 || v >= 1 ? null : [u, v];
    },
    own: ownFrom(turn, () => origin),
  };
}
export const recordedCell = (body: Body, cell: Cell): MadeCell | null =>
  body.land && recordedLie(body.land) ? madeCell(body, cell) : null;

// source: OURS, what stands wholly on a place of recorded height asks nothing of the world about it
export function onRecordedPlace(body: Body, cell: Cell): boolean {
  const made = recordedCell(body, cell);
  if (!made) return false;
  const [x0, y0, x1, y1] = made.box;
  return Math.hypot(Math.max(Math.abs(x0), Math.abs(x1)), Math.max(Math.abs(y0), Math.abs(y1))) < made.wholeM;
}
export function grownCell(body: Body, cell: Cell, fields: Fields): (MadeCell & { grown: Ground }) | null {
  const planet = grows(body.land) && worldFor(body.land!, body.radiusM, body.terrain).living; if (!planet) return null;
  const of = growthOf(planet),
    { causes } = of,
    R = body.radiusM,
    [face, i, j] = cell.at,
    n = 2 ** cell.level,
    at = (d: Vector3) => ({ body: body.id, dir: d, radiusM: R }),
    dir = (x: number, y: number): Vector3 => causes.dir(face, x, y);
  const a = causes.onFace(face, 2 * i / n - 1, 2 * j / n - 1),
    b = causes.onFace(face, 2 * (i + 1) / n - 1, 2 * (j + 1) / n - 1),
    box: MadeCell['box'] = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
  const ground = new Ground(of, face, { high: (x, y) => fields.at('land.relief', at(dir(x, y))), deep: (x, y) => fields.at('water.depth', at(dir(x, y))) });
  const mid = cellMiddle(cell, R).dir,
    heading = causes.heading(face, [...mid]),
    turn = standingOver(body, mid, heading);
  let centre: Vector3 | undefined;
  const origin = () => centre ??= placedOver(body, [...mid], fields.at('land.relief', at(mid)));
  return {
    maker: 'grown' as Maker, grown: ground, heading, zero: 0, box, wholeM: Infinity, get origin() { return origin(); }, turn,
    there: (x, y, z) => placedOver(body, [...dir(x, y)], z),
    uv: p => { const q = faceOf([...p]), u = (q.u + 1) / 2 * n - i, v = (q.v + 1) / 2 * n - j;
    return q.face !== face || u < 0 || u >= 1 || v < 0 || v >= 1 ? null : [u, v]; },
    own: ownFrom(turn, origin),
  };
}
function strewnCell(body: Body, strewn: Strewn, cell: Cell, height: (dir: Vector3) => number): MadeCell | null {
  const R = body.radiusM, coarser = cell.level - blockLevel(R), maker = wideOf(strewn);
  if (coarser < 0) return null;
  const [face, i, j] = cell.at,
    b = blockOf(R, body.land!.seed, face, i >> coarser, j >> coarser),
    turn = standingOver(body, b.mid, b.heading),
    n = 2 ** cell.level;
  const corners = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([u, v]) => onBlock(b, inCell(cell, u!, v!))), xs = corners.map(c => c[0]), ys = corners.map(c => c[1]);
  const dirAt = (x: number, y: number): Vector3 => {
    const p = (x - b.at[0]) / R, q = (y - b.at[1]) / R, up = Math.sqrt(1 - p * p - q * q);
    return each(c => b.mid[c]! * up + b.x[c]! * p + b.y[c]! * q);
  };
  const there = (x: number, y: number, z: number): Vector3 => {
    const d = dirAt(x, y);
    return placedOver(body, [...d], height(d) + z - broadAt(maker, [x, y])[0]!);
  };
  const mid = cellMiddle(cell, R).dir, origin: Vector3 = placedOver(body, [...mid], height(mid));
  return {
    maker, heading: b.heading, zero: 0, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], wholeM: Infinity, origin, turn, there,
    uv: p => { const a = faceOf([...p]), u = (a.u + 1) / 2 * n - i, v = (a.v + 1) / 2 * n - j;
    return a.face !== face || u < 0 || u >= 1 || v < 0 || v >= 1 ? null : [u, v]; },
    own: ownFrom(turn, () => origin),
  };
}
