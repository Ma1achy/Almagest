import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import shader from '../../../../../../src/engine/render/camera/meter/auto-exposure-hist.wgsl?raw';
import bins from '../../../../../../src/engine/render/camera/meter/bins.wgsl?raw';
import { AUTO_EXPOSURE_MIN_LOG2 } from '../../../../../../src/engine/render/camera/optics';
import { scenarioState } from '../../../run/config/scenario-state';
import { installIdeal, installLook } from '../../../../../../src/engine/render/camera/graph/ideal';
import { countLevel, spread } from './counted';
import { meterWeights } from '../../../../../../src/engine/render/camera/observe/tone';
import { EYE_BANDS, eyeBands } from '../../../../../../src/core/physics/light/filters/cones';
import { bandMean, lineFilterWeight } from '../../../../../../src/core/physics/light/gas/recombination';

function patchExcess(stops: number[]) {
  const part = (from: string, to: string) => shader.slice(shader.indexOf(from), shader.indexOf(to));
  const code = `
    const AUTO_EXPOSURE_MIN_LOG2 = ${AUTO_EXPOSURE_MIN_LOG2}.0;
    struct Tone { tone: vec4f, cfg3: vec4f }
    ${spread}
    ${countLevel}
    @group(0) @binding(0) var<storage, read> samples: array<f32>;
    @group(0) @binding(1) var<storage, read_write> result: array<f32>;
    @group(0) @binding(2) var<storage, read> u_ae: Tone;
    var<private> sh_counts: array<u32, 640>;
    fn wide_meter() -> bool { return false; }
    ${bins.slice(bins.indexOf('fn level_width'))}
    ${part('fn place_in', '// Meter each optical image')}
    ${part('fn patch_excess', '// Log mean between the 2 % and 98 % levels, relative')}
    @compute @workgroup_size(1)
    fn main() {
      for (var k=0u; k<${stops.length}u; k++) { count_level(samples[k],1u); }
      result[0] = patch_excess(${stops.length}.);
    }`;
  const result = new Float32Array(1);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, {
    0: [new Float32Array(stops.map(s => 2**s)), result, new Float32Array([.02, .995, 2, 0, 0, 0, 0, 1])],
  });
  return result[0]!;
}

describe('meter of a developed look', () => {
  it('stops a bright patch from holding white, and leaves a galaxy on dark sky alone', () => {
    const even = Array.from({ length: 1000 }, (_, i) => 4*i/1000);
    const cloud = even.map((s, i) => i % 67 === 0 ? 7 : s), galaxy = even.map(s => s > 3.6 ? 20*(s-3.6) : -8), near = even.map(s => 2.5*(s-2));
    expect(patchExcess(even)).toBe(0);
    expect(patchExcess(cloud)).toBeGreaterThan(1.5);
    for (const f of [galaxy, near]) expect(patchExcess(f)).toBe(0);
  });

  it('meters boosted hydrogen as if it were not boosted', () => {
    const { obs } = scenarioState(800, 500), dot = (a: readonly number[], b: readonly number[]) => a.reduce((s, x, i) => s + x*b[i]!, 0);
    installIdeal(obs);
    const plain = meterWeights(obs);
    installLook(obs, 'eye'); expect(meterWeights(obs)).toEqual(plain);
    installLook(obs, 'signature');
    const w = meterWeights(obs), line = (ids: readonly string[], um: number) => ids.map(id => lineFilterWeight(id, um));
    expect(dot(w, line(eyeBands(5), .6563))).toBeCloseTo(dot(plain, line(EYE_BANDS, .6563)), 6);
    for (const k of [3500, 5000, 10000, 30000]) {
      const star = EYE_BANDS.map(id => bandMean(id, um => 1/(um**3*Math.expm1(14387.769/(um*k)))));
      expect(Math.abs(dot(w, star)/dot(plain, star)-1)).toBeLessThan(.03);
    }
    for (const um of [.4861, .5007]) expect(Math.abs(dot(w, line(eyeBands(5), um))/dot(plain, line(EYE_BANDS, um))-1)).toBeLessThan(.45);
  });
});
