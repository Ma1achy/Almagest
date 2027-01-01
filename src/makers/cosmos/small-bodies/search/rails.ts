import { orbitAxes } from '../../../../universe/systems/orbits/orbit';
import type { StarSystem, Vector3 } from '../../../../universe/systems/record';
import { orbitalRail, type OrbitalCells, type SizeBand } from './cells';

const ROW = 12;
export interface Rail { readonly a: number; readonly e: number; readonly phase: number; readonly basis: readonly [Vector3, Vector3, Vector3] }
interface Band { readonly rows: Float64Array; made: number }

export class Rails {
  private readonly bands = new Map<number, Band>();

  constructor(private readonly system: StarSystem, private readonly about: string, private readonly cells: OrbitalCells) {}

  drawn(band: SizeBand, most: number): { readonly rows?: Float64Array; readonly made: number } {
    const size = Math.min(band.radialCells, band.count);
    let held = this.bands.get(band.first);
    if (!held) this.bands.set(band.first, held = { rows: new Float64Array(ROW * size), made: 0 });
    const from = held.made, to = Math.min(size, from + most);
    for (let cell = from; cell < to; cell++) {
      const { orbit } = orbitalRail(this.cells, band, cell), [x, y, z] = orbitAxes(this.system, this.about, orbit);
      held.rows.set([orbit.a, orbit.e, ...z, orbit.phase, ...x, ...y], ROW * cell);
    }
    held.made = to;
    return { made: to - from, ...to === size && { rows: held.rows } };
  }
}

export function railAt(rows: Float64Array, cell: number): Rail {
  const o = ROW * cell, row = (k: number): Vector3 => [rows[o + k]!, rows[o + k + 1]!, rows[o + k + 2]!];
  return { a: rows[o]!, e: rows[o + 1]!, phase: rows[o + 5]!, basis: [row(6), row(9), row(2)] };
}

// source: triangle inequality, an ellipse stays within a e of its mean distance, and no nearer than its plane
export function nextWithin(rows: Float64Array, from: number, [x, y, z]: Vector3, eyeDistanceM: number, reachM: number): number {
  const count = rows.length / ROW;
  for (let cell = from; cell < count; cell++) {
    const o = ROW * cell, a = rows[o]!;
    if (Math.abs(eyeDistanceM - a) - a * rows[o + 1]! > reachM) continue;
    if (Math.abs(x * rows[o + 2]! + y * rows[o + 3]! + z * rows[o + 4]!) <= reachM) return cell;
  }
  return count;
}
