import { describe, expect, it } from 'vitest';
import march from '../../src/shaders/photometric/dust-volume-march.wgsl?raw';
import { VtTwin, type V3, type VtRay } from '../../src/photometric/volume/sample-twin';
import { buildFixture, lcg } from './vt-fixture';

const IDLE = Number(/const DV_MAX_IDLE: u32 = (\d+)u/.exec(march)![1]), SPANS = Number(/const DV_MAX_SPANS: u32 = (\d+)u/.exec(march)![1]);
/** The march's walk from span to span: what it asked for, and how many answers were empty. The length of its steps plays no part in it. */
const walk = (twin: VtTwin, ray: VtRay, idleMost: number, most: number) => {
  const c = twin.vtBegin(ray); let asked = 0, idle = 0, end = false;
  while (asked < most) { asked++; const s = twin.vtNext(c, false); if (s.n === 0) { idle++; end = s.t1 >= ray.t1; if (end || idle >= idleMost) break; } }
  return { asked, idle, end };
};
const rays = (n: number, seed: number): VtRay[] => { const r = lcg(seed); return Array.from({ length: n }, () => { const d = [r() - 0.5, r() - 0.5, 0.4 * (r() - 0.5)], l = Math.hypot(...d);
  return { o: [3 * (r() - 0.5), 3 * (r() - 0.5), 0.3 * (r() - 0.5)] as V3, d: d.map(x => x / l) as V3, t0: 0, t1: r() < 0.5 ? 5 : 1e20, fp0: 2e-4 * r(), fpRate: 2e-3 * r(), jitter: 0.5 }; }); };

describe('a walk along a ray ends', () => {
  it('by itself on every sound ray, with one empty answer at most: the last', () => {
    const twin = new VtTwin(buildFixture().twin); let longest = 0;
    for (const r of rays(3000, 7)) { const w = walk(twin, r, Infinity, 1e5); expect(w.end).toBe(true); expect(w.idle).toBe(1); longest = Math.max(longest, w.asked); }
    expect(longest).toBeLessThan(SPANS / 4);
  });
  it('and by its count where a word of a galaxy row is spoiled, which nothing else would end', () => {
    // One number of a system's row after another is spoiled, as in a slot that was never written.
    const { twin: data } = buildFixture(), endless: number[] = [], some = rays(20, 9);
    for (let i = 0; i < 64; i++) {
      const systems = data.systems.slice(); systems[i] = NaN; const twin = new VtTwin({ ...data, systems });
      for (const r of some) { if (!walk(twin, r, Infinity, 600).end) endless[i] = (endless[i] ?? 0) + 1; const c = walk(twin, r, IDLE, SPANS); expect(c.end || c.idle === IDLE || c.asked === SPANS).toBe(true); }
    }
    console.log('rays of 20 without an end, by the number that is none:', Object.entries(endless).map(([i, n]) => `${i}: ${n}`).join(', '));
    expect(endless.reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
  });
  it('in every loop of the march that asks for spans', () => {
    const asks = march.split('vt_next(&cur').length - 1; expect(asks).toBeGreaterThan(2);
    expect(march.split('idle >= DV_MAX_IDLE').length - 1).toBe(asks); expect(march.split('walked >= DV_MAX_SPANS').length - 1).toBe(asks);
  });
});
