import { direction } from '../../../../core/math/geometry/cube';
import { childOf } from '../../../../core/random/chain';
import { succeeded, type Fault, type Result } from '../../../../core/result';
import type { WorldPeopleRecord } from '../people';
import type { Metres, UnitDir3 } from '../units';
import { selectRegionCores } from './suitability';
import type { RegionGrid } from './terrain';

export type RegionReading<E extends Fault> =
  (seed: number, direction: UnitDir3, size: number, halfExtentM: Metres) => Generator<void, Result<RegionGrid, E>>;

export interface RegionCentre {
  readonly cell: number;
  readonly seed: number;
  readonly direction: UnitDir3;
  readonly weight: number;
}

// source: the centre and the four first-level tile centres of a cube face.
const CUBE_CENTRES = [[0, 0], [-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]] as const;

export function* surveyRegions<E extends Fault>(record: WorldPeopleRecord, count: number, gridSize: number,
  halfExtentM: Metres, read: RegionReading<E>): Generator<void, Result<readonly RegionCentre[], E>> {
  // source: one coarse survey carries one cell for each row of the finer regional grid.
  const coarseSize = Math.max(8, Math.ceil(Math.sqrt(gridSize)));
  const candidates: RegionCentre[] = [];
  const home = record.lineage?.evidence?.spot.direction;
  const centres: UnitDir3[] = [];
  for (let face = 0; face < 6; face++) {
    for (const [u, v] of CUBE_CENTRES) centres.push(direction(face, u, v));
  }
  if (home) centres.push(home);
  for (const [cell, centre] of centres.entries()) {
    const seed = childOf(record.peopleSeed, 'land', cell);
    const grid = yield* read(seed, centre, coarseSize, halfExtentM);
    if (!grid.ok) return grid;
    const core = selectRegionCores(grid.value, seed, record.baseRecord, 1).cores[0];
    if (core) candidates.push({ cell, seed, direction: centre, weight: core.suitability.total });
  }
  return succeeded(candidates.sort((a, b) => b.weight - a.weight || a.cell - b.cell).slice(0, count));
}
