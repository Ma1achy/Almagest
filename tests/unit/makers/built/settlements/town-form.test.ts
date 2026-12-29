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
