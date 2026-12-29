/** Every space-time of the metrics study against that study's own tracer (tools/lens/truth_metrics.py): the same ends, ways, frequency ratios and meetings with the disc. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { general, HITS, ROW, spaceRays, SPACES, type SpaceView } from '../../../src/photometric/lens/metric';
import type { V3 } from '../../../src/photometric/lens/path';

interface Case { name: string; kind: number; p: number[]; flat: boolean; dirs: 'near' | 'wide'; x: V3; status: number[]; dir: number[][]; g: number[]; hits: number[][]; disc: number[][] | null }
const old = JSON.parse(readFileSync(new URL('./metric.json', import.meta.url), 'utf8')) as { near: number[][]; wide: number[][]; cases: Case[] };
const viewOf = (c: Case): SpaceView => {
  const n = SPACES.find(s => s.id === c.name), v: SpaceView = { space: n?.space ?? { kind: c.kind, p: c.p, flat: c.flat }, x: c.x, r: 0, above: 0, disc: n?.disc };
  return c.name.startsWith('fall') ? { ...v, stand: 'fall' } : c.name === 'beside, carried' ? { ...v, stand: 'carried' } : c.name === 'beside, in orbit' ? { ...v, stand: 'turning', rate: 1 / (5 ** 1.5 + .95) } : c.name === 'growing' ? { ...v, time: 60 } : c.name === 'star' ? { ...v, ball: [4.5, -.1, .025] } : v;
};
// The boson star is solved by shooting to the last bit, where the two programs part: its disc is held to a hundredth.
describe('space-times', () => {
  it('are the numbers the old program made them of', () => {
    for (const s of SPACES) { const c = old.cases.find(q => q.name === s.id)!; expect(s.space.kind, s.id).toBe(c.kind); expect(s.space.flat, s.id).toBe(c.flat); if (s.id !== 'boson') s.space.p.forEach((v, i) => expect(Math.abs(v - c.p[i]!), `${s.id} ${i}`).toBeLessThan(1e-12)); }
    expect(() => general({ l: 1, acc: .1 })).toThrow();
  });
  for (const c of old.cases) it(c.name, () => {
    const ways = old[c.dirs], got = spaceRays(viewOf(c), ways.flat())!, { rays } = got; let other = 0, way = 0, g = 0, met = 0, off = 0;
    ways.forEach((_, i) => {
      const r = rays.subarray(i * ROW, (i + 1) * ROW); if (r[0] !== c.status[i]) { other++; return; }
      if (r[0] !== 1 && r[0] !== 4) { way = Math.max(way, Math.hypot(...[0, 1, 2].map(k => r[1 + k]! - c.dir[i]![k]!))); g = Math.max(g, Math.abs(r[4]! / c.g[i]! - 1)); }
      const h = c.hits[i]!; for (let j = 0; j < HITS; j++) { const there = 3 * j < h.length && h[3 * j]! > 0, here = r[5 + 3 * j]! > 0; if (there !== here) { off++; continue; } if (here) { met++; expect(Math.abs(r[5 + 3 * j]! - h[3 * j]!)).toBeLessThan(2e-3 * h[3 * j]!); expect(Math.abs(r[7 + 3 * j]! / h[3 * j + 2]! - 1)).toBeLessThan(2e-3); } }
    });
    expect(other).toBe(0); expect(off).toBe(0); expect(way).toBeLessThan(2e-4); expect(g).toBeLessThan(2e-4); if (c.disc) expect(met).toBeGreaterThan(5);
    const top = Math.max(...got.disc.filter((_, i) => i % 2)); c.disc?.forEach(([r, f], k) => { const i = [0, 100, 300, 599][k]!; expect(got.disc[2 * i]! / r!).toBeCloseTo(1, 4); expect(Math.abs(got.disc[2 * i + 1]! - f!)).toBeLessThan((c.name === 'boson' ? 1e-2 : 1e-3) * top); });
  });
});
