import { expect, it } from 'vitest';
import { buildRegionGrid, buildTownAt, deriveWorldPeople, evaluateCivilisationAt, momentAtElapsedYears, planRegionSettlements } from '../../../../../src/makers/built/settlements';
import { LAND_USE_CODE } from '../../../../../src/makers/built/settlements/siting/sites';
import { EARTH } from './civilisation-worlds';
import { plainGround } from './settlement-ground';

const ground = { ...plainGround(), elevationM: () => 30, waterDepthM: () => 0, hasFreshWater: () => true,
  soilFertility: () => 0.8, woodDensity: () => 0.7 };
const grid = buildRegionGrid(ground, 17, { size: 32, halfExtentM: 48000 });
const config = { peoplesRarity: 1 };
const options = { forcePresent: true, origin: 'native', originMoment: 0n, development: { choosesToStay: false } } as const;
const record = deriveWorldPeople(EARTH, config, options)!;
const at = (years: number, people = record) => {
  const snapshot = evaluateCivilisationAt(people, momentAtElapsedYears(0n, years));
  const region = planRegionSettlements(grid, people, snapshot, 'test/region', 17);
  return { snapshot, region };
};

it('places food-limited camps before cultivated fields and keeps the first place as cultivation arrives', () => {
  const { snapshot, region } = at(0);
  expect(snapshot.alive).toBe(true);
  expect(snapshot.development.active.has('farming')).toBe(false);
  expect(region.totalUrbanPopulationCount).toBe(0);
  expect(region.landUseByCell.includes(LAND_USE_CODE.arable)).toBe(false);
  const site = region.sites[0]!;
  expect(site).toMatchObject({ tier: 'camp', arableHa: 0, camp: { hearth: site.centre } });
  expect(site.populationCount).toBeLessThanOrEqual(site.foodCapacityHeads);
  expect(buildTownAt(site, grid, record, snapshot)).toMatchObject({ totalResidents: site.populationCount, streets: [], plots: [] });

  const farmingYears = record.plan.steps.farming.firstReachedYears!;
  expect(farmingYears).toBeGreaterThan(0);
  const cultivated = at(farmingYears + 1);
  expect(cultivated.region.landUseByCell.includes(LAND_USE_CODE.arable)).toBe(true);
  expect(cultivated.region.sites.find(later => later.address === site.address)).toMatchObject({ centre: site.centre });
  expect(at(0)).toEqual({ snapshot, region });
});

it('keeps foraging when the world has neither cultivable ground nor a sea', () => {
  const people = deriveWorldPeople({ ...EARTH, arableShare: 0, waterShare: 0 }, config, options)!;
  const { snapshot, region } = at(2000, people);
  expect(snapshot.development.active.has('farming')).toBe(false);
  expect(snapshot.alive).toBe(true);
  expect(region.sites[0]?.tier).toBe('camp');
});

it('keeps a camp and a farm settlement on different ground at the same date', () => {
  const patches = buildRegionGrid({
    ...ground,
    soilFertility: eastM => eastM > 0 ? 0.8 : 0.15,
    woodDensity: () => 0.1,
    hasFreshWater: (eastM, northM) => Math.hypot(Math.abs(eastM) - 26000, northM) < 3500,
  }, 17, { size: 64, halfExtentM: 48000 });
  const snapshot = evaluateCivilisationAt(record, momentAtElapsedYears(0n, 2000));
  const region = planRegionSettlements(patches, record, snapshot, 'test/region', 17, {
    maxSites: 2, targetRegionPopulation: snapshot.populationCount,
  });
  const camp = region.sites.find(site => site.tier === 'camp');
  const fields = region.sites.find(site => site.arableHa > 0);
  expect(camp).toMatchObject({ arableHa: 0, pastureHa: 0 });
  expect(camp!.centre[0]).toBeLessThan(0);
  expect(fields!.centre[0]).toBeGreaterThan(0);
  expect(region.totalPopulationCount).toBeLessThanOrEqual(region.totalFoodCapacityHeads);
  for (const site of region.sites) expect(site.populationCount + site.ruralPopulationCount).toBeLessThanOrEqual(site.foodCapacityHeads);
  expect(region.landUseByCell[camp!.cellIndex]).toBe(LAND_USE_CODE.unsettled);
});
