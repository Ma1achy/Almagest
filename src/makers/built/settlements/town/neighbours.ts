import { hypot } from '../../../../core/math/det';
import { sampleGridField, type RegionGrid } from '../siting/terrain';
import type { TownPlot } from '../town';
import type { LocalPoint2 } from '../units';

export function townBuildings(plots: readonly TownPlot[], blocks: ReadonlyMap<string, readonly TownPlot[]>, grid: RegionGrid, cart: boolean) {
  const detailed = new Map<string, readonly TownPlot[]>();
  let complete: readonly TownPlot[] | undefined;
  const joints = new Map<string, { plot: TownPlot; side: 0 | 1 }[]>();
  const key = ([x, y]: LocalPoint2) => {
    // source: millimetre join tolerance on the two independently rotated plot edges.
    return x.toFixed(3) + '/' + y.toFixed(3);
  };
  for (const plot of plots) {
    for (const side of [0, 1] as const) {
      const corner = key(plot.building.footprint[side]!);
      const ends = joints.get(corner) ?? [];
      ends.push({ plot, side });
      joints.set(corner, ends);
    }
  }
  function finish(plot: TownPlot): TownPlot {
    const [left, right] = plot.building.footprint;
    const touches = (point: LocalPoint2, opposite: 0 | 1) => joints.get(key(point))!.some(end => {
      if (end.side !== opposite || end.plot === plot) return false;
      const [a, b] = end.plot.building.footprint;
      const dx = right![0] - left![0], dy = right![1] - left![1];
      const ex = b![0] - a![0], ey = b![1] - a![1];
      // source: scalar product of two parallel frontage vectors pointing the same way.
      return dx * ex + dy * ey >= hypot(dx, dy) * hypot(ex, ey) * (1 - 8 * Number.EPSILON);
    });
    const timber = grid.unknown.includes('wood') ? undefined : sampleGridField(grid, grid.woodWorth, ...plot.centre);
    return { ...plot, building: { ...plot.building, timber, cart, party: [touches(left!, 1), touches(right!, 0)] } };
  }

  function plotsInBlock(id: string): readonly TownPlot[] {
    const known = detailed.get(id);
    if (known) return known;
    const block = blocks.get(id);
    if (!block) return [];
    const made = block.map(finish);
    detailed.set(id, made);
    return made;
  }

  return {
    plotsInBlock,
    all() {
      if (complete) return complete;
      const next = new Map<string, number>();
      complete = plots.map(({ blockId }) => {
        const index = next.get(blockId) ?? 0;
        next.set(blockId, index + 1);
        return plotsInBlock(blockId)[index]!;
      });
      return complete;
    },
  };
}
