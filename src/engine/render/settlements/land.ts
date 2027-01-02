import { LAND_USE_CODE, type RegionSettlements } from '../../../makers/built/settlements/siting/sites';
import { gridPointOf, sampleGridField, type RegionGrid } from '../../../makers/built/settlements/siting/terrain';
import type { LocalPoint2 } from '../../../makers/built/settlements/units';
import type { FlatScene } from '../debug-picture/scene';
import { SETTLEMENT_COLOURS, drawPolyline3, type BodyTangentFrame } from './draw';

export function drawLandUse(scene: FlatScene, tangent: BodyTangentFrame, grid: RegionGrid, settlements: RegionSettlements): number {
  const { landUseByCell } = settlements, { size, stepM } = grid;
  const arable = LAND_USE_CODE.arable, pasture = LAND_USE_CODE.pasture, half = stepM / 2;
  const crop = (cover: number | undefined): boolean => cover === arable || cover === pasture;
  let lines = 0;
  const edge = (cover: number, neighbour: number | undefined, points: readonly LocalPoint2[]) => {
    if (cover === neighbour || !crop(cover) && !crop(neighbour)) return;
    const heights = points.map(([eastM, northM]) => sampleGridField(grid, grid.elevationM, eastM, northM));
    const colour = cover === arable || neighbour === arable ? SETTLEMENT_COLOURS.squareFill : SETTLEMENT_COLOURS.marketFill;
    lines += drawPolyline3(scene, tangent, points, heights, colour, 0);
  };
  for (let i = 0; i < landUseByCell.length; i++) {
    const [eastM, northM] = gridPointOf(grid, i);
    const row = Math.floor(i / size), column = i % size, here = landUseByCell[i]!;
    const westM = eastM - half, eastEdgeM = eastM + half, southM = northM - half, northEdgeM = northM + half;
    edge(here, column + 1 < size ? landUseByCell[i + 1] : undefined, [[eastEdgeM, southM], [eastEdgeM, northEdgeM]]);
    edge(here, row + 1 < size ? landUseByCell[i + size] : undefined, [[westM, northEdgeM], [eastEdgeM, northEdgeM]]);
    if (column === 0) edge(here, undefined, [[westM, southM], [westM, northEdgeM]]);
    if (row === 0) edge(here, undefined, [[westM, southM], [eastEdgeM, southM]]);
  }
  return lines;
}
