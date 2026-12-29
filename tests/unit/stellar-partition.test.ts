import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { PopulationWeights, populationWeights } from '../../src/makers/galaxy/scene/stellar-partition';
import { SOURCE_FLOATS as stride, Word } from '../../src/makers/galaxy/types';
import { makeDefaultObs } from '../../src/session/defaults';
import { compileBandLut } from '../../src/makers/galaxy/spectra';
import { generateGalaxyScene, PRESETS } from '../../src/makers/galaxy/procedural';
import constants from '../../src/generated/shaders/constants.wgsl?raw';
import abi from '../../src/generated/shaders/abi.wgsl?raw';
import types from '../../src/engine/points/shaders/point-types.wgsl?raw';
import sourceBands from '../../src/engine/points/shaders/source-bands.wgsl?raw';
import spectra from '../../src/engine/volume/shaders/stellar-spectra.wgsl?raw';
import cull from '../../src/engine/points/shaders/tile-cull-count.wgsl?raw';

it('conserves the population budget across resolution and binary and cluster fades', () => {
  const code = `
    ${cull.match(/fn partition_flux[\s\S]*?\n}/)![0]}
    @group(0) @binding(0) var<storage, read_write> data: array<vec4f>;
    @compute @workgroup_size(1) fn main(@builtin(global_invocation_id) gid: vec3u) {
      let i = gid.x;
      let parts = partition_flux(vec3f(data[i].x), data[i].y);
      data[i] = vec4f(parts[0].x, parts[1].x, 0., 0.);
    }`;
  const catalogue = (lum: number[]) => {
    const a = new Float32Array(stride * lum.length);
    lum.forEach((l,i) => a[i*stride+Word.log_amp] = Math.log(Math.expm1(l)));
    return a;
  };
  const luminosities = [3, 7, 1, .25, .5];
  const base = catalogue(luminosities.slice(0,2)), cells = catalogue(luminosities.slice(2));
  for (const fade of [0, .25, 1]) {
    const weights = populationWeights(10, base, cells, Float32Array.of(1,1,fade,fade,fade), 0, 5);
    const data = new Float32Array(20);
    luminosities.forEach((l,i) => data.set([l * weights[i]!, i/4], i*4));
    new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 5, {0: [data]});
    let resolved = 0, unresolved = 0;
    luminosities.forEach((l,i) => {
      expect(data[i*4]).toBeCloseTo(l * weights[i]! * i/4, 6);
      resolved += data[i*4]!;
      unresolved += data[i*4+1]!;
    });
    expect(resolved + unresolved).toBeCloseTo(10, 6);
  }
});

it('fades continuously with range and PSF in the pre-tile detector test', () => {
  const code = `
    struct Detector { conversion: vec4f, sampling: vec4f, background: vec4f, opt0: vec4f }
    struct View { reserved0: vec4f, flux_cfg: vec4f }
    var<private> optics: Detector;
    var<private> obs: View;
    ${cull.match(/fn resolved_share[\s\S]*?\n}/)![0]}
    @group(0) @binding(0) var<storage, read_write> data: array<vec2f>;
    @compute @workgroup_size(1) fn main(@builtin(global_invocation_id) gid: vec3u) {
      let i = gid.x;
      obs = View(vec4f(1), vec4f(1));
      optics = Detector(vec4f(1), vec4f(1), vec4f(1), vec4f(2));
      let flux = vec3f(16);
      let d = .5 + f32(i)/256.;
      let range = resolved_share(flux, d*d);
      optics.opt0 = vec4f(2.+f32(i)/16.);
      data[i] = vec2f(range, resolved_share(flux, 1.));
    }`;
  const data = new Float32Array(2*513);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 513, {0:[data]});
  for (const channel of [0,1]) {
    expect(data[channel]).toBeGreaterThan(.7);
    expect(data[1024+channel]).toBe(0);
    for (let i = 2+channel; i < data.length; i+=2) {
      const drop = data[i-2]! - data[i]!;
      expect(drop).toBeGreaterThanOrEqual(0);
      expect(drop).toBeLessThan(.08);
    }
  }
});

it('keeps the nuclear continuum and deposits only the original nebular delta', () => {
  const {sources} = generateGalaxyScene({...PRESETS.spiral, agnStrength: 1, enableStarClusters: true});
  const words = new Uint32Array(sources.buffer, sources.byteOffset, sources.length);
  const i = words.findIndex((v,i) => i%stride === Word.seed_id && v === 99000);
  expect(i).toBeGreaterThanOrEqual(0);
  const o = i - Word.seed_id;
  expect(sources[o + Word.dust_or_neb]).toBe(0);
  const code = `
    ${constants}
    ${abi}
    ${types}
    ${sourceBands}
    @group(0) @binding(0) var<storage, read> band_lut: array<vec4f>;
    @group(0) @binding(1) var<storage, read_write> data: array<vec4f>;
    @compute @workgroup_size(1) fn main() {
      let m = ${words[o+Word.meta]}u;
      let u = vec4f(6.3,.15,0,0);
      if (nuclear_point(m) && !population_member(m)) {
        data[0] = vec4f(eval_band_lut(0u, 0., u, .35, false),0);
        data[1] = vec4f(eval_band_lut(0u, 0., u, 0., false),0);
        data[2] = vec4f(eval_band_lut(0u, 0., u, .35, true),0);
      }
    }`;
  const data = new Float32Array(12);
  const {lut} = compileBandLut(makeDefaultObs());
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, {0:[lut,data]});
  expect(Math.max(...data.slice(8))).toBeGreaterThan(0);
  for (let j=0; j<3; j++) {
    expect((data[4+j]! + data[8+j]!)/data[j]!).toBeCloseTo(1, 6);
  }
});

it('debits measured stars once without rescaling their catalogue flux', () => {
  const base = new Float32Array(2 * stride);
  base[Word.log_amp] = Math.log(Math.expm1(3));
  base[Word.dust_or_neb] = -1;
  base[stride + Word.log_amp] = Math.log(Math.expm1(2));
  const weights = populationWeights(10, base, new Float32Array(), new Float32Array(2), 0, 2);
  expect(weights[0]).toBe(1);
  expect(weights[1]).toBeCloseTo(3.5, 6);
});

it('reuses its buffers and softplus cache with the weights of a fresh call', () => {
  const slots = 40, first = 4;
  const base = new Float32Array(10 * stride), dynamic = new Float32Array(30 * stride);
  const fill = (seed: number) => {
    for (let i = 0; i < 10; i++) { base[i * stride + Word.log_amp] = Math.sin(seed + i) * 25; base[i * stride + Word.dust_or_neb] = i % 4 ? 1 : -1; }
    for (let i = 0; i < 30; i++) dynamic[i * stride + Word.log_amp] = Math.cos(seed * (i + 1)) * 30;
  };
  const fades = Float32Array.from({length: slots + 4}, (_, i) => (i % 5) / 4);
  const reused = new PopulationWeights();
  for (const seed of [1, 1, 2, 2.5]) {
    fill(seed);
    const fresh = populationWeights(7, base, dynamic, fades, first, slots, 3);
    expect(Array.from(reused.compute(7, base, dynamic, fades, first, slots, 3))).toEqual(Array.from(fresh));
  }
});

it('folds the immutable catalogue before the moving stars without changing f32 weights', () => {
  const cached = new PopulationWeights();
  const dynamic = Float32Array.from({ length: 12 * stride }, (_, i) => Math.sin(i) * 25);
  const fades = Float32Array.from({ length: 80 }, (_, i) => i / 80);
  for (const count of [15, 0, 37]) {
    const base = Float32Array.from({ length: count * stride }, (_, i) => Math.cos(i) * 25);
    cached.setResident(base);
    for (const n of [0, 10, 3, 12]) {
      dynamic[Word.log_amp] = n;
      const end = 7 + count + n;
      const reference = populationWeights(200, base, dynamic, fades, 7, end, 2);
      const got = cached.compute(200, base, dynamic, fades, 7, end, 2);
      expect(new Uint32Array(got.buffer, 0, got.length)).toEqual(new Uint32Array(reference.buffer, 0, reference.length));
    }
  }
});

it('keeps the nebular lines when stars take their share of field and cluster continua', () => {
  const code = `
    ${constants}
    ${abi}
    ${types}
    @group(0) @binding(0) var<storage, read> band_lut: array<vec4f>;
    @group(0) @binding(1) var<storage, read_write> result: array<vec4f>;
    var<private> obs: ObsUniform;
    ${sourceBands}
    ${spectra.match(/fn field_light[\s\S]*?\n}/)![0]}
    @compute @workgroup_size(1) fn main() {
      let scores = vec4f(6.5, .125, 0., 0.);
      let full = eval_band_lut(0u, 0., scores, .5, false);
      let lines = eval_band_lut(0u, 0., scores, .5, true);
      var field = FieldSource(0., 0., 0., VOLUME_STELLAR << SHIFT_ARCHETYPE, 0.,
          pack2x16float(scores.xy), 0u, 0u, .5);
      obs.low_right.w = .75;
      result[0] = vec4f(full, 0.);
      result[1] = vec4f(lines, 0.);
      result[2] = vec4f(field_light(field, 1.), 0.);
      field.meta_word = VOLUME_CLUSTER << SHIFT_ARCHETYPE;
      result[3] = vec4f(field_light(field, .25), 0.);
    }`;
  const result = new Float32Array(16);
  const { lut } = compileBandLut(makeDefaultObs());
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [lut, result] });
  expect(Math.max(...result.slice(4, 7))).toBeGreaterThan(0);
  for (let i = 0; i < 3; ++i) {
    const expected = .25 * result[i]! + .75 * result[i + 4]!;
    expect(result[i + 8]! / expected).toBeCloseTo(1, 6);
    expect(result[i + 12]! / expected).toBeCloseTo(1, 6);
  }
});
