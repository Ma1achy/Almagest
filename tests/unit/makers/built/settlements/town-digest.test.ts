import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { buildRegionGrid, buildTownAt, deriveWorldPeople, evaluateCivilisationAt, momentAtElapsedYears, planRegionSettlements } from '../../../../../src/makers/built/settlements';
import { EARTH, EARTH_GIVES } from './civilisation-worlds';
import { plainGround } from './settlement-ground';

it('opens individual town blocks in any order and preserves the 331-building plan', () => {
  const record = deriveWorldPeople({ ...EARTH, gives: EARTH_GIVES }, { peoplesRarity: 1 },
    { forcePresent: true, originMoment: 0n, development: { choosesToStay: false } })!;
  const grid = buildRegionGrid(plainGround(), 42, { size: 48, halfExtentM: 9600 });
  const year = record.plan.steps.steam.firstReachedYears! + 150;
  const snapshot = evaluateCivilisationAt(record, momentAtElapsedYears(0n, year));
  const region = planRegionSettlements(grid, record, snapshot, 'test/region/0', 42, { maxSites: 8 });
  const town = buildTownAt(region.sites[0]!, grid, record, snapshot);
  const blocks = [...town.blocks].reverse().map(block => [block, town.plotsInBlock(block.id)] as const);
  expect(town.plots).toHaveLength(331);
  expect(createHash('sha256').update(JSON.stringify(town.plots)).digest('hex'))
    .toBe('375849dbc9b85e4ebc128dea4e14952ddf2c504aaa46762eb3f9d7f6c172f50d');
  for (const [block, plots] of blocks) {
    expect(town.plotsInBlock(block.id)).toBe(plots);
    expect(plots).toEqual(town.plots.filter(plot => plot.blockId === block.id));
  }
});
