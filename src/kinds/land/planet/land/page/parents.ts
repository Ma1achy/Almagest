import { len, scale } from '../../../../../core/math/vec';
import type { Vec3 } from '../../../../../core/physics/frames/coordinates';
import type { GroundSamples } from '../../../../../engine/render/matter/gives';
import { nodeFields, soilRows } from '../../../../../engine/render/matter/surface/soil';
import { meanFour } from '../../../../../makers/land/terrain/landforms/tile';
import type { Read } from '../ground/choose';
import { SIDE, type Underlay } from '../ground/under';
import type { PageTable } from './table';

type Grid = GroundSamples & { pointsM: Vec3[] };
interface Mean { original: Grid; children: Grid[]; grid: Grid }

function restricted(parent: Grid, children: Grid[]): Grid {
  const row = SIDE + 1;
  const radius = (x: number, y: number) => {
    const right = Number(x > SIDE), bottom = Number(y > SIDE);
    const grid = children[right + 2 * bottom]!;
    return len(grid.pointsM[(y - bottom * SIDE) * row + x - right * SIDE]!);
  };
  const fields = new Float32Array(4 * parent.pointsM.length);
  const pointsM = parent.pointsM.map((p, n) => {
    fields.set(nodeFields(parent.rows!, n), 4 * n);
    const x = 2 * (n % row), y = 2 * Math.floor(n / row);
    // source: full weighting of a nodal grid, the mean of four bilinear child cells, with shared boundary nodes fixed.
    if (!x || !y || x === 2 * SIDE || y === 2 * SIDE) return p;
    const cell = (i: number, j: number) => meanFour(radius(i, j), radius(i + 1, j), radius(i, j + 1), radius(i + 1, j + 1));
    const r = meanFour(cell(x - 1, y - 1), cell(x, y - 1), cell(x - 1, y), cell(x, y));
    return scale(p, r / len(p));
  });
  const grid = { ...parent, pointsM };
  return { ...grid, rows: soilRows(grid, fields) };
}

export class ParentPages {
  private means = new Map<number, Mean>();
  private pairs = new Map<number, { fine: Grid; coarse: Grid }>();
  bytes = 0;

  at(slot: number) { return this.means.get(slot)?.grid; }

  fit(pages: readonly Read[], table: PageTable, under: Underlay, samples: readonly (Grid | undefined)[], growing: ReadonlyMap<number, unknown>) {
    const next = new Map<number, Mean>(), families = new Map<number, Grid[]>();
    this.bytes = 0;
    for (let i = pages.length - 1; i >= 0; i--) {
      const { slot, name } = pages[i]!;
      if (slot < 0 || growing.has(slot)) continue;
      const original = samples[slot]!;
      if (original.missing) continue;
      const children = families.get(slot);
      let grid = original;
      if (children && children.filter(Boolean).length === 4) {
        const known = this.means.get(slot);
        grid = known?.original === original && children.every((child, q) => child === known.children[q])
          ? known.grid : restricted(original, children);
        next.set(slot, { original, children, grid });
        this.bytes += grid.pointsM.length * 3 * Float64Array.BYTES_PER_ELEMENT + grid.rows!.byteLength;
      }
      const above = table.above(slot);
      if (above < 0) continue;
      let family = families.get(above);
      if (!family) families.set(above, family = []);
      family[(name.i & 1) + 2 * (name.j & 1)] = grid;
    }
    const pairs = new Map<number, { fine: Grid; coarse: Grid }>();
    for (const { slot, name } of pages) {
      if (slot < 0) continue;
      const parent = table.above(slot);
      if (parent < 0) continue;
      const fine = next.get(slot)?.grid ?? samples[slot]!;
      const coarse = next.get(parent)?.grid ?? samples[parent]!;
      const old = this.pairs.get(slot);
      if (old?.fine === fine && old.coarse === coarse) pairs.set(slot, old);
      else {
        under.set(slot, name.face, name.i, name.j, fine.pointsM, coarse.pointsM, Math.max(0, -(fine.relief?.[0] ?? 0)));
        pairs.set(slot, { fine, coarse });
      }
    }
    this.pairs = pairs;
    this.means = next;
  }
}

