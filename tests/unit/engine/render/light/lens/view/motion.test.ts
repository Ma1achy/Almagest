// source: tools/measure/lens/truth/truth_motion.py, 60 directions per study
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fallingRays } from './fall';
import { Fall, fallStart, hovering, type Carried } from '../../../../../../../src/engine/simulate/light/lens/observer/fall';
import { compute } from '../../../shaders/compute';
import observer from '../../../../../../../src/engine/render/light/lens/view/observer.wgsl?raw';
import round from '../../../../../../../src/engine/render/light/lens/view/round.wgsl?raw';
import { toShip, toStars, warpRay, warpTable } from '../../../../../../../src/engine/simulate/light/lens/observer/flight';

const old = JSON.parse(readFileSync(new URL('./motion.json', import.meta.url), 'utf8')) as {
  ways: number[][];
  flight: { beta: number[]; seen: number[][] }[];
  fall: { a: number; th: number; end: number; r: number; state: Carried; seen: number[][]; hover: number[][] }[];
  warp: { v: number; seen: number[][] }[] };
const apart = (now: (d: number[], i: number) => { dir: number[]; g: number } | null, seen: number[][]) => {
  let way = 0, g = 0;
  old.ways.forEach((d, i) => {
    const t = seen[i]!, n = now(d, i);
    expect(!!n && n.g > 0).toBe(t[3]! > 0);
    if (!n || !n.g) return;
    way = Math.max(way, Math.hypot(...n.dir.map((x, k) => x - t[k]!)));
    g = Math.max(g, Math.abs(n.g / t[3]! - 1));
  });
  return { way, g };
};
it('leaves both light and frequency unchanged for a stationary observer', () => {
  const stationary = compute(observer, `
    let o = Observer(vec4f(0.0), vec4f(0.0), vec4f(1.0), vec4f(0.0));
    let factors = slide(given[0], given[1], o);
    result[0] = factors.x; result[1] = factors.y;`, 2);
  expect([...stationary(new Float32Array([1, 1]))]).toEqual([1, 1]);
});

describe('fast flight', () => { for (const f of old.flight) it(`speed ${Math.hypot(...f.beta).toFixed(4)}`, () => {
  const m = apart(d => toStars(d, f.beta), f.seen); expect(m.way).toBeLessThan(1e-10); expect(m.g).toBeLessThan(1e-10);
  for (const d of old.ways) {
    const there = toStars(d, f.beta), back = toShip(there.dir, f.beta);
    expect(Math.hypot(...back.dir.map((x, k) => x - d[k]!))).toBeLessThan(1e-9);
    expect(back.g / there.g).toBeCloseTo(1, 9);
  }
}); });
describe('falling in', () => {
  const falls = new Map<number, Fall>();
  for (const f of old.fall) it(`spin ${f.a} at r = ${f.r}`, () => {
    const p = falls.get(f.a) ?? new Fall(fallStart(60, f.th, f.a), f.a, f.end); falls.set(f.a, p); const s = p.state(f.r);
    s.forEach((v, i) => v.forEach((x, j) => expect(Math.abs(x - f.state[i]![j]!)).toBeLessThan(1e-8 * (1 + Math.abs(x)))));
    const m = apart(fallingRays(s, f.a, old.ways), f.seen); expect(m.way).toBeLessThan(1e-6); expect(m.g).toBeLessThan(1e-6);
    const h = apart(fallingRays(hovering(s, f.a), f.a, old.ways), f.hover); expect(h.way).toBeLessThan(1e-6); expect(h.g).toBeLessThan(1e-6);
  });
});
const roundView = compute(`
  @group(0) @binding(2) var<storage, read> round_tab: array<vec2f>;
  ${round}`, `
  let ray = round_view(vec3f(given[0], given[1], given[2]), Round(vec3f(1.0, 0.0, 0.0), 0.0));
  for (var k = 0u; k < 4u; k++) { result[k] = ray[k]; }`, 4);

describe('warp bubble', () => { for (const w of old.warp) it(`${w.v} times light`, () => {
  const m = apart(d => warpRay(d, w.v), w.seen); expect(m.way).toBeLessThan(1e-9); expect(m.g).toBeLessThan(1e-9);
  const tab = warpTable(w.v);
  let way = 0;
  old.ways.forEach((d, i) => {
    const ray = roundView(Float32Array.from(d), 1, tab), t = w.seen[i]!;
    if (t[3]! > .01) {
      expect(ray[3]).toBeGreaterThan(0);
      const dir = [...ray.subarray(0, 3)];
      way = Math.max(way, Math.hypot(...dir.map((x, k) => x - t[k]!)));
    }
  });
  expect(way).toBeLessThan(2e-4);
}); });
