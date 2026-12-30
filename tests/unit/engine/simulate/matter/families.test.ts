import { describe, expect, it } from 'vitest';
import { samples } from '../../render/matter/twin';
import { FAMILIES } from '../../../../../src/engine/simulate/matter/families/index';
import type { KindOfMatter } from '../../../../../src/engine/simulate/matter/kinds';
import { EYE, means, names, random, row, steep } from '../../../kinds/shared/drawing/pass';
import { lawsWgsl } from '../../../../../src/engine/simulate/matter/laws';
import { reachableShader } from '../../../../../src/engine/render/matter/surface/reachable';
import lattice from '../../../../../src/core/random/lattice.wgsl?raw';
import { runReference } from '../../../helpers/native';
import { matterSkins } from '../../render/matter/skin';
import { NONE, type Cause } from '../../../../../src/core/physics/matter/types';

function evaluate(body: string, input: Float64Array) {
  const shader = reachableShader(lattice + lawsWgsl, ['wave3', 'patches', 'line_of']) + `
@group(0) @binding(0) var<storage, read> values: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> results: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = values[id.x];
  results[id.x] = ${body};
}`;
  return runReference(shader, [input, new Float64Array(input.length)], input.length / 4);
}

describe('the laws', () => {
  it('know their own spread', () => {
    const count = 40000;
    const points = (share: number) => Float64Array.from({ length: 4 * count }, (_, i) => i % 4 === 3 ? share : 200 * random());
    const waves = evaluate('wave3(p.xyz, 5u)', points(0));
    const variance = waves.reduce((sum, v, i) => sum + (i % 4 < 2 ? v * v : 0), 0) / count;
    // source: the mean square slope per octave used by bumps.
    expect(Math.abs(variance / 1.18 - 1)).toBeLessThan(.04);
    for (const share of [.03, .1, .3, .5, .8, .95]) {
      const values = evaluate('vec4f(patches(p.xyz, 1.0, p.w, 0.001, 3u))', points(share));
      expect(Math.abs(values.reduce((a,b) => a + b) / values.length - share), String(share)).toBeLessThan(.03);
    }
  });
  it('have the slope of the noise right', () => {
    const step = 1e-5;
    const points = new Float64Array(200 * 16);
    for (let i = 0; i < points.length; i += 16) {
      const p = [9 * random(), 9 * random(), 9 * random(), 0];
      points.set(p, i);
      for (let k = 0; k < 3; k++) points.set(p.map((x, j) => j === k ? x + step : x), i + 4 * (k + 1));
    }
    const waves = evaluate('wave3(p.xyz, 2u)', points);
    for (let i = 0; i < waves.length; i += 16) for (let k = 0; k < 3; k++) {
      expect((waves[i + 7 + 4*k]! - waves[i + 3]!) / step).toBeCloseTo(waves[i + k]!, 2);
    }
  });
  it('give a line its true share of a pixel', () => {
    for (const [width, fp] of [[.01, .1], [.1, .01], [.05, .05]] as const) {
      const input = new Float64Array(20000 * 4);
      for (let i = 0; i < 20000; i++) input.set([Math.abs((i + .5) / 20000 - .5), width, fp], i * 4);
      const values = evaluate('vec4f(line_of(p.x, p.y, p.z))', input);
      expect(values.reduce((a,b) => a + b) / values.length).toBeCloseTo(width, 4);
    }
  });
});

describe('years', () => {
  const at = (k: KindOfMatter, c: Partial<Cause>) => means(row(k), steep.has(k), .002, 3, 50, { edge: 0, own: .5, up: 0, age: 0, ...c });
  it('are one cause for colour and roughness: a touched edge is lighter and smoother', () => {
    const stone = row('laid stone'), r = { ...stone, answers: { ...stone.answers, life: 0 } }, of = (edge: number) => {
      const matters = samples(Array.from({ length: 900 }, (_, i) => [r, [i % 30 * .1, 0, Math.floor(i / 30) * .1], [0, 1, 0], .01, { edge, own: .5, up: 0, age: .8 }]));
      const skins = matterSkins(matters, EYE);
      let sent = 0, rough = 0;
      matters.forEach((m, i) => { sent += skins[i]!.sent[1]; rough += m.rough; });
      return [sent, rough] as const;
    };
    expect(of(1)[0]).toBeGreaterThan(1.05 * of(0)[0]); expect(of(1)[1]).toBeLessThan(.95 * of(0)[1]);
  });
  it('rust steel, grey wood, dirty plaster; and leave new things clean', () => {
    const steel = [at('worn steel', {}), at('worn steel', { age: 1 })], wood = [at('planks', {}), at('planks', { age: 1 })], wall = [at('plaster', {}), at('plaster', { age: 1 })];
    expect(steel[1]![1]).toBeLessThan(.8 * steel[0]![1]!); expect(steel[1]![0]! / steel[1]![2]!).toBeGreaterThan(1.15 * steel[0]![0]! / steel[0]![2]!);
    expect(wood[1]![0]! / wood[1]![2]!).toBeLessThan(.8 * wood[0]![0]! / wood[0]![2]!); expect(wall[1]![1]).toBeLessThan(.95 * wall[0]![1]!);
    for (const m of samples(names.map(k => [row(k), [1, 2, 3], [0, 0, 1], .01, { edge: 1, own: 1, up: 1, age: 0 }]))) { if (m.film !== NONE) expect(m.filmUm).toBeCloseTo(0, 9); }
  });
  it('grow without a step', () => { for (const k of names) { let was: number[] | undefined; for (let a = 0; a <= 1.0001; a += .1) { const now = means(row(k), steep.has(k), .3, 5, 12, { edge: .2, own: .5, up: .3, age: Math.min(a, 1) }); if (was && a > .15) for (let i = 0; i < 3; i++) expect(Math.abs(now[i]! - was[i]!), `${k} ${a}`).toBeLessThan(.13); was = now; } } });
});

it('no family is without a kind but plain', () => { expect(FAMILIES.map((f, i) => i && !names.some(k => row(k).family === i) ? f.id : '').filter(Boolean)).toEqual([]); });
