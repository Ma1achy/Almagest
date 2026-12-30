import { expect, it } from 'vitest';
import { ClearScene } from '../../../../../src/engine/render/clear/contract';
import { AtmosphericAir, bakePhysicalSkyDome, EARTH_AIR } from '../../../../../src/engine/render/clear/air';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { valueOf } from '../../../names/value';
import { nativeAble, probeClearWgsl } from './native-clear';

function scene() {
  const scene = new ClearScene({ width: 1, height: 1, focalPx: 500 }, visibleBands, valueOf(channelsOf(visibleBands)));
  scene.skyDome = { dome: bakePhysicalSkyDome(new AtmosphericAir(EARTH_AIR, [0, 0, 1]), { width: 12, height: 8 }),
    east: [1, 0, 0], north: [0, 0, 1], up: [0, -1, 0], eyeHeightM: 8000, horizonFloorWm2Sr: [0, 0, 0] };
  const wave = scene.addWave({ harmonics: [], subpixelSlopeVar: 0, microRippleAmp: 0, microRippleScaleM: 1,
    foamThreshold: 0, foamAlbedo: [1, 1, 1], meniscusHeightM: 0, seed: 5 });
  scene.addMedium({ address: 'water', shape: { type: 'half-space', normal: [0, -1, 0], offsetM: 0 },
    refractiveIndex: 1.33, absorptionPerM: [0, 0, 0], scatteringPerM: [0, 0, 0], molecularScatteringPerM: [0, 0, 0],
    asymmetryG: 0, emissionWm3Sr: [0, 0, 0], ambientIrradianceWm2: [0, 0, 0], causticWaveIndex: wave });
  return scene;
}

it.runIf(nativeAble)('keeps flat wave focus at unity, rejects submerged sunlight and uses both endpoints of the air path', () => {
  const result = probeClearWgsl(`
    let up = vec3f(0.0, -1.0, 0.0);
    let below = clr_water_sun_trans(clr_meds_off(), -up, -up, false, false);
    let flat = clr_wave_caustic(0u, vec2f(0.0), 5.0, vec3f(0.0, 0.0, 1.0), 1.33, 0.01);
    probe_out[0] = vec4f(below.x, flat, clr_aerial_veil(up, 8000.0).trans.y, clr_aerial_veil(-up, 8000.0).trans.y);
    probe_out[1] = vec4f(clr_disc_radiance(up) * (CLR_PI * sin(clr_sun().radius) * sin(clr_sun().radius)), clr_disc_radiance(-up).x);
  `, scene(), new Float32Array(4), 1);
  expect(result[0]).toBe(0);
  expect(result[1]).toBe(1);
  expect(result[2]).toBeGreaterThan(result[3]!);
  expect(result[4]).toBeCloseTo(scene().skyDome!.dome.sunIrradianceRgb[0]!, 5);
  expect(result[7]).toBe(0);
});

it.runIf(nativeAble)('converges to a dense disc integral and conserves normal flux across the two hemispheres', () => {
  const count = 8192;
  const out = probeClearWgsl(`
    let n = vec3f(0.0, 0.0, 1.0);
    let mu = 1.0 - (f32(idx) + 0.5) / 8192.0;
    let v = vec3f(sqrt(1.0 - mu * mu), 0.0, mu);
    let r = clr_disc_response(v, n, n, 0.025, 0.00465, 1.0, 1.33, false, 16u);
    let t = clr_disc_response(v, -n, n, 0.025, 0.00465, 1.33, 1.0, true, 16u);
    let peak = vec3f(-v.x, 0.0, mu);
    let a = clr_disc_response(v, peak, n, 0.025, 0.00465, 1.0, 1.33, false, 16u);
    let b = clr_disc_response(v, peak, n, 0.025, 0.00465, 1.0, 1.33, false, 512u);
    probe_out[idx] = vec4f(r * mu, t * mu, a, b);
  `, scene(), new Float32Array(4 * count), count, 1);
  let flux = 0, maxError = 0;
  for (let i = 0; i < count; i++) {
    flux += (out[4 * i]! + out[4 * i + 1]!) * 2 * Math.PI / count;
    if (i < 0.95 * count) maxError = Math.max(maxError, Math.abs(out[4 * i + 2]! / out[4 * i + 3]! - 1));
  }
  expect(flux, JSON.stringify({flux,maxError})).toBeCloseTo(1, 2);
  expect(maxError, String(maxError)).toBeLessThan(0.005);
});

it.runIf(nativeAble)('preserves the measured Petzold forward share and unit integral', () => {
  const count = 512;
  const out = probeClearWgsl(`
    let a = f32(idx) / 512.0;
    let b = (f32(idx) + 1.0) / 512.0;
    let mu = cos(CLR_PI * (a + b) * (a + b) * 0.25);
    let sr = 2.0 * CLR_PI * (cos(CLR_PI * a * a) - cos(CLR_PI * b * b));
    let phase = clr_liquid_phase(mu, vec3f(0.0), vec3f(1.0));
    probe_out[idx] = vec4f(phase * sr, mu);
  `, scene(), new Float32Array(4 * count), count, 1);
  let integral = 0;
  for (let i = 0; i < count; i++) {
    if (i === 12) expect(integral).toBeCloseTo(0.1254, 2);
    integral += out[i * 4]!;
  }
  expect(integral).toBeCloseTo(1, 2);
});
