import { hypot } from '../../../core/math/det';
import { failed, succeeded } from '../../../core/result';
import type { FarmCoverage, FarmRegion } from '../../../makers/built/farmland/gives';
import { parcelsWithin } from '../../../makers/built/farmland/parcels';
import { polygonAreaM2 } from '../../../makers/built/settlements/units';
import { sphereDirToLocal } from '../../../makers/built/settlements/world';
import type { Answer, Spot } from '../../../universe/address/faces';

export function farmCoverage(regions: readonly FarmRegion[], radiusM: number, { direction, cellM }: Spot): Answer<FarmCoverage> {
  const length = hypot(...direction);
  if (!Number.isFinite(length) || Math.abs(length - 1) > 1e-6 || !Number.isFinite(cellM) || cellM <= 0) {
    return failed({ kind: 'outside-law', law: 'farm coverage', says: 'Give a unit direction and a positive cell size in metres.' });
  }
  let arableM2 = 0, pastureM2 = 0;
  for (const region of regions) {
    const [eastM, northM, facing] = sphereDirToLocal(region.centre, direction, radiusM);
    if (facing <= 0 || Math.max(Math.abs(eastM), Math.abs(northM)) >= (region.spanM + cellM) / 2) continue;
    const reachesM = (cellM + region.cellM) / 2;
    for (const cell of region.cells) {
      if (Math.max(Math.abs(eastM - cell.centreM[0]), Math.abs(northM - cell.centreM[1])) >= reachesM) continue;
      for (const field of cell.fields) {
        const insideM2 = polygonAreaM2(parcelsWithin(field.ringM, [eastM, northM], cellM));
        if (field.pattern === 'pasture') pastureM2 += insideM2;
        else arableM2 += insideM2;
      }
    }
  }
  const areaM2 = cellM * cellM;
  return succeeded({ arableShare: arableM2 / areaM2, pastureShare: pastureM2 / areaM2 });
}
