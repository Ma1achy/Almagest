import { describe, expect, it } from 'vitest';
import { matterAt } from '../../../../../src/engine/render/matter/compose';
import { FAMILIES } from '../../../../../src/engine/simulate/matter/families/index';
import type { KindOfMatter } from '../../../../../src/engine/simulate/matter/kinds';
import { EYE, means, names, random, row, steep } from '../../../kinds/shared/drawing/pass';
import * as L from '../../../../../src/engine/simulate/matter/laws';
import { matterSkins } from '../../render/matter/skin';
import { NONE, type Cause, type Vector3 } from '../../../../../src/core/physics/matter/types';

describe('the laws', () => {
  it('know their own spread', () => {
    let g = 0;
    const N = 40000, at = (): Vector3 => [200 * random(), 200 * random(), 200 * random()];
    for (let i = 0; i < N; i++) { const w = L.wave3(at(), 5); g += (w[0] ** 2 + w[1] ** 2) / N; }
    expect(Math.abs(g / L.WAVE_SLOPE2 - 1)).toBeLessThan(.04);
    for (const q of [.03, .1, .3, .5, .8, .95]) { let s = 0; for (let i = 0; i < N; i++) s += L.patches(at(), 1, q, .001, 3) / N; expect(Math.abs(s - q), `share ${q}`).toBeLessThan(.03); }
  });
  it('have the slope of the noise right', () => { for (let i = 0; i < 200; i++) { const p: Vector3 = [9 * random(), 9 * random(), 9 * random()], w = L.wave3(p, 2), e = 1e-5; for (let k = 0; k < 3; k++) { const q = [...p] as [number, number, number]; q[k]! += e; expect((L.wave3(q, 2)[3] - w[3]) / e).toBeCloseTo(w[k]!, 2); } } });
  it('give a line its true share of a pixel', () => { for (const [wide, fp] of [[.01, .1], [.1, .01], [.05, .05]] as const) { let s = 0; for (let i = 0; i < 20000; i++) s += L.lineOf(Math.abs((i + .5) / 20000 - .5), wide, fp) / 20000; expect(s).toBeCloseTo(wide, 4); } });
});

describe('years', () => {
  const at = (k: KindOfMatter, c: Partial<Cause>) => means(row(k), steep.has(k), .002, 3, 50, { edge: 0, own: .5, up: 0, age: 0, ...c });
  it('are one cause for colour and roughness: a touched edge is lighter and smoother', () => {
    const stone = row('laid stone'), r = { ...stone, answers: { ...stone.answers, life: 0 } }, of = (edge: number) => {
      const matters = Array.from({ length: 900 }, (_, i) => matterAt(r, [i % 30 * .1, 0, Math.floor(i / 30) * .1], [0, 1, 0], .01, { edge, own: .5, up: 0, age: .8 }));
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
    for (const k of names) { const r = row(k), m = matterAt(r, [1, 2, 3], [0, 0, 1], .01, { edge: 1, own: 1, up: 1, age: 0 }); if (r.film !== NONE) expect(m.filmUm).toBeCloseTo(0, 9); }
  });
  it('grow without a step', () => { for (const k of names) { let was: number[] | undefined; for (let a = 0; a <= 1.0001; a += .1) { const now = means(row(k), steep.has(k), .3, 5, 12, { edge: .2, own: .5, up: .3, age: Math.min(a, 1) }); if (was && a > .15) for (let i = 0; i < 3; i++) expect(Math.abs(now[i]! - was[i]!), `${k} ${a}`).toBeLessThan(.13); was = now; } } });
});

it('no family is without a kind but plain', () => { expect(FAMILIES.map((f, i) => i && !names.some(k => row(k).family === i) ? f.id : '').filter(Boolean)).toEqual([]); });
