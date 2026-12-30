import { fresnel } from '../../../../../src/core/physics/light/fresnel.twin';
import { expect, it } from 'vitest';
import { ClearScene } from '../../../../../src/engine/render/clear/contract';
import { buildSpectralWaterMedium, spectralWaterTurnPerMSr } from '../../../../../src/engine/render/clear/spectral-water';
import { solveUnderwaterLightField } from '../../../../../src/engine/render/clear/water-field';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { LIQUID_RECORDS } from '../../../../../src/makers/land/waters/liquids';
import { valueOf } from '../../../names/value';
import { nativeAble, probeClearWgsl, runNativeClear } from './native-clear';

function column(iceCovered = false) {
  const water = buildSpectralWaterMedium(LIQUID_RECORDS.water,
    { chlorophyllMgM3: 0.006, cdomPerM: 0, siltGM3: 0.012, chalkPerM: 0 });
  const black = new Float32Array(water.wideExtinctionPerM.length);
  const field = solveUnderwaterLightField(water, { sunInWater: [0, 0, 1], sunIrradiance8: black, skyRadiance8: () => black,
    ...(iceCovered && { iceLidRadiance8: black }) },
    200, black, { polarBins: 4, azimuthBins: 4 });
  const scene = new ClearScene({ width: 1, height: 1, focalPx: 1 }, visibleBands, valueOf(channelsOf(visibleBands)));
  const mediumIndex = scene.addMedium({ address: 'column', shape: { type: 'half-space', normal: [0, 0, -1], offsetM: 0 },
    refractiveIndex: 1.34, absorptionPerM: [0, 0, 0], molecularScatteringPerM: [0, 0, 0], scatteringPerM: [0, 0, 0],
    ambientIrradianceWm2: [0, 0, 0], emissionWm3Sr: [0, 0, 0], asymmetryG: 0 });
  scene.lightField = { mediumIndex, field, east: [1, 0, 0], north: [0, 1, 0], up: [0, 0, -1], radianceScale: 1, surfaceOffsetM: 0 };
  return { scene, field, water };
}

it.runIf(nativeAble)('looks up distant radiance at the same depth where the water march ends', () => {
  const { scene, field, water } = column();
  // source: dive/trace.rs water_ray, 60 m limit without nets or lamps, 140 m far limit in clear water.
  for (let i = 0; i < field.alongRgb.length; i++) {
    field.alongRgb[i] = field.depthLayersM[Math.floor(i / (3 * field.polarBins * field.azimuthBins))]!;
  }
  const extinction = water.bands.toLinearRgb(water.wideExtinctionPerM);
  for (const reachM of [60, 140]) {
    if (reachM === 140) scene.light.addLamp({ address: 'source', positionM: [2, 0, 0], powerW: [0, 0, 0] });
    const out = runNativeClear(scene);
    const transmission = out.transmission[2]!;
    expect(out.radianceWm2Sr[2]! / transmission).toBeCloseTo(reachM, 3);
    expect(transmission).toBeCloseTo(Math.exp(-extinction[2] * reachM), 5);
  }
});

it.runIf(nativeAble)('uses the solved water scattering table at forward, side and reverse angles', () => {
  const { scene, water } = column();
  const cosines = [1, 0.5, 0, -0.5, -1];
  const readings = probeClearWgsl(`
    probe_out[idx] = vec4f(clr_field_turn(clr_light_field_off(), probe_in[idx].x), 0.0);
  `, scene, new Float32Array(cosines.flatMap(cos => [cos, 0, 0, 0])), cosines.length, 1);
  cosines.forEach((cos, i) => {
    const measured = water.bands.toLinearRgb(spectralWaterTurnPerMSr(water, cos));
    for (let c = 0; c < 3; c++) expect(readings[4 * i + c]).toBeCloseTo(measured[c]!, 6);
  });
});

it.runIf(nativeAble)('keeps light from a water field out of other media', () => {
  const { scene, field } = column();
  field.cubeRgb.fill(1);
  scene.addMedium({ ...scene.clearMedia[0]!, address: 'unlit' });
  const readings = probeClearWgsl(`
    let up = vec3f(0.0, 0.0, -1.0);
    let lit = clr_ambient(vec3f(0.0), up, up, i32(idx), 1.0);
    probe_out[idx] = vec4f(lit.front, lit.back.y);
  `, scene, new Float32Array(8), 2, 1);
  expect([...readings]).toEqual([1, 1, 1, 1, 0, 0, 0, 0]);
});

it.runIf(nativeAble)('bends directional light into water and preserves the projected beam energy across the interface', () => {
  const { scene, water } = column();
  scene.light.addLamp({ address: 'sky', direction: [Math.sqrt(0.75), 0, -0.5], irradianceWm2: [1, 1, 1] });
  const readings = probeClearWgsl(`
    let lamp = clr_medium_lamp(0u, vec3f(0.0), i32(idx) - 1, 1.0);
    probe_out[idx] = vec4f(lamp.direction, lamp.flux.x);
  `, scene, new Float32Array(8), 2, 1);
  expect(readings[2]).toBeCloseTo(-0.5, 6);
  expect(readings[3]).toBe(1);
  expect(readings[4]! * water.refractiveIndex).toBeCloseTo(readings[0]!, 6);
  expect(-readings[6]! * readings[7]!).toBeCloseTo(0.5 * (1 - fresnel(0.5, water.refractiveIndex)), 6);
});

it.runIf(nativeAble)('does not add direct sunlight beneath a closed ice lid', () => {
  const { scene } = column(true);
  scene.light.addLamp({ address: 'sky', direction: [0, 0, -1], irradianceWm2: [1, 1, 1] });
  const readings = probeClearWgsl(`
    let lamp = clr_medium_lamp(0u, vec3f(0.0), i32(idx) - 1, 1.0);
    probe_out[idx] = vec4f(lamp.flux, 0.0);
  `, scene, new Float32Array(8), 2, 1);
  expect([...readings]).toEqual([1, 1, 1, 0, 0, 0, 0, 0]);
});
