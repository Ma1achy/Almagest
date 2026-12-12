import { expect, it } from 'vitest';
import {
  catalogueMetrics,
  components,
  distribution,
  edge,
  radialSummary,
  renderMetrics,
} from '../../src/photometric/dust-metrics';
import { generateProceduralSplats, PRESETS } from '../../src/photometric/procedural';
import { kpcPerUnit } from '../../src/photometric/scene/units';
import { defaultCamera } from '../../src/rosse-core/camera';

it('keeps scene geometry fixed as virial radius and spin vary', () => {
  const scale = kpcPerUnit(1.5e12);
  expect(scale).toBeCloseTo(7.2, 1);
  expect(kpcPerUnit(1.5e12 / 8, 0.07)).toBeCloseTo(scale);
});

it('fits a known exponential and excludes the nucleus', () => {
  const profile = Array.from({ length: 16 }, (_, i) => Math.exp(-(i + 0.5) / 5));
  profile[0] = 100;
  expect(radialSummary(profile).scaleOverRd).toBeCloseTo(1.25);
  expect(radialSummary(profile).centralTau).toBe(profile[1]);
  profile[7] = 3;
  expect(radialSummary(profile).monotoneBeyondRd).toBe(false);
});

it('keeps zero columns in the lane but excludes them from the log PDF', () => {
  const d = distribution([0, 0, 1, Math.E ** 2]);
  expect(d.sigmaLn).toBeCloseTo(1);
  expect(d.medianOverMean).toBeCloseTo(2 / (1 + Math.E ** 2));
});

it('connects diagonals without wrapping rows', () => {
  expect(components(Uint8Array.from([1, 0, 0, 0, 1, 0, 0, 0, 0]), 3).connectedShare).toBe(1);
  expect(components(Uint8Array.from([0, 0, 1, 1, 0, 0]), 3).connectedShare).toBe(0);
  expect(components(new Uint8Array(4), 2).connectedShare).toBeNull();
});

it('uses only the high latitude aperture as the covering denominator', () => {
  const t = new Float32Array(40);
  t[0] = 1;
  t[1] = 2;
  t[16] = 3;
  const profile = edge(t, 4, 10, 0.1);
  expect(profile.coverage).toBe(2 / 16);
  expect(profile.highFraction).toBe(0.5);
});

it('closes the packed budget independently of the projected grid', () => {
  const scene = generateProceduralSplats({ ...PRESETS.spiral, seed: 628 });
  const m = catalogueMetrics(scene);
  expect(m.closureError).not.toBeNull();
  expect(m.closureError!).toBeLessThan(0.01);
  expect(m.hs).toBeGreaterThan(0);
  expect(m.hd).toBeGreaterThan(0);
  expect(m.face.arm.pixels).toBeGreaterThan(0);
  expect(() =>
    renderMetrics(new Float32Array(3), defaultCamera(32, 32), scene.structureCtx, m.hd),
  ).toThrow();
});
