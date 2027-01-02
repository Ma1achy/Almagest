import { expect, it } from 'vitest';
import { worldAnnualBudget } from '../../../../../src/makers/land/waters/budget';
import { EARTH_HEAT_WM2, type WatersWorld } from '../../../../../src/makers/land/waters/face';
import { EARTH_M } from '../../../../../src/universe/systems/record';

it('counts a receiving ocean cell once when two mapped rivers join there', () => {
  const world: WatersWorld = {
    seed: 11, radiusM: EARTH_M, gravityMS2: 9.81, ageGyr: 4.5, dayS: 86_400,
    tiltRad: 0, waterShare: 0.7, warmthK: 288, pressurePa: 101_325, airMolarMassKgMol: 0.029,
    bedHeightM: () => 100,
    climateAt: () => ({
      warmthK: 288, rainMYr: 1, windEastMS: 0, windNorthMS: 0, currentWarmingK: 0, inlandShare: 1,
    }),
  };
  const first = [1, 0, 0, 0, 1, 0, 20, 0, 60, 150];
  const second = [0, 0, 1, 0, 1, 0, 25, 0, 90, 150];
  const other = [-1, 0, 0, 0, -1, 0, 20, 0, 80, 80];
  const budget = worldAnnualBudget({ ...world, rivers: Float32Array.from([...first, ...second, ...other]) }, EARTH_HEAT_WM2);
  expect(budget.samples[0]!.riverToSeaFluxM3S).toBeCloseTo(230);
});

it('routes the solver runoff once through all outlets including streams below the drawing threshold', async () => {
  const { globe, routingOf } = await import('../../../../../src/makers/land/planet-sites/living/globe');
  const { WORLDS } = await import('../../../../../src/makers/land/planet-sites/living/record');
  const { YEAR_S } = await import('../../../../../src/universe/time/clock');
  const map = globe(WORLDS.wet, EARTH_M);
  const routing = routingOf(WORLDS.wet, EARTH_M, map)!;
  const sourcesM3Yr = routing.runoffM3S.reduce((a, b) => a + b, 0) * YEAR_S;
  const solverM3Yr = map.seasonal.solution.budget.runoff * 1e12;
  expect(sourcesM3Yr / solverM3Yr).toBeCloseTo(1, 6);
  const { toSeaM3S, inlandM3S, landRainM3S } = routing.annual!;
  expect((toSeaM3S + inlandM3S) * YEAR_S / sourcesM3Yr).toBeCloseTo(1, 10);
  expect(landRainM3S * YEAR_S / (map.seasonal.solution.budget.landRain * 1e12)).toBeCloseTo(1, 6);
  expect(toSeaM3S).toBeGreaterThan(0);
  const { watersWorldOf } = await import('../../../../../src/kinds/land/planet/living/sea/waters-of');
  const world = watersWorldOf({ planet: WORLDS.wet, globe: map, radiusM: EARTH_M });
  const { samples } = worldAnnualBudget(world, EARTH_HEAT_WM2);
  const meanM3S = samples.reduce((sum, sample) => sum + sample.riverToSeaFluxM3S, 0) / samples.length;
  expect(meanM3S / toSeaM3S).toBeCloseTo(1, 10);
  console.log({ solverM3Yr, sourcesM3Yr, toSeaM3Yr: toSeaM3S * YEAR_S, inlandM3Yr: inlandM3S * YEAR_S });
});

it('clears old sea receipts as well as land when a basin reroutes', async () => {
  const { balance } = await import('../../../../../src/makers/land/planet-sites/living/basins');
  const flow = Float64Array.of(7, 7);
  balance({ shut: new Uint8Array(2), at: new Uint16Array(2), drains: new Uint8Array(2), lift: new Float32Array(2), level: [-1, 0],
    salt: [false, false], full: [false, false], low: [] }, { same: Int32Array.of(0, 1), near: () => [] }, {
    flow, to: Int32Array.of(1, -1), runs: Float64Array.of(7, 0), keeps: Float64Array.of(1, 1), order: [0],
    h: Float32Array.of(1, -1), fill: Float32Array.of(1, 0), spill: Float32Array.of(1, 0), ground: () => 1, needs: () => 0,
    sea: i => i === 1, step: () => 1,
  });
  expect(flow).toEqual(Float64Array.of(7, 7));
});
