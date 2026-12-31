import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { resolveWgslImports } from '../../../../../src/engine/render/gpu/wgsl-imports.mjs';
import { CONE_XYZ, EYE_BANDS, NATIVE_CURVES } from '../../../../../src/core/physics/light/filters/cones';
import { linearRgb, rgbInBands } from '../../../../../src/core/physics/light/colour/crossing';
import { makeDefaultObs } from '../../../../../src/engine/render/camera/defaults';
import { installLook } from '../../../../../src/engine/render/camera/graph/ideal';
import { observedBands } from '../../../../../src/engine/render/debug-picture/light/bands';
import { LIQUID_RECORDS } from '../../../../../src/makers/land/waters/liquids';
import { bandOpticsPerM, opticsAtDepth } from '../../../../../src/makers/land/waters/light/optics';
import { able, drawNative } from '../../../helpers/native';

const shader = resolveWgslImports('src/engine/render/waters/surface/shade.wgsl', file => readFileSync(file, 'utf8'));
const luminance = (cones: readonly number[]) => CONE_XYZ[1]!.reduce((sum, v, i) => sum + v * cones[i]!, 0);
const matter = { chlorophyllMgM3: 0.1, cdomPerM: 0.005, siltGM3: 0, chalkPerM: 0 };
const optics = (i: number) => bandOpticsPerM(LIQUID_RECORDS.water, matter, i);
const seen = (through: (band: number) => number) => EYE_BANDS.map(id => {
  const { um, t } = NATIVE_CURVES[id]!;
  let light = 0, all = 0;
  for (let i = 0; i < um.length; i++) {
    const at = 100 * (um[i]! - 0.4), band = Math.max(0, Math.min(29, Math.floor(at))), share = at - band, weight = t[i]! / um[i]!;
    if (at < 0 || at > 30) continue;
    light += weight * ((1 - share) * through(band) + share * through(band + 1));
    all += weight;
  }
  return light / all;
});
const xy = (cones: readonly number[]) => {
  const [x, y, z] = CONE_XYZ.map(row => row.reduce((sum, v, i) => sum + v * cones[i]!, 0)) as [number, number, number];
  return [x / (x + y + z), y / (x + y + z)] as const;
};

it.runIf(able)('gives water the colour and the light of the fine spectral sum in the bands of the cones', () => {
  const { extinctionLmsPerM, extinctionSpreadLms: spread, deepReflectanceLms } = opticsAtDepth(LIQUID_RECORDS.water, matter, 0, 5778, 1000, 1, 1, 290);
  const far = (a: readonly [number, number], b: readonly [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const lossPerM = Array.from({ length: 31 }, (_, i) => optics(i).absorptionPerM + optics(i).backscatteringPerM);
  const returned = lossPerM.map((loss, i) => { const r0 = 0.33 * optics(i).backscatteringPerM / loss; return 0.52 * r0 / (1 - 0.48 * r0); });
  const paths = Float32Array.of(0.5, 1, 2, 4, 8, 16, 32);
  const vec = (x: readonly number[]) => `vec3f(${x.join(', ')})`;
  const out = drawNative(shader + `
@group(0) @binding(0) var<storage, read> paths: array<f32>;
@group(0) @binding(1) var<storage, read_write> told: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let loss = WaterLoss(${[spread.leastPerM, extinctionLmsPerM, spread.variancePerM2, spread.returnedPerM, spread.returnedVariancePerM2].map(vec).join(', ')});
  let seen = water_column(loss, ${vec(deepReflectanceLms)}, 0.0, paths[id.x]);
  told[2u * id.x] = vec4f(seen.lets, 0.0);
  told[2u * id.x + 1u] = vec4f(seen.light, 0.0);
}`, [paths, new Float32Array(8 * paths.length)], [paths.length, 1], 1);
  for (const [i, pathM] of paths.entries()) {
    const lets = [...out.slice(8 * i, 8 * i + 3)], light = [...out.slice(8 * i + 4, 8 * i + 7)];
    const through = seen(band => Math.exp(-pathM * lossPerM[band]!)), back = seen(band => returned[band]! * (1 - Math.exp(-pathM * lossPerM[band]!)));
    expect(far(xy(lets), xy(through)), pathM + ' m through').toBeLessThan(pathM > 16 ? 0.035 : 0.02);
    expect(far(xy(light), xy(back)), pathM + ' m back').toBeLessThan(0.01);
    expect(luminance(lets) / luminance(through), pathM + ' m, how much passes').toBeCloseTo(1, 0.8);
    expect(luminance(light) / luminance(back), pathM + ' m, how much returns').toBeCloseTo(1, 1);
  }
  expect(far(xy(deepReflectanceLms), xy(seen(band => returned[band]!)))).toBeLessThan(0.01);
});

it('gives a floe the snow of the old sea in the bands of the cones', () => {
  const said = /fn water_floe[^]*?vec3f\(([^)]+)\)/.exec(shader)![1]!.split(',').map(Number), snow = linearRgb(0.86, 0.87, 0.885);
  const asked = makeDefaultObs();
  installLook(asked, 'eye');
  rgbInBands(observedBands(asked), snow).forEach((share, c) => expect(said[c]!).toBeCloseTo(share, 4));
});
