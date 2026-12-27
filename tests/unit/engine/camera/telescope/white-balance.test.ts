import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import meter from '../../../../../src/engine/camera/meter/auto-exposure-hist.wgsl?raw';
import { LOOKS, LUMA, STARLIGHT, SUNLIGHT, lookMatrix, rebalance, whiteFor, type LookId } from '../../../../../src/engine/camera/graph/looks';
import { installIdeal, installLook } from '../../../../../src/engine/camera/graph/observe';
import { scenarioState } from '../../config/scenario-state';

const part = (s: string, from: string, to: string) => s.slice(s.indexOf(from), s.indexOf(to, s.indexOf(from)));
const run = (code: string, input: number[], n: number) => {
  const out = new Float32Array(n);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [new Float32Array(input), out] });
  return [...out];
};
const IO = '@group(0) @binding(0) var<storage, read> given: array<f32>;\n@group(0) @binding(1) var<storage, read_write> result: array<f32>;\n';
const starlit = (stops: number[], sun: boolean) => run(`${IO}fn wide_meter() -> bool { return ${sun}; }
  ${part(meter, 'fn starlit', '// Stops by which one')}
  @compute @workgroup_size(1) fn main() { for (var i=0u; i<${stops.length}u; i++) { result[i] = starlit(exp2(given[i])); } }`, stops, stops.length);
const apply = (m: readonly (readonly number[])[], c: readonly number[]) => m.map(r => r.reduce((s, v, k) => s + v * c[k]!, 0));
const view = (look?: LookId) => { const { obs } = scenarioState(800, 500); if (look) installLook(obs, look); else installIdeal(obs); return obs; };
const planck = (k: number) => [.62662, .533175, .470887].map(um => 1/(um**3*Math.expm1(14387.769/(um*k))));

describe('white balance', () => {
  it('leaves a frame lit by a sun alone, to the bit', () => {
    expect(starlit([8, 12, 20, 27, 40], true)).toEqual([0, 0, 0, 0, 0]);
  });

  it('goes from starlight to sunlight without a step on the way down to a world', () => {
    const stops = Array.from({ length: 301 }, (_, i) => i*.1), share = starlit(stops, true);
    expect(share[0]).toBe(1); expect(share.at(-1)).toBe(0);
    for (let i = 1; i < share.length; i++) { expect(share[i]!).toBeLessThanOrEqual(share[i-1]!); expect(share[i-1]!-share[i]!).toBeLessThan(.06); }
    // The Milky Way seen from a world's night side is still starlight, and any galaxy without a sun near.
    expect(starlit([1, 3, 4.5], true)).toEqual([1, 1, 1]);
    expect(starlit([3, 12, 20], false)).toEqual([1, 1, 1]);
  });

  it('shows the asked temperature as neutral in every look', () => {
    for (const id of Object.keys(LOOKS) as LookId[]) for (const to of [STARLIGHT, SUNLIGHT, 8000]) {
      const both = rebalance(LOOKS[id].white, to).map(r => lookMatrix(LOOKS[id].white)[0]!.map((_, j) => r.reduce((s, v, k) => s + v*lookMatrix(LOOKS[id].white)[k]![j]!, 0)));
      const direct = lookMatrix(to), of = (m: number[][]) => m.flat().map(v => v/m[1]![1]!);
      of(both).forEach((v, i) => expect(v).toBeCloseTo(of(direct)[i]!, 6));
    }
  });

  it('gives starlight back the colour the accepted pictures had', () => {
    const star = planck(4400), m = whiteFor(view())!.matrix, w = [.828, 1.009, 1.291], c = star.map((v, i) => v*w[i]!);
    const [r, g, b] = apply(m, c) as [number, number, number];
    expect((r/g)/(c[0]!/c[1]!)).toBeCloseTo(.82, 1); expect((b/g)/(c[2]!/c[1]!)).toBeCloseTo(1.26, 1);
    for (const v of [r/g, b/g]) expect(Math.abs(v-1)).toBeLessThan(.015);
    const grey = apply(m, [1, 1, 1]); expect(grey.reduce((s, v, i) => s + v*LUMA[i]!, 0)).toBeCloseTo(1, 5);
  });

  it('belongs to the ideal camera and its looks only', () => {
    expect(whiteFor(view())).toMatchObject({ to: STARLIGHT, auto: true });
    // A look keeps the white it was accepted with, unless another is asked for.
    for (const id of ['gallery', 'signature'] as const) { expect(whiteFor(view(id))).toBeUndefined(); expect(whiteFor({ ...view(id), whiteBalance: 'starlight' })).toMatchObject({ to: STARLIGHT, auto: false }); }
    expect(whiteFor({ ...view('signature'), whiteBalance: 'sunlight' })).toBeUndefined();
    expect(whiteFor({ ...view('gallery'), whiteBalance: 'kelvin', whiteKelvin: 6500 })).toMatchObject({ to: 6500, auto: false });
    expect(whiteFor({ ...view(), filmDevice: 'portra' })).toBeUndefined();
    expect(whiteFor({ ...view(), bandIds: ['jwst.nircam.f444w', 'jwst.nircam.f277w', 'jwst.nircam.f150w'] })).toBeUndefined();
    expect(whiteFor({ ...view(), darkMatter: true })).toBeUndefined();
  });
});
