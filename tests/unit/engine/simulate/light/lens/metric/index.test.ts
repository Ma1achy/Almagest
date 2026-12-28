// source: tools/measure/lens/truth/truth_metrics.py reference rays
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { general, HITS, ROW, spaceRays, SPACES, STUDIES, type SpaceView } from '../../../../../../../src/engine/simulate/light/lens/metric';
import type { Vector3 } from '../../../../../../../src/engine/simulate/light/lens/path';

interface Case {
  name: string;
  kind: number;
  p: number[];
  flat: boolean;
  dirs: 'near' | 'wide';
  x: Vector3;
  status: number[];
  dir: number[][];
  g: number[];
  hits: number[][];
  disc: number[][] | null }
const old = JSON.parse(readFileSync(new URL('./index.json', import.meta.url), 'utf8')) as { near: number[][]; wide: number[][]; cases: Case[] };
const viewOf = (c: Case): SpaceView => {
  const n = SPACES.find(s => s.id === c.name), v: SpaceView = { space: n?.space ?? { kind: c.kind, p: c.p, flat: c.flat }, x: c.x, r: 0, above: 0, disc: n?.disc };
  return c.name.startsWith('fall') ? { ...v, stand: 'fall' } : c.name === 'beside, carried' ? { ...v, stand: 'carried' }
    : c.name === 'beside, in orbit' ? { ...v, stand: 'turning', rate: 1 / (5 ** 1.5 + .95) } : c.name === 'growing' ? { ...v, time: 60 } : c.name === 'star' ? { ...v, ball: [4.5, -.1, .025] } : v;
};
describe('space-times', () => {
  it('are the numbers the old program made them of', () => {
    for (const s of SPACES) {
      const c = old.cases.find(q => q.name === s.id)!;
      expect(s.space.kind, s.id).toBe(c.kind);
      expect(s.space.flat, s.id).toBe(c.flat);
      if (s.id !== 'boson') s.space.p.forEach((v, i) => expect(Math.abs(v - c.p[i]!), `${s.id} ${i}`).toBeLessThan(1e-12));
    }
    expect(() => general({ l: 1, acc: .1 })).toThrow();
  });
  for (const c of old.cases) it(c.name, () => {
    const ways = old[c.dirs], got = spaceRays(viewOf(c), ways.flat())!, { rays } = got; let other = 0, way = 0, g = 0, met = 0, off = 0;
    ways.forEach((_, i) => {
      const r = rays.subarray(i * ROW, (i + 1) * ROW); if (r[0] !== c.status[i]) { other++; return; }
      if (r[0] !== 1 && r[0] !== 4) { way = Math.max(way, Math.hypot(...[0, 1, 2].map(k => r[1 + k]! - c.dir[i]![k]!))); g = Math.max(g, Math.abs(r[4]! / c.g[i]! - 1)); }
      const h = c.hits[i]!;
      for (let j = 0; j < HITS; j++) {
        const there = 3 * j < h.length && h[3 * j]! > 0, here = r[5 + 3 * j]! > 0;
        if (there !== here) { off++; continue; }
        if (here) { met++;
        expect(Math.abs(r[5 + 3 * j]! - h[3 * j]!)).toBeLessThan(2e-3 * h[3 * j]!);
        expect(Math.abs(r[7 + 3 * j]! / h[3 * j + 2]! - 1)).toBeLessThan(2e-3); }
      }
    });
    expect(other).toBe(0); expect(off).toBe(0); expect(way).toBeLessThan(2e-4); expect(g).toBeLessThan(2e-4); if (c.disc) expect(met).toBeGreaterThan(5);
    const top = Math.max(...got.disc.filter((_, i) => i % 2));
    c.disc?.forEach(([r, f], k) => {
      const i = [0, 100, 300, 599][k]!;
      expect(got.disc[2 * i]! / r!).toBeCloseTo(1, 4);
      expect(Math.abs(got.disc[2 * i + 1]! - f!)).toBeLessThan((c.name === 'boson' ? 1e-2 : 1e-3) * top);
    });
  });
});
it('opens the studies of several holes, of changing mass and of stars as the old program set them', () => {
  const as = (id: string, name: string, view: Partial<SpaceView>) => {
    const s = STUDIES.find(q => q.id === id)!, c = old.cases.find(q => q.name === name)!;
    expect(s.space.kind).toBe(c.kind);
    s.space.p.forEach((v, i) => expect(v, `${id} ${i}`).toBeCloseTo(c.p[i]!, 12));
    expect(s.view).toEqual(view);
    return { s, c };
  };
  as('masses-rest', 'two at rest', { phi: 1.2 });
  as('masses-charged', 'two charged', { phi: 1.2 });
  as('masses-orbit', 'two in orbit', {});
  as('growing', 'growing', { time: 60 });
  const { s, c } = as('neutron-turning', 'star', { ball: [4.5, -.1, .025] });
  const near = old.near,
    a = spaceRays({ space: s.space, r: s.r, above: s.above, ...s.view }, near.flat())!.rays,
    b = spaceRays(viewOf(c), near.flat())!.rays;
  a.forEach((v, i) => expect(Math.abs(v - b[i]!)).toBeLessThan(1e-5));
  for (const q of STUDIES) {
    const r = spaceRays({ space: q.space, r: q.r, above: q.above, ...q.view }, [[-1, 0, 0], [-1, .08, .05], [-1, -.1, 0], [-1, 0, .28]].map(v => v.map(x => x / Math.hypot(...v))).flat())!.rays,
      ends = [0, 1, 2, 3].map(i => r[i * ROW]!);
    expect(r.every(Number.isFinite), q.id).toBe(true);
    expect(ends[3], q.id).toBe(0);
    expect(ends.includes(3), q.id).toBe(!!q.view.ball);
  }
});

it('rejects a partial direction and still traces the next complete one', () => {
  const view = { space: SPACES[0]!.space, r: 60, above: 75 };
  expect(() => spaceRays(view, [1, 0])).toThrow(/three coordinates/);
  expect(spaceRays(view, [1, 0, 0])?.rays).toHaveLength(ROW);
});
