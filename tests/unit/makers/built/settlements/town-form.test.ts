import { expect, it } from 'vitest';
import {
  ARCHITECTURE_WAYS, buildRegionGrid, buildTownAt, deriveWorldPeople, evaluateCivilisationAt, momentAtElapsedYears,
  MOVER_SPECS, planRegionSettlements,
} from '../../../../../src/makers/built/settlements';
import { EARTH } from './civilisation-worlds';
import { plainGround } from './settlement-ground';

const record = deriveWorldPeople(EARTH, { peoplesRarity: 1 }, {
  forcePresent: true, originMoment: 0n, development: { choosesToStay: false },
})!;
const at = (years: number) => evaluateCivilisationAt(record, momentAtElapsedYears(0n, years));
const grid = buildRegionGrid(plainGround(), 17, { size: 32 });
const early = at(record.plan.steps.farming.firstReachedYears! + 1);
const village = planRegionSettlements(grid, record, early, 'test/region', 17).sites.find(site => !site.camp)!;

it('uses dated movers and the available building way to size streets and houses', () => {
  const walk = buildTownAt(village, grid, record, early);
  const industrial = at(record.plan.steps.electric.firstReachedYears! + 100);
  const motor = buildTownAt(village, grid, record, industrial);
  expect(walk.streets[0]!.widthM).toBe(MOVER_SPECS.pack.widthM * 2);
  expect(motor.streets[0]!.widthM).toBe(MOVER_SPECS.lorry.widthM * 2);
  expect(walk.plots.every(plot => plot.use !== 'work-smith' && plot.use !== 'work-factory')).toBe(true);
  for (const plan of [walk, motor]) {
    for (const { building } of plan.plots) {
      const way = ARCHITECTURE_WAYS.find(way => way.id === building.architectureWayId)!;
      expect(building.storeys).toBeLessThanOrEqual(way.storeyRange[1]);
      expect(building.heightM).toBeCloseTo(way.storeyHeightM * building.storeys);
    }
  }
});

it('puts a mill at a surveyed stream fall and leaves it out where no stream drives it', () => {
  const [eastM, northM] = village.centre;
  const snapshot = at(2400);
  const worksOn = (dropM: number) => buildTownAt(village, {
    ...grid, streams: [{ id: 'flow', points: [village.centre, [eastM + 10, northM]], widthsM: [2, 2],
      elevationsM: [40, 40 - dropM], drainageKm2: 1, order: 1 }],
  }, record, snapshot).works;
  expect(worksOn(0).some(work => work.kind === 'water-mill')).toBe(false);
  expect(worksOn(1)).toContainEqual(expect.objectContaining({
    kind: 'water-mill', at: village.centre, elevationM: 40, why: expect.stringContaining('flow'),
  }));
});

it('lays powered quarters only after the local power milestone, with room for industrial yards', () => {
  const steam = record.plan.steps.steam.firstReachedYears!;
  const snapshot = at(steam + 150);
  const city = planRegionSettlements(grid, record, snapshot, 'test/region', 17).sites[0]!;
  const town = buildTownAt(city, grid, record, snapshot);
  const streets = town.streets.filter(street => street.id.includes('/street/q'));
  expect(streets.length).toBeGreaterThan(0);
  for (const street of streets) expect(town.foundedYear + street.builtYear).toBeGreaterThanOrEqual(steam);
  // source: cloud/settlements d2f53bc62 towns.ts ERAS, shed and terrace blocks
  const spans = streets.map(({ points: [a, b] }) => Math.round(Math.hypot(b![0] - a![0], b![1] - a![1])));
  expect(spans).toContain(260);
  expect(spans).toContain(130);
});

it('keeps groundwater below ground and follows the measured stream where one flows', () => {
  const dry = { ...grid, streams: [], nearestSurfaceWater: () => undefined,
    wellDepthM: new Float32Array(grid.size * grid.size).fill(7) };
  const wells = buildTownAt(village, dry, record, early);
  expect(wells.works).toContainEqual(expect.objectContaining({ kind: 'well-house', wellDepthM: 7 }));
  expect(wells.waterChannel.points).toHaveLength(0);
  const [eastM, northM] = village.centre;
  const stream = { id: 'flow', points: [[eastM, northM + 32], [eastM + 17, northM + 28]] as const,
    widthsM: [2, 3], elevationsM: [44, 42], drainageKm2: 1, order: 1 as const };
  const bank = buildTownAt(village, { ...grid, streams: [stream] }, record, early);
  expect(bank.waterChannel).toMatchObject({ points: stream.points, elevationsM: stream.elevationsM, widthM: 2 });
});
