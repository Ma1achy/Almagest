import { bellMountain } from './mountain';
import { it, expect } from 'vitest';
import { propagation } from '../../../../../src/makers/land/weather/sky/scorer';
import { terrainWake } from '../../../../../src/makers/land/weather/sky/wake';
import { growCrest } from '../../../../../src/makers/land/weather/sky/crest';
import { waveLayer } from '../../../../../src/makers/land/weather/sky/wave-ice';
import { iceSaturationVapourPressurePa, WATER_VAPOUR } from '../../../../../src/core/physics/matter/vapour';
import { EARTH } from './worlds';

const crest = {
  altitudeM: 20000, wavelengthM: 39000, liftM: 1150, eastMS: 28, northMS: 0, shearMS: 6,
  pressurePa: 5500, temperatureK: 193,
  gas: { densityKgM3: 917, refractiveIndex: 1.31, gasConstantJKgK: 461.5, moleFraction: 5e-6, nucleiPerM3: 5e6 },
};
const field = growCrest(EARTH, crest, cold => iceSaturationVapourPressurePa(WATER_VAPOUR, cold))!;

it('tilts upstream, decays beyond a turning height and stops at a wind reversal', () => {
  const layer = { depthM: 1000, eastMS: 20, northMS: 0, curvatureEastPerMS: 0, curvatureNorthPerMS: 0, stabilityPerS2: 0.0004 };
  const path = [layer, { ...layer, eastMS: 40 }];
  const wave = propagation(path, 0.0008, 0);
  expect(wave.phaseRad).toBeCloseTo(0.6, 8);
  expect(wave.transmission).toBeCloseTo(Math.exp(-Math.sqrt(0.39)), 8);
  expect(propagation(path, -0.0008, 0).phaseRad).toBeCloseTo(-0.6, 8);
  expect(propagation([...path, { ...layer, eastMS: -5 }], 0.0008, 0).transmission).toBe(0);
  expect(propagation([{ ...layer, curvatureEastPerMS: 0.00002 }], 0.0008, 0).phaseRad).toBe(0);
});

it('grows separate histories across a finite mountain and lets ice evaporate past the frost crossing', () => {
  const stepM = crest.wavelengthM / 6;
  expect(terrainWake(field, bellMountain(0), stepM)).toBeUndefined();
  const heights = bellMountain(600);
  expect(terrainWake(field, heights, stepM, new Float64Array(3))).toBeUndefined();
  const grains = terrainWake(field, heights, stepM)!;
  const drier = terrainWake(field, heights, stepM, Float64Array.of(0, 5e-6, 5e-6))!;
  expect(drier.cover).toBeLessThan(grains.cover);
  const { samples, width } = grains;
  const sheet = waveLayer(grains, 'Nacreous', true, 1);
  expect(sheet.radiusUm).toBeGreaterThan(0);
  expect(sheet.cover).toBeGreaterThan(0);
  expect(sheet.cover).toBeLessThan(0.5);
  expect(sheet.baseM).toBeGreaterThan(0);
  const wetRows = new Set<number>();
  for (const [i, sample] of samples.entries()) {
    if (!sample.massKgM3) continue;
    wetRows.add(Math.floor(i / width));
    expect(sample.massKgM3).toBeLessThan(crest.pressurePa * crest.gas.moleFraction / (461.5 * 180));
    expect(sample.topM).toBeGreaterThan(sample.baseM);
  }
  expect(wetRows.size).toBeLessThan(width);
  expect(wetRows.size).toBeGreaterThan(1);
  expect(samples.some(p => p.massKgM3 > 0 && p.baseM < crest.altitudeM + grains.wetM)).toBe(true);
});

it('shares one terrain solve for neighbouring samples and passes a missing water face back to the caller', async () => {
  const { sampledRelief } = await import('../../../../../src/kinds/land/weather/columns/wave-samples');
  const { succeeded, failed } = await import('../../../../../src/core/result');
  const { valueOf } = await import('../../../names/value');
  const { unit } = await import('../../../../../src/core/math/vec');
  const sheet = waveLayer(field, 'Nacreous', true, 1);
  const air = { radiusM: EARTH.radiusM, sky: { fog: {}, sheets: [sheet] } } as unknown as import('../../../../../src/makers/land/weather/sky/column').WeatherSample;
  let calls = 0;
  const weather = { at: () => { calls++; return succeeded(air); } } as unknown as import('../../../../../src/makers/land/weather/gives').Weather;
  const read = sampledRelief(weather);
  const waters: import('../../../../../src/makers/land/waters/gives').Waters = { at: ({ direction }) => succeeded({
    bedHeightM: direction[1] > 0 ? 500 : 0, surfacePresent: false,
  } as import('../../../../../src/makers/land/waters/face').WaterReading) };
  const site = { direction: unit([1, 0.001, 0.001]), cellM: 32 };
  const first = valueOf(read(air, site, waters, 500)).sky.sheets[0]!.grains!;
  const second = valueOf(read(air, { ...site, direction: unit([1, 0.001001, 0.001]) }, waters, 500)).sky.sheets[0]!.grains!;
  expect(first.samples).toBe(second.samples);
  expect(calls).toBe(1);
  const fault = failed({ kind: 'part-not-in-yet' as const, what: 'ridge' });
  expect(sampledRelief(weather)(air, site, { at: () => fault }, 500)).toEqual(fault);
});

it('limits the amplitude of an overturning wave without turning the crest into a flat shelf', () => {
  const stepM = crest.wavelengthM / 8;
  const terrain = Float64Array.from({ length: 1024 }, (_, i) => crest.liftM * Math.cos((i + 0.5) * Math.PI / 4));
  const grains = terrainWake({ ...field, path: [] }, terrain, stepM)!;
  const tops = grains.samples.slice(12, grains.width - 12).map(p => p.topM);
  const peak = tops.indexOf(Math.max(...tops));
  expect(tops[peak]).toBeCloseTo(crest.altitudeM + crest.liftM, 5);
  expect(tops[peak - 1]).toBeLessThan(tops[peak]!);
  expect(tops[peak + 1]).toBeLessThan(tops[peak]!);
});
