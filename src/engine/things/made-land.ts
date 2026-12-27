/** For kinds that put down what a piece of land made by hand has on it (kinds/planet/land/made/placed.ts): a cell seen on the place's own axes, and back. */
import { faceOf } from '../../core/math/cube';
import { onOld, siteOf, type MadeKind } from '../../kinds/planet/land/made/index';
import { onPlace, type Lie } from '../../kinds/planet/land/made/placed';
import { EAST, NORTH, PLACE } from '../../makers/land/landforms/scene';
import { blockLevel, blockOf, onBlock, wideOf, type Strewn } from '../../kinds/planet/land/made/strewn';
import { broadAt, reachOf, type Maker } from '../../makers/ground/makers';
import { Ground, growthOf } from '../../makers/flora/sites/grown';
import type { Fields } from '../fields/index';
import { worldFor } from '../fields/near';
import type { Cell, PlaceContext, Quat } from '../kind';
import type { V3 } from '../../core/matter/types';
import { grows } from '../../kinds/planet/land/ground/relief';
import { cellMiddle, inCell } from '../place';
import { inFrame, standing } from '../level/stand';

const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
type Body = NonNullable<PlaceContext['body']>;
/** How much of the ground is the made place's, 0 to 1. */
export function madeShare(body: Body): (dir: V3) => number {
  const p = body.land?.place && worldFor(body.land, body.radiusM).placed;
  // The old ground all over a world leaves nothing to others, nor does what grows by its causes.
  if (body.land?.strewn || grows(body.land)) return () => 1;
  return p ? dir => onPlace(p.lie, [...dir], body.radiusM).share : () => 0;
}
export interface MadeCell {
  /** Who makes what lies there. */ maker: Maker; /** What grows there where no place has a maker: by the causes of the world's own maps. */ grown?: Ground; heading: number; /** Level of the place, m. */ zero: number; /** The cell on the place's axes, m. */ box: [number, number, number, number]; /** Radius within which the ground is all the place's, m. */ wholeM: number;
  /** One origin and one way round for all of the cell. All cells have the axes of the place itself: over its few kilometres the ground turns by a thousandth. */ origin: V3; turn: Quat;
  /** A point of the place, m on its axes, in the body's frame; its place in the cell, or null outside; and on the axes of `turn` from `origin`. */
  there(x: number, y: number, z: number): V3; uv(p: V3): readonly [number, number] | null; own(p: V3): V3;
}
/** Loose rock of the ground's makers on a place that is a world of its own (land-makers), by that place: the same axes, its zero on the globe. */
const LOADS: Readonly<Record<string, Maker>> = { 'lava-embers': 'lava cinder' };
export const hasLoad = (land: { made?: MadeKind } | undefined): boolean => { const m = land?.made && siteOf(land.made); return !!m && m.site in LOADS; };
function loadOn(body: Body): { maker: Maker; heading: number; lie: Lie; level: number } | null {
  const m = body.land?.made && siteOf(body.land.made), maker = m && LOADS[m.site]; if (!maker) return null;
  return { maker, heading: Math.PI, lie: { mid: onOld([...PLACE]), x: onOld([...EAST]), y: onOld([...NORTH]), reachM: reachOf(maker) }, level: 0 };
}
/** Null where the cell has nothing of a made place. `height`: of the world's ground, m, where the old ground lies all over it (kinds/planet/land/made/strewn.ts). */
export function madeCell(body: Body, cell: Cell, height?: (dir: V3) => number): MadeCell | null {
  if (body.land?.strewn && height) return strewnCell(body, body.land.strewn, cell, height);
  const place = body.land?.place ?? loadOn(body);
  if (!place) return null;
  const { lie, level: zero } = 'lie' in place ? place : worldFor(body.land!, body.radiusM).placed!, R = body.radiusM, middle = cellMiddle(cell, R), on = (v: V3) => [dot(v, lie.x) * R, dot(v, lie.y) * R] as const, [mx, my] = on(middle.dir);
  if (dot(middle.dir, lie.mid) <= 0 || Math.hypot(mx, my) > lie.reachM + middle.reachM) return null;
  const corners = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([u, v]) => on(inCell(cell, u!, v!))), xs = corners.map(c => c[0]), ys = corners.map(c => c[1]);
  const turn = standing(lie.mid, place.heading), axes = [inFrame(turn, [1, 0, 0]), inFrame(turn, [0, 1, 0]), inFrame(turn, [0, 0, 1])] as const, n = 2 ** cell.level;
  const there = (x: number, y: number, z: number): V3 => { const up = Math.sqrt(1 - (x * x + y * y) / (R * R)), k = R + zero + z; return [0, 1, 2].map(i => (lie.mid[i]! * up + lie.x[i]! * x / R + lie.y[i]! * y / R) * k) as unknown as V3; }, origin = there(mx, my, 0);
  return {
    maker: place.maker, heading: place.heading, zero, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], wholeM: 0.8 * lie.reachM, origin, turn, there,
    uv: p => { const a = faceOf([...p]), u = (a.u + 1) / 2 * n - cell.at[1], v = (a.v + 1) / 2 * n - cell.at[2]; return a.face !== cell.at[0] || u < 0 || u >= 1 || v < 0 || v >= 1 ? null : [u, v]; },
    own: p => { const q = [p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]]; return [dot(q, axes[0]), dot(q, axes[1]), dot(q, axes[2])]; },
  };
}
/** A cell of a living world that nobody drew (`Land.grown`): on the lattice of its causes (kinds/planet/living/ground/causes.ts), whose axes run on through all cells of a face. Heights are over the world's zero. */
export function grownCell(body: Body, cell: Cell, fields: Fields): (MadeCell & { grown: Ground }) | null {
  const planet = grows(body.land) && worldFor(body.land!, body.radiusM).living; if (!planet) return null;
  const of = growthOf(planet), { causes } = of, R = body.radiusM, [face, i, j] = cell.at, n = 2 ** cell.level, at = (d: V3) => ({ body: body.id, dir: d, radiusM: R }), dir = (x: number, y: number): V3 => causes.dir(face, x, y);
  const a = causes.onFace(face, 2 * i / n - 1, 2 * j / n - 1), b = causes.onFace(face, 2 * (i + 1) / n - 1, 2 * (j + 1) / n - 1), box: MadeCell['box'] = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
  const ground = new Ground(of, face, { high: (x, y) => fields.at('land.height', at(dir(x, y))), deep: (x, y) => fields.at('water.depth', at(dir(x, y))) });
  const mid = cellMiddle(cell, R).dir, heading = causes.heading(face, [...mid]), turn = standing(mid, heading), axes = [inFrame(turn, [1, 0, 0]), inFrame(turn, [0, 1, 0]), inFrame(turn, [0, 0, 1])] as const, k = R + fields.at('land.height', at(mid)), origin: V3 = [mid[0] * k, mid[1] * k, mid[2] * k];
  return {
    maker: 'grown' as Maker, grown: ground, heading, zero: 0, box, wholeM: Infinity, origin, turn,
    there: (x, y, z) => { const d = dir(x, y), r = R + z; return [d[0] * r, d[1] * r, d[2] * r]; },
    uv: p => { const q = faceOf([...p]), u = (q.u + 1) / 2 * n - i, v = (q.v + 1) / 2 * n - j; return q.face !== face || u < 0 || u >= 1 || v < 0 || v >= 1 ? null : [u, v]; },
    own: p => { const q = [p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]]; return [dot(q, axes[0]), dot(q, axes[1]), dot(q, axes[2])]; },
  };
}
/** A cell of a world with the old ground all over it: all of it lies in one block. What lies there keeps its height over the maker's broad lie, on the world's own. */
function strewnCell(body: Body, strewn: Strewn, cell: Cell, height: (dir: V3) => number): MadeCell | null {
  const R = body.radiusM, coarser = cell.level - blockLevel(R), maker = wideOf(strewn);
  if (coarser < 0) return null;
  const [face, i, j] = cell.at, b = blockOf(R, body.land!.seed, face, i >> coarser, j >> coarser), turn = standing(b.mid, b.heading), axes = [inFrame(turn, [1, 0, 0]), inFrame(turn, [0, 1, 0]), inFrame(turn, [0, 0, 1])] as const, n = 2 ** cell.level;
  const corners = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([u, v]) => onBlock(b, inCell(cell, u!, v!))), xs = corners.map(c => c[0]), ys = corners.map(c => c[1]);
  const dirAt = (x: number, y: number): V3 => { const p = (x - b.at[0]) / R, q = (y - b.at[1]) / R, up = Math.sqrt(1 - p * p - q * q); return [0, 1, 2].map(c => b.mid[c]! * up + b.x[c]! * p + b.y[c]! * q) as unknown as V3; };
  const there = (x: number, y: number, z: number): V3 => { const d = dirAt(x, y), k = R + height(d) + z - broadAt(maker, [x, y])[0]!; return [d[0] * k, d[1] * k, d[2] * k]; };
  const mid = cellMiddle(cell, R).dir, k = R + height(mid), origin: V3 = [mid[0] * k, mid[1] * k, mid[2] * k];
  return {
    maker, heading: b.heading, zero: 0, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], wholeM: Infinity, origin, turn, there,
    uv: p => { const a = faceOf([...p]), u = (a.u + 1) / 2 * n - i, v = (a.v + 1) / 2 * n - j; return a.face !== face || u < 0 || u >= 1 || v < 0 || v >= 1 ? null : [u, v]; },
    own: p => { const q = [p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]]; return [dot(q, axes[0]), dot(q, axes[1]), dot(q, axes[2])]; },
  };
}
