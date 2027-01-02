// source: camera/senses/heat.ts, 10 µm temperature scale
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { compute } from '../../shaders/compute';
import { radiance } from '../../../../../../src/core/physics/light/planck';
import { GIVES, HEAT_FLOATS, HEAT_NONE, HEAT_UM, heatColour, heatObs, heatRow, heatScale } from '../../../../../../src/engine/render/camera/senses/heat';
import { channelBands } from '../../../../../../src/makers/cosmos/galaxy/spectrum/spectra';
import { makeDefaultObs } from '../../../../../../src/engine/render/camera/defaults';
import { senseOf } from '../../../../../../src/ui/drawing/scene-sense';

const text = readFileSync('src/engine/render/volume/light/packed.wgsl', 'utf8') + readFileSync('src/core/math/numbers.wgsl', 'utf8') + readFileSync('src/engine/render/camera/senses/heat.wgsl', 'utf8');
describe('warmth', () => {
  it('is read back from the light of a black body', () => {
    const temperaturesK = [200, 255, 285, 326, 512, 1300];
    const ratios = Float32Array.from(temperaturesK, t => radiance(t, HEAT_UM) / radiance(300, HEAT_UM));
    const source = text.replace('@binding(0) var<uniform> heat', '@binding(2) var<uniform> heat')
      .replace('@binding(1) var light', '@binding(3) var light');
    const run = compute(source, 'result[i] = warmth(given[i]);', 1);
    const celsius = run(ratios, ratios.length, heatRow(1600, 1000, 1200, [-12, 30]));
    temperaturesK.forEach((t, i) => expect(celsius[i]).toBeCloseTo(t - 273.15, 2));
  });
  it(
    'has the old key: near black, violet, orange, pale',
    () => {
      expect(heatColour(0).map(v => Math.round(255 * v))).toEqual([6, 5, 22]);
      expect(heatColour(0.5).map(v => Math.round(255 * v))).toEqual([196, 56, 66]);
      expect(heatColour(2).map(v => Math.round(255 * v))).toEqual([255, 250, 214]);
    }
  );
  it('sees all three channels at 10 um, and leaves every other observation alone', () => {
    const o = makeDefaultObs();
    expect(heatObs(o)).toBe(o);
    expect(channelBands(heatObs({ ...o, sense: 'heat' })).flat()).toEqual([[HEAT_UM, 1], [HEAT_UM, 1], [HEAT_UM, 1]]);
    expect(heatScale({})).toEqual([-12, 30]);
    expect(heatScale({ senseCold: 40, senseWarm: 2 })).toEqual([40, 41]);
  });
  it('comes with its scene and goes with it, but not over a choice of the visitor', () => {
    const o = makeDefaultObs(), sensed = { sense: 'heat', senseCold: 20, senseWarm: 75 } as const, a = senseOf(sensed, o, null);
    expect(a.obs).toMatchObject(sensed);
    const b = senseOf(undefined, a.obs!, a.lent);
    expect([b.obs!.sense, b.obs!.senseCold, b.lent]).toEqual([undefined, undefined, null]);
    expect(senseOf(sensed, { ...o, sense: 'laser' }, null)).toEqual({ obs: null, lent: null });
    expect(senseOf(undefined, { ...a.obs!, sense: 'sound' }, a.lent).obs).toBeNull();
    expect(senseOf(undefined, o, null).obs).toBeNull();
  });
  it('comes out of the shader the same, in the middle and in a corner, and nothing where hardly any light is', () => {
    const w = 1600, h = 1000, f = 1200, row = heatRow(w, h, f, [-12, 30]); expect(row).toHaveLength(HEAT_FLOATS);
    const cases = [[800, 500, 255], [800, 500, 285], [3, 4, 285], [1590, 990, 300], [800, 500, 0]] as const, inp = new Float32Array(cases.flatMap(([x, y, T]) => {
      const len = Math.hypot((x - w / 2) / f, (y - h / 2) / f, 1), L = T ? GIVES * radiance(T, HEAT_UM) / f ** 2 / len ** 3 : 0;
      return [x, y, L, 0]; })), out = new Float32Array(4 * cases.length);
    const code = text.replace(
      '@group(0) @binding(1) var light: texture_2d<u32>;',
      '@group(0) @binding(1) var<storage, read> inp: array<vec4f>;\n@group(0) @binding(2) var<storage, read_write> out: array<vec4f>;'
    ).replace(
      /@vertex[\s\S]*?\n}\n/,
      ''
    ).replace(
      /@fragment[\s\S]*?\n}\n/,
      ''
    )
      + '\n@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) g: vec3<u32>) { let a = inp[g.x]; out[g.x] = vec4f(heat_at(a.xy, pack_light(vec3f(a.z))), 1.0); }';
    new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', [cases.length, 1, 1], { 0: { 0: row, 1: inp, 2: out } });
    cases.forEach(([, , T], i) => {
      const want = T ? heatColour((T - 273.15 + 12) / 42) : HEAT_NONE.map(v => v / 255);
      want.forEach((v, c) => expect(Math.abs(out[4 * i + c]! - v)).toBeLessThan(0.012));
    });
  });
});
