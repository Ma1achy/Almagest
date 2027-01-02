import { expect, it } from 'vitest';
import { succeeded } from '../../../../../src/core/result';
import { waterAt, type WaterPlaceQuery, type WatersWorld } from '../../../../../src/makers/land/waters/face';

const spot: WaterPlaceQuery = { dir: [1, 0, 0], footprintM: 200_000 };
const climate = { warmthK: 288, windEastMS: 0, windNorthMS: 0, rainMYr: 1, currentWarmingK: 0, inlandShare: 1 };
const world: WatersWorld = {
  seed: 81, radiusM: 6_371_000, gravityMS2: 9.81, ageGyr: 4.5, dayS: 86_164, tiltRad: 0,
  waterShare: 0.71, warmthK: 288, pressurePa: 101325, airMolarMassKgMol: 0.02897, saltGKg: 35,
  bedHeightM: () => 120,
  climateAt: () => climate,
  rivers: Float32Array.of(1, 0, 0, Math.cos(0.01), Math.sin(0.01), 0, 100, 98, 180, 180),
};

it('raises and lowers the surface and flow with seasonal discharge over the same riverbed', () => {
  const read = (riverSwell: number) => waterAt({ ...world, surfaceAt: () => succeeded({ ...climate, riverSwell }) }, spot, 0n);
  const dry = read(0.5), wet = read(2);
  expect(dry.ok && wet.ok).toBe(true);
  if (!dry.ok || !wet.ok) return;
  expect(dry.value.bodyKind).toBe('river');
  expect(wet.value.bodyKind).toBe('river');
  expect(wet.value.bedHeightM).toBe(dry.value.bedHeightM);
  expect(wet.value.stillLevelM).toBeGreaterThan(dry.value.stillLevelM);
  expect(wet.value.flowSpeedMS).toBeGreaterThan(dry.value.flowSpeedMS);
});
