import { expect, it, vi } from 'vitest';
import { waterAt, type WatersWorld } from '../../../../../../src/makers/land/waters/face';
import { tideScheduleAt } from '../../../../../../src/makers/land/waters/sea/tides';
import { valueOf } from '../../../../names/value';

vi.mock('../../../../../../src/makers/land/waters/sea/tides', async original => {
  const actual = await original<typeof import('../../../../../../src/makers/land/waters/sea/tides')>();
  return { ...actual, tideScheduleAt: vi.fn(actual.tideScheduleAt) };
});

const climate = { windEastMS: 0, windNorthMS: 0, rainMYr: 0, currentWarmingK: 0, inlandShare: 1 };
const world = (warmthK: number, pressurePa: number): WatersWorld => ({
  seed: 42, radiusM: 6_371_000, gravityMS2: 9.81, ageGyr: 4.5, dayS: 86_164, tiltRad: 0.4, waterShare: 0.7,
  warmthK, pressurePa, airMolarMassKgMol: 0.029, bedHeightM: () => -1000, climateAt: () => ({ ...climate, warmthK }),
});

// source: the walk of the examples in the twin (2 January 2027), 34 of 40 s of the frame worker went into the next tides of dry places whose tiles never read them
it.each([['a place too hot for any water', 900, 0], ['a sea', 288, 101_325]])('works out the next tides of %s only when they are asked for', (_, warmthK, pressurePa) => {
  vi.mocked(tideScheduleAt).mockClear();
  const reading = valueOf(waterAt(world(warmthK, pressurePa), { dir: [1, 0, 0], footprintM: 10 }, 0n));
  expect(reading.surfacePresent).toBe(pressurePa > 0);
  expect(tideScheduleAt).not.toHaveBeenCalled();
  expect(reading.happening.tideSchedule.currentM).toBeTypeOf('number');
  expect(tideScheduleAt).toHaveBeenCalledOnce();
});
