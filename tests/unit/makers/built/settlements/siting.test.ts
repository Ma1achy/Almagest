import { expect, it } from 'vitest';
import { buildRegionGrid, deriveWorldPeople, evaluateCivilisationAt, momentAtElapsedYears, planRegionSettlements } from '../../../../../src/makers/built/settlements';
import { EARTH } from './civilisation-worlds';
import { plainGround } from './settlement-ground';

const people = deriveWorldPeople(EARTH, { peoplesRarity: 1 }, { forcePresent: true, originMoment: 0n })!;
const now = evaluateCivilisationAt(people, momentAtElapsedYears(0n, 1300));
const surface = { ...plainGround(), elevationM: () => 30, waterDepthM: () => 0 };
const plan = (soilFertility: number, freshWater: boolean) => {
  const grid = buildRegionGrid({ ...surface, soilFertility: () => soilFertility, hasFreshWater: () => freshWater }, 17, { size: 32 });
  return planRegionSettlements(grid, people, now, 'test/region', 17);
};

it('settles fertile land with fresh water and leaves barren or waterless land empty', () => {
  const fertile = plan(0.8, true);
  expect(fertile.totalArableHa).toBeGreaterThan(0);
  expect(fertile.sites.some(site => site.ruralPopulationCount > 0)).toBe(true);
  expect(plan(0, true)).toMatchObject({ sites: [], totalPopulationCount: 0, totalArableHa: 0 });
  expect(plan(0.8, false)).toMatchObject({ sites: [], totalPopulationCount: 0, totalArableHa: 0 });
});

it('leaves ruins only where the people had time to found a site', () => {
  const dead = { ...people, fall: { years: 1, cause: 'test collapse' } };
  const grid = buildRegionGrid({ ...surface, soilFertility: () => 0.8, hasFreshWater: () => true }, 17, { size: 32 });
  const read = planRegionSettlements(grid, dead, evaluateCivilisationAt(dead, momentAtElapsedYears(0n, 2000)), 'test/region', 17);
  expect(read.ruins).toHaveLength(1);
  expect(read.ruins[0]).toMatchObject({ foundedYear: 0, abandonedYear: 1 });
});

it('keeps a mining settlement while its people and measured resources still stand', () => {
  const grid = buildRegionGrid({ ...surface, oreDensity: () => 0.9, soilFertility: () => 0.8, hasFreshWater: () => true }, 17, { size: 32 });
  const read = planRegionSettlements(grid, people, now, 'test/region', 17);
  expect(read.sites.filter(site => site.isMining).length).toBeGreaterThan(2);
  expect(read.ruins).toHaveLength(0);
});
