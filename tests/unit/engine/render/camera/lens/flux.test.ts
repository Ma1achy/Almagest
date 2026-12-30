import { expect, it } from 'vitest';
import { DEFAULT_VISIBLE_BANDS } from '../../../../../../src/engine/render/camera/capture/input';
import { exposureMap } from '../../../../../../src/engine/render/camera/lens/defocus';
import { LENS_PRESCRIPTIONS } from '../../../../../../src/engine/render/camera/lens/tables';
import { builtInInstrumentRecords } from '../../../../../../src/engine/render/camera/capture/presets';
import { runCameraWgslChain, runDefocusNative } from '../wgsl-chain-run';

it('carries the whole colour of a point across depth and scale boundaries', () => {
  const lens = LENS_PRESCRIPTIONS['double-gauss-50']!;
  const width = 161;
  const height = 161;
  const stride = width;
  const focusDistanceM = 1.5;
  const settings = { width, height, stride, focusDistanceM, pixelScaleArcsec: 80, fNumber: 1.8, bands: DEFAULT_VISIBLE_BANDS };
  const input = new Float32Array(width * height * 4);
  const center = (width * height - 1) / 2;
  input.set([1, 2, 4], 4 * center);
  for (const distance of [1.5, 0.75, 1000]) {
    const sources = [{ xPx: 80, yPx: 80, depthM: distance, fluxRgb: [1, 2, 4] as const }];
    const { image: output } = runDefocusNative(input, new Float32Array(input.length).fill(distance), { lens, settings, sources }, 2);
    for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let i = c; i < output.length; i += 4) sum += output[i]!;
      expect(Math.abs(sum / (2 ** c) - 1)).toBeLessThan(0.01);
    }
  }
});

it('keeps the focused coverage on its own ray while glass spreads colour', () => {
  const lens = LENS_PRESCRIPTIONS['double-gauss-50']!;
  const settings = { width: 96, height: 64, stride: 96, focusDistanceM: 1.5, pixelScaleArcsec: 120, fNumber: 1.8, bands: DEFAULT_VISIBLE_BANDS };
  const sources = [{ xPx: 48, yPx: 32, depthM: 100, fluxRgb: [1, 1, 1] as const }];
  const plane = new Float32Array(96 * 64 * 4);
  plane.set([1, 1, 1], (32 * 96 + 48) * 4);
  const depth = new Float32Array(plane.length).fill(100);
  const first = runDefocusNative(plane, depth, { lens, settings, sources }, 2).image;
  depth.fill(1.5);
  const blocked = runDefocusNative(plane, depth, { lens, settings, sources }, 2).image;
  for (const dx of [0, 4, 5]) {
    const k = (32 * 96 + 48 + dx) * 4;
    expect(first[k + 1]).toBeGreaterThan(0);
    expect(first[k + 1]).toBeLessThan(1);
    expect(blocked[k + 1]).toBe(0);
    expect(blocked[k + 3]).toBe(1);
  }
});

it('bounds work by occupied cells even at the last partial tile', () => {
  const lens = LENS_PRESCRIPTIONS['double-gauss-50']!;
  const settings = { width: 13, height: 9, stride: 16, focusDistanceM: 1.5,
    pixelScaleArcsec: 1800, fNumber: 8, bands: DEFAULT_VISIBLE_BANDS };
  const sources = [{ xPx: 12, yPx: 8, depthM: 1.5, fluxRgb: [1, 1, 1] as const }];
  const map = exposureMap({ lens, settings, sources });
  expect(map.ok).toBe(true);
  if (map.ok) {
    const { data, count, peak } = map.value.splats;
    expect(data[0]).toBe(0);
    expect(data[12]).toBeGreaterThan(0);
    expect(peak).toBe(1);
    const start = 4 * (data[12]! + 4);
    expect(data[start + 1]).toBe(1);
    expect(data[start + 3]).toBe(1);
    expect(count).toBeLessThanOrEqual(4);
  }
});

it('spreads a nearby lamp when focused on infinity', () => {
  const camera = builtInInstrumentRecords().camera50!;
  const width = 41;
  const height = 41;
  const image = runCameraWgslChain({
    width, height, radiance: new Float32Array(width * height * 3), pixelScaleArcsec: 300,
    depthM: new Float32Array(width * height).fill(1),
    points: [{ xPx: 20, yPx: 20, fluxByBand: [1, 1, 1], depthM: 1 }],
  }, { ...camera, focus: { focusDistanceM: Infinity, fNumber: 1.8 } }, { lensAndStars: false, medium: false }, 2);
  const green = (x: number) => image.afterSensor[(20 * image.stride + x) * 4 + 1]!;
  expect(green(25)).toBeGreaterThan(0);
  expect(green(20)).toBeGreaterThan(0);
});

it('debits each subpixel lamp once when several sources share their four input pixels', () => {
  const lens = LENS_PRESCRIPTIONS['double-gauss-50']!;
  const settings = { width: 65, height: 65, stride: 68, focusDistanceM: 1.5,
    pixelScaleArcsec: 300, fNumber: 1.8, bands: DEFAULT_VISIBLE_BANDS };
  const plane = new Float32Array(settings.stride * settings.height * 4);
  const sources = [0.5, 2].map(depthM => ({ xPx: 31.5, yPx: 32.5, depthM, fluxRgb: [1, 2, 4] as const }));
  for (const y of [32, 33]) {
    for (const x of [31, 32]) plane.set([0.5, 1, 2], (y * settings.stride + x) * 4);
  }
  const { image, map } = runDefocusNative(plane, new Float32Array(plane.length).fill(2), { lens, settings, sources }, 2);
  expect(map.splats.debits).toHaveLength(4);
  expect(map.splats.peak).toBe(2);
  for (let c = 0; c < 3; c++) {
    let sum = 0;
    for (let i = c; i < image.length; i += 4) sum += image[i]!;
    expect(sum).toBeCloseTo(2 ** (c + 1), 5);
  }
});

it('hits a sloping luminous surface at its own projected pixel', () => {
  const lens = LENS_PRESCRIPTIONS['double-gauss-50']!;
  const width = 64;
  const settings = { width, height: width, stride: width, focusDistanceM: 1.5, nearestDepthM: 0.8,
    pixelScaleArcsec: 120, fNumber: 1.8, bands: DEFAULT_VISIBLE_BANDS };
  const plane = new Float32Array(width * width * 4).fill(1);
  const depth = plane.map((_, i) => 0.8 + 0.00001 * Math.floor(i / 4));
  const { image } = runDefocusNative(plane, depth, { lens, settings, sources: [] }, 2);
  const green = image[4 * (width * 32 + 32) + 1]!;
  expect(green).toBeGreaterThan(0.97);
});
