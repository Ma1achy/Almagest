import type { SettlementSite } from '../siting/sites';
import type { RegionGrid } from '../siting/terrain';
import type { TownWork } from '../town';
import { distance2M, type Metres, type Years } from '../units';

export function millOnStream(grid: RegionGrid, site: SettlementSite, radiusM: Metres, builtYear: Years): TownWork | undefined {
  let nearest = radiusM;
  let mill: TownWork | undefined;
  for (const stream of grid.streams) {
    for (const [index, at] of stream.points.entries()) {
      const next = stream.elevationsM[index + 1];
      const elevationM = stream.elevationsM[index]!;
      if (next === undefined || elevationM <= next || !(stream.widthsM[index]! > 0)) continue;
      const distance = distance2M(at, site.centre);
      if (distance > nearest || mill && distance === nearest) continue;
      nearest = distance;
      mill = { id: `${site.address}/work/mill-1`, kind: 'water-mill', at, elevationM, builtYear,
        why: `grain mill on a descending channel in stream ${stream.id}` };
    }
  }
  return mill;
}
