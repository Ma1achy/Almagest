/** Falling into a hole, fast flight and the warp bubble against the old studies' own programs (tools/lens/truth_motion.py), 60 directions each. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Fall, fallStart, hovering, lookFall, type Carried } from '../../../../../../src/engine/light/lens/view/fall';
import { toShip, toStars, warpRay, warpSeen, warpTable } from '../../../../../../src/engine/light/lens/view/flight';

const old = JSON.parse(readFileSync(new URL('./motion.json', import.meta.url), 'utf8')) as { ways: number[][]; flight: { beta: number[]; seen: number[][] }[]; fall: { a: number; th: number; end: number; r: number; state: Carried; seen: number[][]; hover: number[][] }[]; warp: { v: number; seen: number[][] }[] };
/** The farthest apart in direction, and in g as a share; a null must be dark in both. */
const apart = (now: (d: number[]) => { dir: number[]; g: number } | null, seen: number[][]) => {
  let way = 0, g = 0;
  old.ways.forEach((d, i) => { const t = seen[i]!, n = now(d); expect(!!n && n.g > 0).toBe(t[3]! > 0); if (!n || !n.g) return; way = Math.max(way, Math.hypot(...n.dir.map((x, k) => x - t[k]!))); g = Math.max(g, Math.abs(n.g / t[3]! - 1)); });
  return { way, g };
};
describe('fast flight', () => { for (const f of old.flight) it(`speed ${Math.hypot(...f.beta).toFixed(4)}`, () => {
  const m = apart(d => toStars(d, f.beta), f.seen); expect(m.way).toBeLessThan(1e-10); expect(m.g).toBeLessThan(1e-10);
  for (const d of old.ways) { const there = toStars(d, f.beta), back = toShip(there.dir, f.beta); expect(Math.hypot(...back.dir.map((x, k) => x - d[k]!))).toBeLessThan(1e-9); expect(back.g / there.g).toBeCloseTo(1, 9); }
}); });
describe('falling in', () => {
  const falls = new Map<number, Fall>();
  for (const f of old.fall) it(`spin ${f.a} at r = ${f.r}`, () => {
    const p = falls.get(f.a) ?? new Fall(fallStart(60, f.th, f.a), f.a, f.end); falls.set(f.a, p); const s = p.state(f.r);
    // The coordinates' time and place first, then the axes, then what is seen.
    s.forEach((v, i) => v.forEach((x, j) => expect(Math.abs(x - f.state[i]![j]!)).toBeLessThan(1e-8 * (1 + Math.abs(x)))));
    const m = apart(d => lookFall(s, d, f.a), f.seen); expect(m.way).toBeLessThan(1e-6); expect(m.g).toBeLessThan(1e-6);
    const h = apart(d => lookFall(hovering(s, f.a), d, f.a), f.hover); expect(h.way).toBeLessThan(1e-6); expect(h.g).toBeLessThan(1e-6);
  });
});
describe('warp bubble', () => { for (const w of old.warp) it(`${w.v} times light`, () => {
  const m = apart(d => warpRay(d, w.v), w.seen); expect(m.way).toBeLessThan(1e-9); expect(m.g).toBeLessThan(1e-9);
  // The table by angle that the chip reads: 1024 entries, straight lines between.
  const tab = warpTable(w.v); let way = 0; old.ways.forEach((d, i) => { const n = warpSeen(tab, d, [1, 0, 0]), t = w.seen[i]!; if (n && t[3]! > .01) way = Math.max(way, Math.hypot(...n.dir.map((x, k) => x - t[k]!))); }); expect(way).toBeLessThan(2e-4);
}); });
