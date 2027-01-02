import { each } from '../../../../core/math/geometry/components';
import { HOLM, isles, type Isle, type World } from '../../../../makers/land/local-ground/isles/index';
import { wetness } from '../../../../makers/life/flora/wet';
import type { Cell, PlaceContext } from '../kind';
import type { Quat } from '../../../../core/physics/matter/types';
import type { Vector3 } from '../../../../core/physics/matter/types';
import { cellMiddle } from '../place';
import { inFrame } from '../../../../core/physics/frames/stand';
import { placedOver } from '../../../../makers/land/planet-sites/land/ground/datum-radius';
import { standingOver } from './stand-frame';

export const ISLE_CELL = { cellM: 8000, reachM: 12000 } as const;
const INNER = 0.4;
export interface IslesOver { world: World; isles: Isle[]; wind: readonly [number, number]; turn: Quat; put(p: readonly [number, number, number]): [number, number, number] }
export function islesOver(ctx: Pick<PlaceContext, 'body' | 'fields'>, cell: Cell): IslesOver | null {
  const body = ctx.body, field = body?.land?.floats ?? 0;
  if (!body || !(field > 0)) return null;
  const R = body.radiusM, { dir } = cellMiddle(cell, R), turn = standingOver(body, dir), up = inFrame(turn, [0, 0, 1]), x = inFrame(turn, [1, 0, 0]), y = inFrame(turn, [0, 1, 0]);
  const way = (a: number, b: number): Vector3 => { const v = dir.map((d, i) => d + (x[i]! * a + y[i]! * b) / R), l = Math.hypot(...v); return each(i => v[i]! / l); };
  const year = ctx.fields.at('climate', { body: body.id, dir, radiusM: R }),
    mean = (f: (m: (typeof year)[number]) => number) => year.reduce((a, m) => a + f(m), 0) / year.length,
    kelvin = mean(m => m.kelvin);
  const [face, u, v] = cell.at,
    world: World = {
      ...HOLM,
      seed: (Math.imul(face * 6 + 1, 73856093) ^ Math.imul(u, 19349663) ^ Math.imul(v, 83492791) ^ Math.imul(body.land!.seed, 2654435)) >>> 8,
      g: body.gravity,
      field,
      air: 1,
      T: kelvin - 273.15,
      wet: wetness(kelvin, mean(m => m.rainMm), 1e9) };
  const e = INNER * ISLE_CELL.cellM, land = (a: number, b: number) => ctx.fields.at('land.relief', { body: body.id, dir: way(a, b), radiusM: R });
  const blow = mean(m => m.wind[0]), across = mean(m => m.wind[1]), still = Math.hypot(blow, across) < 0.5;
  const base = placedOver(body, [...dir], 0);
  return {
    world,
    isles: isles(world, -e, -e, e, e, 12, land),
    wind: still ? [2, 1] : [blow, across],
    turn,
    put: p => base.map((c, i) => c + up[i]! * p[2] + x[i]! * p[0] + y[i]! * p[1]) as [number, number, number] };
}
