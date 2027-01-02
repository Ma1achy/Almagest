import { nextTurn } from '../../../core/workers/turn';
import { failed, succeeded } from '../../../core/result';
import type { FarmCell, FarmRegion, FieldBoundary } from '../../../makers/built/farmland/gives';
import { arablePattern } from '../../../makers/built/farmland/holding';
import { surveyParcels } from '../../../makers/built/farmland/parcels';
import { LAND_USE_CODE } from '../../../makers/built/settlements/siting/sites';
import { gridPointOf } from '../../../makers/built/settlements/siting/terrain';
import { polygonAreaM2, polygonCentroid, SQUARE_METRES_PER_HA } from '../../../makers/built/settlements/units';
import { localToSphereDir, type WorldCivilisation, type WorldRegionPatch } from '../../../makers/built/settlements/world';
import { waterOn } from '../../../core/physics/matter/weather/wet';
import type { Waters } from '../../../makers/land/waters/gives';
import type { Answer } from '../../../universe/address/faces';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { farmCorridors } from './corridors';

const arableUses = ['grain', 'garden', 'orchard'] as const;

function largestUse(budget: Record<FieldBoundary['use'], number>): FieldBoundary['use'] {
  return arableUses.reduce((largest, use) => budget[use] > budget[largest] ? use : largest);
}

export async function layFarmRegion(world: WorldCivilisation, region: WorldRegionPatch, waters: Waters, firstOnly = false): Promise<Answer<FarmRegion>> {
  const { grid, settlements, centreDir: centre, regionAddress: address } = region;
  const parts = placeParts(address);
  if (!parts.ok || !parts.value.body) return failed({ kind: 'outside-law', law: 'farm region', says: 'Use the addressed settlement plan.' });
  const parent = parts.value;
  const cellM = grid.stepM, spanM = grid.halfExtentM * 2;
  const { snapshot, record: { baseRecord: people }, causes: { radiusM } } = world;
  const { society, demography, food, environment } = people;
  const arableDiet = food.grain + food.garden + food.orchard;
  const diet = arableDiet + food.paddy + food.herd + food.fish + food.brought;
  const holdingM2 = SQUARE_METRES_PER_HA * people.food.landPerHeadHa * demography.householdSize;
  const holdings = Math.ceil(cellM * cellM / holdingM2);
  if (!Number.isSafeInteger(holdings) || holdings < 1 || !Number.isFinite(holdingM2)) {
    return failed({ kind: 'outside-law', law: 'farm holdings', says: 'Land per household must define a finite positive plot area.' });
  }
  const peopleAt = new Map(settlements.sites.map(site => {
    const heads = site.populationCount + site.ruralPopulationCount;
    const perDietShareM2 = diet && heads * snapshot.landPerHeadHa * snapshot.localFoodShare * SQUARE_METRES_PER_HA / diet;
    return [site.index, { site, areaM2: {
      grain: perDietShareM2 * food.grain, garden: perDietShareM2 * food.garden,
      orchard: perDietShareM2 * food.orchard, pasture: perDietShareM2 * food.herd,
    } }];
  }));
  const order = Array.from(settlements.landUseByCell.keys()).filter(i => !grid.isSea[i]
    && (settlements.landUseByCell[i] === LAND_USE_CODE.arable || settlements.landUseByCell[i] === LAND_USE_CODE.pasture));
  order.sort((a, b) => grid.soilWorth[b]! - grid.soilWorth[a]! || grid.slopeRatio[a]! - grid.slopeRatio[b]! || a - b);
  const clearOfCorridors = farmCorridors(region);
  const cells: FarmCell[] = [];
  for (const i of order) {
    const farm = peopleAt.get(settlements.ownerByCell[i]!);
    if (!farm) continue;
    const { site, areaM2: budget } = farm;
    const arable = settlements.landUseByCell[i] === LAND_USE_CODE.arable;
    const chooseUse = () => arable ? largestUse(budget) : 'pasture';
    if (budget[chooseUse()] <= 0) continue;
    const centreM = gridPointOf(grid, i), grade = grid.slopeRatio[i]!;
    const pattern = !arable ? 'pasture' : arablePattern(grade, environment.ploughMaxSlope, {
      enclosed: society.enclosed, inheritanceSplit: society.splitInheritance, surveying: society.planningOrder,
    });
    const thing = `${parent.thing}/farmland/${i}`;
    const cellAddress = placeKey({ ...parent, thing });
    const rings = surveyParcels({ centreM, sideM: cellM, grade: [grid.gradEast[i]!, grid.gradNorth[i]!], pattern, holdings });
    const fields: FieldBoundary[] = [];
    let index = -1;
    parcels: for (const ring of rings) {
      index++;
      if (index % grid.size === 0) await nextTurn();
      for (const [part, ringM] of clearOfCorridors(ring).entries()) {
        const use = chooseUse();
        if (budget[use] <= 0) break parcels;
        const planAreaM2 = polygonAreaM2(ringM), centreM = polygonCentroid(ringM);
        if (planAreaM2 === 0) continue;
        let wet = false;
        for (const point of [centreM, ...ringM]) {
          const direction = localToSphereDir(centre, ...point, radiusM);
          const water = waterOn(waters, { direction: [...direction], cellM: Math.sqrt(planAreaM2) });
          if (!water.ok) return water;
          if (water.value) { wet = true; break; }
        }
        if (wet) continue;
        const suffix = part ? `${index}/${part}` : String(index);
        fields.push({ address: placeKey({ ...parent, thing: `${thing}/${suffix}` }), settlement: site.address, settlementCentreM: site.centre,
          ringM, centreM, planAreaM2, pattern, use, soilFertility: grid.soilWorth[i]!, grade, distanceToFreshWaterM: grid.distToFreshWaterM[i]! });
        budget[use] -= planAreaM2;
        if (firstOnly) break parcels;
      }
    }
    if (fields.length) {
      cells.push({ address: cellAddress, centreM, fields });
      if (firstOnly) break;
    }
  }
  return succeeded({ address, centre, spanM, cellM, cells });
}
