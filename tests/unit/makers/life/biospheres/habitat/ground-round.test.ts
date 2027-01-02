import { expect, it } from 'vitest';
import { succeeded } from '../../../../../../src/core/result';
import { conditionsDoor, type Dir3 } from '../../../../../../src/makers/life/biospheres';
import type { ClimateSample } from '../../../../../../src/makers/land/climate/sample';
import { EARTH, value } from '../kit';

const year = Array.from({ length: 12 }, () => ({ monthKelvin: 290, annualRainMYr: 1, rainMmDay: 3, annualRunoffMYr: 0.3, soilWetness: 0.5, sunlightWm2: 300, windSpeedMS: 4 } as ClimateSample));
const sea = { salty: true, depthM: 100, warmthC: 15, freezesC: -2, saltPpt: 35, dimsPerM: [0.2, 0.07] as const };
const heightM = ([x, y, z]: Dir3) => 900 * Math.sin(9 * x + 2 * y) * Math.cos(7 * z);

it('reads the finest ground at a place once, and the slope and the sea round it in wide cells', () => {
  const cells = new Map<number, number>();
  const door = conditionsDoor({ world: { ...EARTH, ageGyr: 4.5 }, yearAt: () => succeeded(year), waterAt: dir => succeeded(heightM(dir) < 0 ? sea : undefined),
    heightAt: (dir, cellM) => { cells.set(cellM, (cells.get(cellM) ?? 0) + 1); return succeeded(heightM(dir)); } });
  const seen = new Set<number>();
  for (let k = 0; k < 60; k++) {
    const z = 1 - 2 * (k + 0.5) / 60, r = Math.sqrt(1 - z * z), a = 2.399963 * k;
    seen.add(value(door.at([r * Math.cos(a), r * Math.sin(a), z], 0n, 20)).waterWithinM);
  }
  expect(cells.get(20)).toBe(60);
  expect([...cells.keys()].sort((a, b) => a - b)).toEqual([20, 300]);
  expect(cells.get(300)).toBeGreaterThan(16 * 60 - 1);
  expect(seen.size).toBeGreaterThan(1);
});
