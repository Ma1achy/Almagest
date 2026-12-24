import { expect, it } from 'vitest';
import { FourArySplatHierarchy } from '../../src/photometric/lod-cache';
import { RADIATIVE_SPLAT_3D_FLOATS as stride, Word } from '../../src/photometric/generated/abi';
import { defaultCamera } from '../../src/rosse-core/camera';

it('returns child light to its parent when the user changes depth', () => {
  const h = new FourArySplatHierarchy({
    maxLevel: 2,
    childPoolCapacity: 64,
    rSplitPx: 2,
    rFadePx: 4,
  });
  const base = new Float32Array(stride);
  base.fill(0.2, Word.scale, Word.scale + 3);
  base[Word.quat + 3] = 1;
  base[Word.log_amp] = 2;
  h.setBaseScene(base, 1, 17);
  const cam = defaultCamera(1024, 1024);
  const weights = new Float32Array(65);
  const luminosity = (x: number) => Math.log1p(Math.exp(x));
  for (const depth of [2, 1, 2]) {
    h.setRuntimeConfig({maxLevel: depth});
    h.update(cam, weights);
    const children = h['cpuChildPool'];
    let flux = weights[0]! * luminosity(2);
    for (let i = 1; i < weights.length; i++) {
      flux += weights[i]! * luminosity(children[(i - 1) * stride + Word.log_amp]!);
    }
    expect(weights.filter((w) => w > 0).length).toBe(4 ** depth);
    expect(flux).toBeCloseTo(luminosity(2), 5);
  }
});

it('invalidates cached weights when a device changes focal length at fixed zoom', () => {
  const h = new FourArySplatHierarchy({maxLevel: 2, childPoolCapacity: 64, rSplitPx: 2, rFadePx: 4});
  const base = new Float32Array(stride);
  base.fill(.2, Word.scale, Word.scale + 3);
  base[Word.quat + 3] = 1;
  base[Word.log_amp] = 2;
  h.setBaseScene(base, 1, 17);
  const camera = {...defaultCamera(512, 512), orbitDistance: 100, sensorShortMm: 10, focalLength_mm: 1};
  const weights = new Float32Array(65);
  h.update(camera, weights);
  expect(h.update(camera, weights).weightsUnchanged).toBe(true);
  const initial = weights.slice();
  camera.focalLength_mm = 500;
  expect(h.update(camera, weights).weightsUnchanged).toBe(false);
  expect(weights).not.toEqual(initial);
  camera.focalLength_mm = 1;
  h.update(camera, weights);
  expect(weights).toEqual(initial);
});

it('keeps the light of packets out of view, so a turn does not dim the smooth starlight', () => {
  const h = new FourArySplatHierarchy({maxLevel: 2, childPoolCapacity: 64, rSplitPx: 2, rFadePx: 4});
  const base = new Float32Array(stride);
  base.fill(.01, Word.scale, Word.scale + 3);
  base[Word.quat + 3] = 1;
  base[Word.log_amp] = 2;
  base[0] = 1e4; // far off the side of the frame
  h.setBaseScene(base, 1, 17);
  const weights = new Float32Array(65);
  h.update(defaultCamera(1024, 1024), weights);
  expect(weights[0]).toBe(1);
  expect(weights.reduce((a, b) => a + b, 0)).toBe(1);
});
