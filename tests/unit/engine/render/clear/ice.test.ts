import { expect, it } from 'vitest';
import { ClearScene } from '../../../../../src/engine/render/clear/contract';
import { bakeSdfBrick } from '../../../../../src/engine/render/clear/grid-fields';
import { opticalRecordFromSubstance } from '../../../../../src/engine/render/clear/optics';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { valueOf } from '../../../names/value';
import { nativeAble, probeClearWgsl, runNativeClear } from './native-clear';

function wall(thicknessM: number) {
  const scene = new ClearScene({ width: 1, height: 1, focalPx: 1000 }, visibleBands, valueOf(channelsOf(visibleBands)));
  const ice = valueOf(opticalRecordFromSubstance('clear ice', visibleBands));
  scene.addSdfBrick(bakeSdfBrick([-1, -1, 1], 0.1, [21, 21, 71],
    ([, , z]) => Math.max(2 - z, z - (2 + thicknessM)), {
      primaryAlbedo: ice.albedo, secondaryAlbedo: ice.albedo, accentAlbedo: ice.albedo,
      roughness: ice.roughness, subsurfaceScaleM: 0.5, absorptionPerM: ice.absorptionPerM,
      scatteringPerM: ice.scatteringPerM,
    }));
  scene.viewMode = 'thickness';
  return scene;
}

it.runIf(nativeAble)('measures ice from entry to exit even beyond the former 3.5 metre cap', () => {
  const thin = runNativeClear(wall(0.5));
  const thick = runNativeClear(wall(5));
  expect(thin.depthM[0]).toBeCloseTo(2, 2);
  expect(thick.depthM[0]).toBeCloseTo(2, 2);
  expect(thick.radianceWm2Sr[2]!).toBeGreaterThan(thin.radianceWm2Sr[2]!);
  expect(thick.radianceWm2Sr[0]!).toBeGreaterThan(thick.radianceWm2Sr[2]!);
  for (const thicknessM of [0.5, 5]) {
    const probe = probeClearWgsl(`
      let ray = vec3f(0.0, 0.0, 1.0);
      let hit = clr_hit_sdf_brick(0u, vec3f(0.0), ray, 0.001, 10.0, vec3f(0.0, -1.0, 0.0));
      probe_out[idx] = vec4f(clr_brick_chord(hit, ray, 0.001), 0.0, 0.0, 0.0);
    `, wall(thicknessM), new Float32Array(4), 1, 1);
    expect(probe[0]).toBeCloseTo(thicknessM, 2);
  }
});
