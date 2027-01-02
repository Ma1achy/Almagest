import { expect, it } from 'vitest';
import { WATER_VAPOUR } from '../../../../../src/core/physics/matter/vapour';
import { parcelAt } from '../../../../../src/kinds/land/weather/columns/billows';
import { condensate } from '../../../../../src/kinds/land/weather/columns/condensate';
import type { WeatherSample } from '../../../../../src/makers/land/weather/sky/column';
import type { CloudForm } from '../../../../../src/makers/land/weather/sky/forms';
import { steps } from '../../../../../src/universe/time/clock';

const form: CloudForm = {
  baseM: 100, topM: 1100, widthM: 500, cover: 0.5, extinctionPerKm: 26, radiusUm: 8,
  vigour: 1, cause: 'heaps', fray: 0, rolls: 0, holes: 0, condensate: WATER_VAPOUR,
  driftEastMS: 0, driftNorthMS: 0, flow: { shearEastMS: 0, shearNorthMS: 0, dry: 0, riseMS: 5 },
};
const site = (seed: number, cellM = 8) => ({ seed, cellM, surfaceM: [1e6, 0, 0] as [number, number, number] });

it('rolls up through a fixed base, leans with shear and entrains dry air at the edge', () => {
  const across = (cloud: CloudForm, heightM: number, timeS: number) =>
    Array.from({ length: 128 }, (_, seed) => parcelAt(cloud, site(seed), heightM, steps(timeS)).share);
  const high = across(form, 800, 0);
  expect(across(form, 100, 10)).toEqual(across(form, 100, 0));
  expect(across(form, 800, 10)).not.toEqual(high);
  expect(across({ ...form, flow: { ...form.flow, shearEastMS: -6 } }, 800, 0)).not.toEqual(high);
  expect(across(form, 800, 0)).toEqual(high);
  expect(Math.min(...high)).toBe(0);
  expect(Math.max(...high)).toBeCloseTo(1);
  const mixed = site(3, form.widthM);
  const dry = { ...form, flow: { ...form.flow, dry: 1 } };
  expect(parcelAt(dry, mixed, 600, 0n).wet).toBeLessThan(parcelAt(form, mixed, 600, 0n).wet);
});

it('opens holes, spreads ice downwind and tapers above the rain shaft', () => {
  const sum = (cloud: CloudForm, heightM: number) => Array.from({ length: 128 }, (_, seed) =>
    parcelAt(cloud, site(seed), heightM, 0n).share).reduce((a, b) => a + b);
  const cloud = { ...form, driftEastMS: 5 };
  const total = sum(cloud, 500);
  expect(sum({ ...cloud, holes: 1 }, 500)).toBeLessThan(total);
  expect(sum({ ...cloud, outflowM: 4000 }, 500)).toBeGreaterThan(total);
  expect(sum(cloud, 1099)).toBeLessThan(total);
});

it('retains suspended precipitation even if none reaches the ground', () => {
  const air = { vapour: WATER_VAPOUR, wind: { mixedDepthM: 200 }, sky: {
    heaps: { cover: 0 }, sheets: [], fog: { depthM: 0 }, dust: { opticalDepth: 0 },
    precipitation: { kind: 'none', virga: true, groundRateMmH: 0, cloudBaseRateMmH: 1, cloudBaseM: 500 },
    storm: { intensity: 0, rainRateMmH: 0 },
  } } as unknown as WeatherSample;
  const nearBase = condensate(air, site(1), 400, 500);
  expect(nearBase.rainPerKm).toBeGreaterThan(condensate(air, site(1), 0, 100).rainPerKm);
  expect(condensate(air, site(1), 500, 600).rainPerKm).toBe(0);
});

it('limits downwind ice to what can travel before settling out', () => {
  const total = (outflowM: number) => Array.from({ length: 64 }, (_, seed) =>
    parcelAt({ ...form, iceShare: 1, driftEastMS: 2, outflowM }, site(seed), 600, 0n).share)
    .reduce((a, b) => a + b);
  expect(total(100000)).toBeCloseTo(total(2000), 6);
});

it('admits a band continuously as the cell narrows', () => {
  const limb = (cellM: number) => parcelAt(form, site(1, cellM), 800, 0n).share;
  expect(limb(250)).toBeCloseTo(limb(249.999999), 6);
});

it('lets the boiling heads widen as well as recede around the base footprint', () => {
  const cloud = { ...form, topM: 2500, cover: 0.04 };
  const changes = Array.from({ length: 512 }, (_, seed) => {
    const base = parcelAt(cloud, site(seed, 25), 100, 0n);
    return parcelAt(cloud, site(seed, 25), 800, 0n).share - base.share;
  });
  expect(Math.max(...changes)).toBeGreaterThan(0.8);
  expect(Math.min(...changes)).toBeLessThan(-0.5);
});

it('keeps a dense head above the tail of settling ice', () => {
  const falling = { ...form, iceShare: 1, flow: { ...form.flow, riseMS: 0 } };
  const tail = parcelAt(falling, site(1, 500), 150, 0n);
  const head = parcelAt(falling, site(1, 500), 1050, 0n);
  expect(head.wet).toBeGreaterThan(tail.wet);
  expect(head.share).toBeGreaterThan(tail.share);
});

it('carries longer lived ice farther downwind without moving the source', () => {
  const falling = { ...form, iceShare: 1, driftEastMS: 5, flow: { ...form.flow, riseMS: 0 } };
  const read = (heightM: number, virgaDepthM: number) => Array.from({ length: 64 }, (_, seed) =>
    parcelAt({ ...falling, virgaDepthM }, site(seed), heightM, 0n).share);
  expect(read(1100, 0)).toEqual(read(1100, 500));
  expect(read(600, 0)).not.toEqual(read(600, 500));
});
