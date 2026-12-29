/** The pull of bodies that are no balls (body/land/pull.ts), against a ball's own law, a sum over their insides, and the old asteroids. */
import { expect, it } from 'vitest';
import { oldWorld, type MadeKind } from '../../src/photometric/body/land/made';
import { pullAt, pullOf, upAt } from '../../src/photometric/body/land/pull';
import type { V3 } from '../../src/photometric/body/light';

const G = 6.6743e-11, dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a: V3) => Math.sqrt(dot(a, a));
let s = 11; const u = () => (s = (s * 48271) % 2147483647) / 2147483647, dir = (): V3 => { const z = 2 * u() - 1, a = 2 * Math.PI * u(), r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; };
const BALLS = [{ at: [-620, 50, 0] as V3, r: 720 }, { at: [480, -30, 40] as V3, r: 560 }], far = (d: V3) => Math.max(...BALLS.map(q => { const b = dot(q.at, d); return b + Math.sqrt(b * b - dot(q.at, q.at) + q.r * q.r); }));

it('pulls a ball as a ball', () => {
  const m = 1e12, f = pullOf(() => 1000, m); expect(len(f.middle)).toBeLessThan(1e-6);
  for (let i = 0; i < 200; i++) { const d = dir(), g = f.at(d); expect(len(g) / (G * m / 1e6)).toBeGreaterThan(.97); expect(len(g) / (G * m / 1e6)).toBeLessThan(1.03); expect(-dot(g, d) / len(g)).toBeGreaterThan(.9995); }
});
it('pulls two lobes as the sum of what is in them, and its turning takes from that', () => {
  const m = 2e12, f = pullOf(far, m), inside: V3[] = [], box = 2500 * 1600 * 1600; let tried = 0;
  while (inside.length < 60000) { tried++; const p: V3 = [-1400 + 2500 * u(), -800 + 1600 * u(), -800 + 1600 * u()]; if (BALLS.some(q => Math.hypot(p[0] - q.at[0], p[1] - q.at[1], p[2] - q.at[2]) < q.r)) inside.push(p); }
  const mean = inside.reduce((a, p) => a.map((x, i) => x + p[i]! / inside.length) as V3, [0, 0, 0] as V3); mean.forEach((x, i) => expect(Math.abs(x - f.middle[i]!)).toBeLessThan(15));
  // Two whole balls, whose pull is known, less what they share, which is summed from its grains.
  const both = inside.filter(p => BALLS.every(q => Math.hypot(p[0] - q.at[0], p[1] - q.at[1], p[2] - q.at[2]) < q.r)), grain = m / inside.length, dense = m / (box * inside.length / tried); expect(both.length).toBeGreaterThan(300);
  const off: number[] = [], leans: number[] = [];
  for (let i = 0; i < 40; i++) {
    const d = dir(), p = d.map(x => x * far(d) * 1.001) as V3, g: V3 = [0, 0, 0];
    const pulls = (at: V3, kg: number, soft = 0) => { const v = at.map((x, k) => x - p[k]!) as V3, r = Math.pow(dot(v, v) + soft, -1.5); for (let k = 0; k < 3; k++) g[k]! += G * kg * v[k]! * r; };
    for (const q of BALLS) pulls(q.at, dense * 4 / 3 * Math.PI * q.r ** 3); for (const q of both) pulls(q, -grain, 400);
    const h = f.at(d); off.push(Math.hypot(...h.map((x, k) => x - g[k]!)) / len(g)); leans.push(Math.acos(Math.min(1, -dot(h, d) / len(h))) * 180 / Math.PI);
  }
  off.sort((a, b) => a - b); console.log(`off by ${(100 * off[20]!).toFixed(1)} % in the middle, ${(100 * off[39]!).toFixed(1)} % at most; up leans from the way out by up to ${Math.max(...leans).toFixed(0)} degrees`);
  expect(off[20]!).toBeLessThan(.04); expect(off[39]!).toBeLessThan(.15); expect(Math.max(...leans)).toBeGreaterThan(15);
  // At the end of the long axis the turning takes w2 r.
  const end: V3 = [-1, 0, 0], still = f.at(end), turned = pullOf(far, m, 4 * 3600).at(end), w = 2 * Math.PI / 14400; expect(Math.abs((still[0] - turned[0]) / (w * w * (far(end) + f.middle[0])) - 1)).toBeLessThan(.02);
});
it('gives a ball its own way up, and the old asteroids one against their pull', () => {
  const d = dir(); expect(upAt({ radiusM: 1e6 }, d)).toBe(d); expect(upAt({ land: { seed: 1, gravity: 3.7, oldestGyr: 3.9 }, radiusM: 3.4e6 }, d)).toBe(d);
  for (const k of ['s', 'c', 'x', 'v', 'e', 'd', 'a']) {
    const made = `mineral-asteroid-${k}` as MadeKind, o = oldWorld(made), body = { land: { seed: o.seed, gravity: o.g, oldestGyr: o.age, made }, radiusM: o.R, spin: { periodS: 9 * 3600 } }, from = performance.now(); upAt(body, d); const ms = performance.now() - from;
    let most = 0, least = 9, great = 0; for (let i = 0; i < 300; i++) { const p = dir(), up = upAt(body, p); expect(len(up)).toBeCloseTo(1, 9); most = Math.max(most, Math.acos(Math.min(1, dot(up, p)))); const g = pullAt(body, p); least = Math.min(least, g); great = Math.max(great, g); }
    console.log(`${made}: up leans by up to ${(most * 180 / Math.PI).toFixed(0)} degrees, pull ${least.toPrecision(2)} to ${great.toPrecision(2)} m/s2, made in ${ms.toFixed(0)} ms`); expect(most).toBeGreaterThan(.05); expect(most).toBeLessThan(1.2);
  }
}, 120000);
