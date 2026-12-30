import { describe, expect, it } from 'vitest';
import type { Bands } from '../../../../../src/core/physics/light/emission/bands';
import { frameSight } from '../../../../../src/engine/render/picture/projection';
import { scale } from '../../../../../src/core/math/vec';
import { ClearScene } from '../../../../../src/engine/render/clear/contract';
import { packClearScene } from '../../../../../src/engine/render/clear/pack';
import { buildSpectralWaterMedium } from '../../../../../src/engine/render/clear/spectral-water';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { LIQUID_RECORDS } from '../../../../../src/makers/land/waters/liquids';
import { valueOf } from '../../../names/value';
import { nativeAble, probeClearWgsl, runNativeClear } from './native-clear';

const scene = () => new ClearScene({ width: 1, height: 1, focalPx: 1 }, visibleBands, valueOf(channelsOf(visibleBands)));

describe.runIf(nativeAble)('Light reaching suspended particles', () => {
  it('adds all three sources independently of their order', () => {
    const fog = scene();
    fog.light.add({ kind: 'volume', address: 'fog', shape: { type: 'slab', fromM: 1, toM: 2 },
      emissionWm3Sr: [0, 0, 0], extinctionPerM: [0, 0, 0], scatteringWm3Sr: [0, 0, 0], scatteringPerM: [1, 1, 1] });
    for (let i = 0; i < 3; i++) {
      fog.light.addLamp({ address: String(i), direction: [0, 0, 1], irradianceWm2: [Number(i === 0), Number(i === 1), Number(i === 2)] });
    }
    const before = runNativeClear(fog).radianceWm2Sr;
    fog.light.lamps.reverse();
    expect(before).toEqual(runNativeClear(fog).radianceWm2Sr);
    expect(before[0]).toBeGreaterThan(0);
    expect(before[1]).toBe(before[0]);
    expect(before[2]).toBe(before[0]);
  });

  it('matches the three vent lamps at the central rock and cuts off outside their cones', () => {
    // source: dive/scenes.rs vents and planet-ocean dive vents --k 0.6 --probe 0.5,0.5, band 4, range printed to 0.01 m.
    const water = buildSpectralWaterMedium(LIQUID_RECORDS.water, { chlorophyllMgM3: 0.006, cdomPerM: 0, siltGM3: 0.012, chalkPerM: 0 });
    const bandUm = water.bands.wavelengthNm(4) / 1000;
    const bands: Bands = { z: 0, channels: [[[bandUm, 1]], [[bandUm, 1]], [[bandUm, 1]]] };
    const wet = new ClearScene(scene().view, bands, valueOf(channelsOf(bands)));
    const lamps = [
      [-1.6, 1.6, 0, 0.24, -0.16, 60, 0.45, 0.95, 0.95],
      [1.7, 1.3, 0.2, -0.20, -0.13, 42, 0.42, 0.95, 1],
      [3.4, 3.8, 5, -0.35, -0.55, 26, 0.5, 1, 1],
    ] as const;
    for (const [x, y, z, right, up, power, hotRad, edgeRad, warmth] of lamps) {
      wet.addSpotLamp({ address: String(x), positionM: [x, -y, z], direction: [right, -up, 1],
        intensityWPerSr: [power, power, power], hotRad, edgeRad, warmth });
    }
    // source: planet-ocean dive vents --k 0.6 --probe, x = .32 to .68, y = .60 to .96 in steps of .04. Distance in metres and band 4 per lamp.
    const readings = [
      [14.46, 0.051, 0.045, 0.045],
      [7.78, 0.394, 0.247, 0.091],
      [7.72, 0.418, 0.27, 0.108],
      [5.9, 0.769, 0.5, 0.048],
      [5.55, 0.851, 0.605, 0.026],
      [5.61, 0.803, 0.628, 0.039],
      [7.73, 0.39, 0.313, 0.204],
      [8.29, 0.317, 0.262, 0.254],
      [8.32, 0.3, 0.262, 0.274],
      [28.71, 0.006, 0.003, 0.003],
      [8.25, 0.286, 0.185, 0.074],
      [6.3, 0.629, 0.327, 0.046],
      [7.11, 0.494, 0.312, 0.092],
      [5.5, 0.855, 0.512, 0.015],
      [5.39, 0.865, 0.591, 0.012],
      [5.83, 0.72, 0.56, 0.058],
      [6.06, 0.642, 0.538, 0.093],
      [7.08, 0.445, 0.385, 0.173],
      [8.14, 0.312, 0.268, 0.229],
      [8.29, 0.286, 0.233, 0.239],
      [6.01, 0.607, 0.294, 0.019],
      [6.05, 0.635, 0.326, 0.029],
      [6.12, 0.647, 0.365, 0.045],
      [5.31, 0.841, 0.491, 0.005],
      [4.99, 0.889, 0.586, 0.0],
      [5.65, 0.719, 0.555, 0.033],
      [5.46, 0.706, 0.618, 0.02],
      [5.46, 0.646, 0.639, 0.019],
      [5.82, 0.541, 0.568, 0.055],
      [6.27, 0.438, 0.46, 0.112],
      [5.6, 0.658, 0.309, 0.004],
      [5.38, 0.732, 0.364, 0.002],
      [5.51, 0.719, 0.391, 0.008],
      [5.28, 0.771, 0.458, 0.003],
      [5.33, 0.745, 0.5, 0.006],
      [5.1, 0.753, 0.574, 0.0],
      [5.07, 0.71, 0.618, 0.0],
      [5.34, 0.616, 0.598, 0.007],
      [5.59, 0.534, 0.555, 0.022],
      [5.86, 0.457, 0.489, 0.044],
      [5.34, 0.679, 0.308, 0.0],
      [5.24, 0.713, 0.355, 0.0],
      [4.96, 0.785, 0.422, 0.0],
      [4.62, 0.853, 0.504, 0.0],
      [4.73, 0.8, 0.536, 0.0],
      [4.75, 0.76, 0.574, 0.0],
      [4.78, 0.712, 0.606, 0.0],
      [4.73, 0.677, 0.644, 0.0],
      [4.81, 0.617, 0.647, 0.0],
      [5.01, 0.541, 0.609, 0.0],
      [4.97, 0.725, 0.309, 0.0],
      [4.76, 0.786, 0.365, 0.0],
      [4.3, 0.9, 0.443, 0.0],
      [4.5, 0.826, 0.48, 0.0],
      [4.53, 0.791, 0.523, 0.0],
      [4.15, 0.833, 0.616, 0.0],
      [4.56, 0.711, 0.597, 0.0],
      [4.56, 0.665, 0.625, 0.0],
      [4.62, 0.606, 0.634, 0.0],
      [4.8, 0.534, 0.606, 0.0],
      [4.62, 0.758, 0.308, 0.0],
      [4.47, 0.8, 0.356, 0.0],
      [4.29, 0.836, 0.411, 0.0],
      [4.3, 0.812, 0.456, 0.0],
      [4.32, 0.781, 0.502, 0.0],
      [4.07, 0.784, 0.57, 0.0],
      [4.38, 0.691, 0.575, 0.0],
      [4.4, 0.642, 0.602, 0.0],
      [4.5, 0.581, 0.606, 0.0],
      [4.58, 0.522, 0.599, 0.0],
      [4.37, 0.752, 0.305, 0.0],
      [4.1, 0.814, 0.355, 0.0],
      [4.13, 0.799, 0.391, 0.0],
      [4.21, 0.764, 0.425, 0.0],
      [4.15, 0.748, 0.472, 0.0],
      [4.21, 0.702, 0.506, 0.0],
      [4.24, 0.658, 0.539, 0.0],
      [4.23, 0.614, 0.57, 0.0],
      [4.31, 0.559, 0.579, 0.0],
      [4.4, 0.504, 0.574, 0.0],
      [4.2, 0.722, 0.298, 0.0],
      [4.06, 0.751, 0.337, 0.0],
      [4.07, 0.739, 0.368, 0.0],
      [4.03, 0.728, 0.405, 0.0],
      [3.85, 0.727, 0.455, 0.0],
      [4.08, 0.662, 0.472, 0.0],
      [4.09, 0.624, 0.503, 0.0],
      [4.13, 0.579, 0.525, 0.0],
      [4.03, 0.549, 0.558, 0.0],
      [4.26, 0.486, 0.539, 0.0],
      [3.91, 0.723, 0.3, 0.0],
      [3.98, 0.704, 0.323, 0.0],
      [3.93, 0.701, 0.354, 0.0],
      [3.95, 0.68, 0.383, 0.0],
      [3.77, 0.681, 0.428, 0.0],
      [3.96, 0.625, 0.442, 0.0],
      [3.96, 0.593, 0.471, 0.0],
      [3.58, 0.603, 0.538, 0.0],
      [3.97, 0.522, 0.514, 0.0],
      [4.01, 0.483, 0.523, 0.0],
    ] as const;
    const width = 1152, height = 648;
    const eye = frameSight()(0);
    const lens = { width, height, focalPx: width / (2 * Math.tan(34 * Math.PI / 180)) };
    const inputs = Float32Array.from(readings.flatMap(([distanceM], i) => {
      const x = (0.32 + 0.04 * (i % 10)) * width;
      const y = (0.60 + 0.04 * Math.floor(i / 10)) * height;
      return [...scale(eye.ray(lens, x - 0.5, y - 0.5), distanceM), water.wideExtinctionPerM[4]!];
    }));
    const measured = probeClearWgsl(`
      var flux = vec3f(0.0);
      for (var i = 0u; i < 3u; i++) {
        flux[i] = clr_lamp(i, probe_in[idx].xyz, vec3f(probe_in[idx].w)).flux.x;
      }
      probe_out[idx] = vec4f(flux, 0.0);
    `, wet, inputs, readings.length, 1);
    const errors = readings.flatMap(([, ...flux], i) =>
      flux.map((expected, j) => Math.abs(measured[4 * i + j]! - expected)));
    // source: maximum 0.001670 from the above vent probes with distance rounded to centimetres and irradiance to 0.001.
    expect(Math.max(...errors)).toBeLessThan(0.002);
    const output = probeClearWgsl(`
      let sample = clr_lamp(idx % 3u, vec3f(0, 0, probe_in[idx].x), vec3f(probe_in[idx].y));
      probe_out[idx] = vec4f(sample.flux, sample.distanceM);
    `, wet, Float32Array.from([5.53, 5.53, 5.53, -5, -5, -5].flatMap(z =>
      [z, water.wideExtinctionPerM[4]!, 0, 0])), 6, 1);
    for (const [i, expected] of [0.905, 0.670, 0.036, 0, 0, 0].entries()) {
      expect(output[i * 4]).toBeCloseTo(expected, 2);
    }
  });
});

it('reports a missing vent plume instead of interpreting its origin as slab limits', () => {
  const vent = scene();
  vent.addMedium({
    address: 'vent',
    shape: { type: 'plume', originM: [1, 2, 3], driftDir: [1, 0, 0], heightM: 9, baseRadiusM: 0.03,
      spreadPerM: 0.115, timeS: 30, seed: 5 },
    refractiveIndex: 1, absorptionPerM: [1, 1, 1], molecularScatteringPerM: [0, 0, 0],
    scatteringPerM: [0, 0, 0], asymmetryG: 0, emissionWm3Sr: [0, 0, 0], ambientIrradianceWm2: [0, 0, 0],
  });
  const packed = packClearScene(vent, 1 << 20);
  expect(packed.ok ? 'packed' : packed.error.kind).toBe('part-not-in-yet');
});
