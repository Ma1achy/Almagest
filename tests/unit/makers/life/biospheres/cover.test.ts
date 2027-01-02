import { expect, it } from 'vitest';
import { succeeded } from '../../../../../src/core/result';
import { conditionsDoor, measuredWorldLife, type Dir3 } from '../../../../../src/makers/life/biospheres';
import type { ClimateSample } from '../../../../../src/makers/land/climate/sample';
import { EARTH, value } from './kit';

function sampleYear(warmthK: number, rainMYr: number): readonly ClimateSample[] {
  return Array.from({ length: 12 }, () => ({
    monthKelvin: warmthK, annualRainMYr: rainMYr, rainMmDay: rainMYr * 1000 / 365,
    annualRunoffMYr: rainMYr * 0.4, soilWetness: 0.6, sunlightWm2: 340, windSpeedMS: 4,
  } as ClimateSample));
}

it('matches webAt cover on inland, coastal, sea and cleared land while skipping distant probes inland', () => {
  const world = { ...EARTH, ageGyr: 4.5 };
  let heightCalls = 0;
  let waterCalls = 0;
  const height = (dir: Dir3) => dir[0] > 0.5 ? 250 : dir[0] > 0 ? 4 : -100;
  const door = conditionsDoor({
    world,
    heightAt: dir => { heightCalls++; return succeeded(height(dir)); },
    yearAt: () => succeeded(sampleYear(295, 1.4)),
    waterAt: dir => {
      waterCalls++;
      return succeeded(height(dir) < 0 ? { salty: true, depthM: 100, warmthC: 20, freezesC: -2, saltPpt: 35, dimsPerM: [0.2, 0.07] } : undefined);
    },
  });
  const life = value(measuredWorldLife(world, door, 8));
  const rebuilt = value(measuredWorldLife(world, door, 8, life.barriers));
  expect(rebuilt.barriers).toBe(life.barriers);

  const inland: Dir3 = [1, 0, 0];
  waterCalls = 0;
  const fastInland = value(life.coverAt(inland, 0n));
  expect(waterCalls).toBe(0);
  expect(fastInland).toEqual(value(life.webAt(inland, 0n)).cover);
  expect(fastInland.share).toBeGreaterThan(0);

  const secondInland: Dir3 = [0.98, Math.sqrt(1 - 0.98 * 0.98), 0];
  heightCalls = 0;
  waterCalls = 0;
  const fastSecond = value(life.coverAt(secondInland, 0n));
  expect(heightCalls).toBe(5);
  expect(waterCalls).toBe(0);
  expect(fastSecond).toEqual(value(life.webAt(secondInland, 0n)).cover);

  for (const spot of [[0.2, Math.sqrt(1 - 0.04), 0], [-1, 0, 0]] as const) {
    expect(value(life.coverAt(spot, 0n))).toEqual(value(life.webAt(spot, 0n)).cover);
  }

  const clearedWorld = { ...world, changes: [{ kind: 'clear' as const, sinceMoment: 0n }] };
  const cleared = value(measuredWorldLife(clearedWorld, door, 8, life.barriers));
  expect(value(cleared.coverAt(inland, 0n))).toEqual(value(cleared.webAt(inland, 0n)).cover);
  expect(value(cleared.coverAt(inland, 0n)).share).toBe(0);
});
