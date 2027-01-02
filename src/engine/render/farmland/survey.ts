import type { FarmCell, FarmRegion, FieldBoundary } from '../../../makers/built/farmland/gives';
import type { LocalPoint2 } from '../../../makers/built/settlements/units';

interface Cover {
  readonly centreM: LocalPoint2;
  readonly planAreaM2: number;
  readonly pastureAreaM2: number;
}

interface Patch extends Cover {
  readonly cell: FarmCell;
}

export interface Survey extends Cover {
  readonly region: FarmRegion;
  readonly patches: readonly Patch[];
}

function cover(items: readonly Cover[]): Cover {
  let east = 0, north = 0, planAreaM2 = 0, pastureAreaM2 = 0;
  for (const item of items) {
    east += item.centreM[0] * item.planAreaM2;
    north += item.centreM[1] * item.planAreaM2;
    planAreaM2 += item.planAreaM2;
    pastureAreaM2 += item.pastureAreaM2;
  }
  return { centreM: [east / planAreaM2, north / planAreaM2], planAreaM2, pastureAreaM2 };
}

export function fromField(field: FieldBoundary): Cover {
  return { centreM: field.centreM, planAreaM2: field.planAreaM2,
    pastureAreaM2: field.pattern === 'pasture' ? field.planAreaM2 : 0 };
}

export function farmSurveys(regions: readonly FarmRegion[]): readonly Survey[] {
  return regions.filter(region => region.cells.length).map(region => {
    const patches = region.cells.map(cell => ({ ...cover(cell.fields.map(fromField)), cell }));
    return { ...cover(patches), region, patches };
  });
}
