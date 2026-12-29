import { expect, it } from 'vitest';
import { flowingSky, parcelFlow } from '../../../../../../src/makers/land/weather/sky/flow';

it('keeps both signs of wind shear and the dry air outside a rising parcel', () => {
  const profile = {
    heightsM: Float64Array.of(0, 2000), windEastMS: Float64Array.of(1, 5),
    windNorthMS: Float64Array.of(5, -3), relativeHumidity: Float64Array.of(1, 0.5),
  };
  const flow = parcelFlow(profile, 500, 1500);
  expect(flow).toEqual({ shearEastMS: 2, shearNorthMS: -4, dry: 0.25 });
  expect(parcelFlow({ ...profile, relativeHumidity: Float64Array.of(1, 2) }, 0, 2000).dry).toBe(0);
});

it('doubles the thermal speed for eight times the heat without changing the storm updraught', () => {
  const world = { gravityMS2: 10, molarMassKg: 0.03, heatCapacityJKgK: 1000 };
  const profile = {
    pressurePa: Float64Array.of(100000, 80000), mixedDepthM: 1000, heightsM: Float64Array.of(0, 2000),
    windEastMS: Float64Array.of(0, 2), windNorthMS: Float64Array.of(0, 0), relativeHumidity: Float64Array.of(1, 1),
  };
  const sky = { sheets: [], heaps: { baseM: 10, depthM: 1000 }, storm: { baseM: 10, topM: 2000, updraughtMS: 20 } };
  type Input = Parameters<typeof flowingSky>;
  const heat = (sensibleHeatFluxWM2: number) => flowingSky(world as Input[0], { ...profile, sensibleHeatFluxWM2 } as unknown as Input[1], sky as unknown as Input[2]);
  expect(heat(10).heaps.flow!.riseMS).toBeGreaterThan(0);
  expect(heat(80).heaps.flow!.riseMS).toBeCloseTo(2 * heat(10).heaps.flow!.riseMS);
  expect(heat(80).storm.flow!.riseMS).toBe(20);
  expect(heat(-10).heaps.flow!.riseMS).toBe(0);
});
