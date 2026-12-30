import { expect, it } from 'vitest';
import { ClearScene } from '../../../../../src/engine/render/clear/contract';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { valueOf } from '../../../names/value';
import { nativeAble, probeClearWgsl } from './native-clear';

function film(bands = visibleBands) {
  const scene = new ClearScene({ width: 1, height: 1, focalPx: 1 }, bands, valueOf(channelsOf(bands)));
  const points = new Float32Array(101 * 4);
  for (let i = 0; i < 100; i++) points[4 * i] = (i + 1) / 100;
  points[400] = Math.cos(Math.atan(1.5));
  return probeClearWgsl(`
    let c = probe_in[idx].x;
    let zero = vec3f(0.0);
    let bare = clr_thin_film_r(c, 1.0, 1.5, 1.35, 0.0, 0.0, zero, clr_wls());
    let clear = clr_slab_eval(c, 1.0, 1.5, 0.01, zero, true, 1.35, 0.0, 2.7, zero, clr_wls());
    let dark = clr_slab_eval(c, 1.0, 1.5, 0.01, zero, true, 1.35, 0.1, 0.3, zero, clr_wls());
    probe_out[idx] = vec4f(bare.x - fresnel(c, 1.5), clear.reflectance.x + clear.transmittance.x,
      dark.reflectance.x + dark.transmittance.x, clear.reflectance.x);
  `, scene, points, 101, 1);
}

it.runIf(nativeAble)('recovers the bare interface at zero thickness and accounts for loss across 101 angles', () => {
  const result = film();
  for (let i = 0; i < result.length; i += 4) {
    expect(result[i]).toBeCloseTo(0, 5);
    expect(result[i + 1]).toBeCloseTo(1, 5);
    expect(result[i + 2]!).toBeGreaterThan(0);
    expect(result[i + 2]!).toBeLessThan(1);
  }
});

it.runIf(nativeAble)('averages power over the actual passband of a thick film', () => {
  const band = (samples: [number, number][]) => film({ z: 0, channels: [samples, ...visibleBands.channels.slice(1)] });
  const short = band([[0.55, 1]]), long = band([[0.64, 1]]), both = band([[0.55, 1], [0.64, 3]]);
  for (let i = 3; i < both.length; i += 4) expect(both[i]).toBeCloseTo((short[i]! + 3 * long[i]!) / 4, 5);
});

it.runIf(nativeAble)('allows evanescent fields to lose power in a coating above the critical angle', () => {
  const scene = new ClearScene({ width: 1, height: 1, focalPx: 1 }, visibleBands, valueOf(channelsOf(visibleBands)));
  const points = new Float32Array(400);
  for (let i = 0; i < 100; i++) points[4 * i] = 0.007 * (i + 1);
  const power = probeClearWgsl(`
    let c = probe_in[idx].x;
    let zero = vec3f(0.0);
    let clear = clr_slab_eval(c, 1.5, 1.0, 0.01, zero, true, 1.35, 0.0, 0.3, zero, clr_wls());
    let dark = clr_slab_eval(c, 1.5, 1.0, 0.01, zero, true, 1.35, 0.1, 0.3, zero, clr_wls());
    let air = clr_thin_film_r(c, 1.5, 1.0, 1.35, 0.1, 100.0, zero, clr_wls());
    let glass = clr_thin_film_r(c, 1.5, 1.6, 1.35, 0.1, 100.0, zero, clr_wls());
    probe_out[idx] = vec4f(clear.reflectance.x, dark.reflectance.x, dark.transmittance.x, air.x - glass.x);
  `, scene, points, 100, 1);
  for (let i = 0; i < power.length; i += 4) {
    expect(power[i]).toBeCloseTo(1, 5);
    expect(power[i + 1]!).toBeGreaterThan(0);
    expect(power[i + 1]!).toBeLessThan(1);
    expect(power[i + 2]).toBe(0);
    expect(power[i + 3]).toBeCloseTo(0, 6);
  }
});
