// Those that swim in the drop: the old formulas of motion (motion.json, by motion.ts of cloud/inner-zoom), and their pictures over the pages against the old drop at the clock's zero.
import { describe, expect, it } from 'vitest';
import { ROD } from '../../../../../src/kinds/small/ladder';
import { Swimmer, coast, diffusion, jostle, nowOf, swim } from '../../../../../src/kinds/small/motion';
import { POND_VIEW, pond } from '../../../../../src/kinds/small/ground/pond';
import { ONE, Swarm, poolFor, poolOf } from '../../../../../src/kinds/small/cell/swarm';
import { steps } from '../../../../../src/universe/time/clock';
import OLD from '../motion.json';

const half = (h: number) => { const e = h >> 10 & 31, m = h & 1023; return (h & 0x8000 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + m / 1024) : m * 2 ** -24); };
/** What swarm.wgsl adds up, a pixel at a time, seen from straight above. */
function laid(rows: Float32Array, n: number, pool: ReturnType<typeof poolOf>, w: number, h: number): Float64Array {
  const sum = new Float64Array(3 * w * h);
  for (let k = 0; k < n; k++) {
    const [x, y, ax, ay, u, v, W, H, g] = rows.subarray(ONE * k, ONE * k + ONE) as unknown as number[], l = ax! * ax! + ay! * ay!, r = Math.hypot(W!, H!) / 2 * Math.sqrt(l) * w + 1, cx = (x! + 0.5) * w, cy = h / 2 - y! * w;
    for (let j = Math.max(0, Math.floor(cy - r)); j < Math.min(h, cy + r); j++) for (let i = Math.max(0, Math.floor(cx - r)); i < Math.min(w, cx + r); i++) {
      const X = (i + 0.5) / w - 0.5 - x!, Y = (h / 2 - j - 0.5) / w - y!, p = (X * ax! + Y * ay!) / l + W! / 2, q = -(Y * ax! - X * ay!) / l + H! / 2; if (p < 0.5 || q < 0.5 || p > W! - 0.5 || q > H! - 0.5) continue;
      const s = p - 0.5, t = q - 0.5, i0 = Math.min(Math.floor(s), W! - 2), j0 = Math.min(Math.floor(t), H! - 2), at = (a: number, b: number, c: number) => half(pool.texels[4 * ((v! + b) * pool.w + u! + a) + c]!), f = s - i0, e = t - j0;
      for (let c = 0; c < 3; c++) sum[3 * (j * w + i) + c]! += g! * ((at(i0, j0, c) * (1 - f) + at(i0 + 1, j0, c) * f) * (1 - e) + (at(i0, j0 + 1, c) * (1 - f) + at(i0 + 1, j0 + 1, c) * f) * e);
    }
  }
  return sum;
}
describe('those that swim', () => {
  it('move by the old formulas', () => {
    expect(diffusion(0.5e-6) / OLD.D).toBeCloseTo(1, 12); expect(coast(0.5e-6, 30e-6) / OLD.coast).toBeCloseTo(1, 12);
    for (const [k, s, t, x, y, a, on] of OLD.swim as [Parameters<typeof swim>[0], number, number, number, number, number, number][]) { const q = swim(k, s, t); expect(q.p[0] * 1e6).toBeCloseTo(x, 6); expect(q.p[1] * 1e6).toBeCloseTo(y, 6); expect(q.a).toBeCloseTo(a, 9); expect(Number(q.pushing)).toBe(on); }
    for (const [t, x] of OLD.jostle as [number, number][]) expect(jostle(5, 1, t, OLD.D) * 1e6).toBeCloseTo(x, 8);
  });
  it('start where the picture has them, go without a jump, and are found again from any side', () => {
    const s = new Swimmer('whip', 4, 1.1), at = (t: number) => { const m = nowOf(steps(t)), r = s.run(m), j = s.shaken(m, 1e-8); return [r.x + j[0], r.y + j[1], r.a]; }; expect(at(0).map(v => +v.toFixed(12))).toEqual([0, 0, 1.1]);
    for (let i = 0; i < 400; i++) { const t = i * 0.17, a = at(t), b = at(t + 1e-5); expect(Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!)).toBeLessThan(3e-8); expect(Math.abs(Math.sin((a[2]! - b[2]!) / 2))).toBeLessThan(1e-3); }
    const far = at(1e6 + 0.3); at(3); expect(at(1e6 + 0.3)).toEqual(far); const old = swim('whip', 4, 71.25), q = at(71.25), z = swim('whip', 4, 0); expect(Math.hypot(q[0]!, q[1]!)).toBeCloseTo(Math.hypot(old.p[0] - z.p[0], old.p[1] - z.p[1]), 5);
  });
  it('over the still page make the old drop, at the clock\'s zero', () => {
    const p = { field: 420, w: 420, h: 280, cx: -120, cy: 210 }, old = pond(p).a, page = pond(p, 'dark', true).a, px = poolFor(1), pool = poolOf({ room: 'pond', px }), swarm = new Swarm('pond', ROD), rows = new Float32Array(ONE * swarm.most);
    expect(swarm.most).toBe(2600 + 130 + 40 - 1); const n = swarm.see(0n, pool, { x: p.cx, y: p.cy, field: p.field, reach: 260, px: 1 }, POND_VIEW.gain, rows, 0), sum = laid(rows, n, pool, p.w, p.h), white = [1, 0.97, 0.9]; expect(n).toBeGreaterThan(100);
    const blocks = (a: ArrayLike<number>) => { const o: number[] = []; for (let y = 0; y < 28; y++) for (let x = 0; x < 42; x++) { let s = 0; for (let j = 0; j < 10; j++) for (let i = 0; i < 10; i++) s += a[3 * ((10 * y + j) * p.w + 10 * x + i) + 1]!; o.push(s / 100); } return o; };
    const now = Float64Array.from(page, (v, i) => { const q = Math.max(v, 0) ** 1.25; return (q + Math.max(white[i % 3]! - q, 0) * (1 - Math.exp(-sum[i]!))) ** 0.8; }), A = blocks(old), B = blocks(now), C = blocks(page), rms = (a: number[]) => Math.sqrt(a.reduce((s, v, i) => s + (v - A[i]!) ** 2, 0) / a.length);
    console.log('blocks of 10 x 10: with', rms(B), 'without', rms(C), 'mean', A.reduce((a, b) => a + b, 0) / A.length, 'pool', pool.w, pool.h, 'drawn', n);
    expect(rms(B)).toBeLessThan(0.25 * rms(C));
  }, 120000);
});
