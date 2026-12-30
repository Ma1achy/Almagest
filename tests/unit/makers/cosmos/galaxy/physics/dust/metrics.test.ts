import { vi } from 'vitest';

vi.mock('../../../../../../../src/makers/cosmos/galaxy/physics/galaxy-model', async original => ({
  ...await original<typeof import('../../../../../../../src/makers/cosmos/galaxy/physics/galaxy-model')>(), USE_D1_DUST: true,
}));

import { expect, it } from 'vitest';
import {
  components,
  distribution,
  edge,
  radialSummary,
  renderMetrics,
} from '../../../../../../../tools/measure/dust/dust-metrics';
import { generateProceduralSplats, PRESETS } from '../../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { kpcPerUnit } from '../../../../../../../src/core/physics/dynamics/units';
import { mapColumn, cloudCount } from '../../../../../../../src/makers/cosmos/galaxy/physics/dust/density';
import { CLOUD_ROWS, GAS_MAP_R, GAS_MAP_PHI } from '../../../../../../../src/makers/cosmos/galaxy/physics/dust/gas/grid/maps';
import { gasMaps } from './gas/grid/maps';
import { cameraScalePx, defaultCamera } from '../../../../../../../src/engine/render/camera/flight/state';

it('keeps scene geometry fixed as the physical disc size varies', () => {
  expect(kpcPerUnit(3.85)).toBeCloseTo(7);
  expect(kpcPerUnit(1.925)).toBeCloseTo(3.5);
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

it('closes the gas map budget independently of the projected grid', () => {
  const scene = generateProceduralSplats({ ...PRESETS.spiral, seed: 628 });
  const ctx = scene.structureCtx, gas = ctx.gas!;
  const maps = gasMaps(gas, ctx, GAS_MAP_R, GAS_MAP_PHI);
  const edgeAt = (i: number) => maps.rMin * Math.exp(maps.lnSpan * i / GAS_MAP_R);
  let columnArea = 0;
  for (let row = 0; row < GAS_MAP_R; row++) {
    const area = Math.PI * (edgeAt(row + 1) ** 2 - edgeAt(row) ** 2) / GAS_MAP_PHI;
    for (let azimuth = 0; azimuth < GAS_MAP_PHI; azimuth++) {
      const at = 4 * (row * GAS_MAP_PHI + azimuth);
      columnArea += area * (maps.map[at]! + maps.map[at + 1]! + maps.map[at + 2]! + maps.map[at + 3]! + maps.aux[at + 3]!);
    }
  }
  for (let i = 0; i < cloudCount(maps); i++) columnArea += maps.clouds[4 * CLOUD_ROWS * i + 3]!;
  expect(scene.dustColumnBudget).toBeGreaterThan(0);
  expect(Math.abs(columnArea / scene.dustColumnBudget - 1)).toBeLessThan(0.01);
  expect(gas.tables.vertical.hStarPc).toBeGreaterThan(0);
  expect(scene.hZDust).toBeGreaterThan(0);

  const side = 32, camera = { ...defaultCamera(side, side), inclDeg: 0, azDeg: 0, paDeg: 0 };
  const scale = cameraScalePx(camera);
  const columns = Float32Array.from({ length: side * side }, (_, index) =>
    mapColumn(maps, (index % side + .5 - side / 2) / scale, (Math.floor(index / side) + .5 - side / 2) / scale));
  const projected = renderMetrics(columns, camera, ctx, scene.hZDust);
  expect('arm' in projected ? projected.arm.pixels : 0).toBeGreaterThan(0);
  expect(() => renderMetrics(new Float32Array(3), camera, ctx, scene.hZDust)).toThrow();
});
