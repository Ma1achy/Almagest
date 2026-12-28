import { valueOf } from '../../../../names/value';
/** The weather of giants is the old maker's (cloud/planet-giants flow.py, trace.py, giants.py; cloud/ringed-giants saturnmap.py, globe.py), throw for throw, on small grids whose numbers tests/giants/old.json holds. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Dice } from '../../../../../../src/core/random/dice';
import { Solver } from '../../../../../../src/kinds/land/planet/giants/flow';
import { FLOWS, KINDS, type KindName } from '../../../../../../src/kinds/land/planet/giants/kinds';
import { levels, pack, quantized, unpack } from '../../../../../../src/kinds/land/planet/giants/pack';
import { FIELDS, giantMap, type GiantMap } from '../../../../../../src/kinds/land/planet/giants/paint';

type Grid = number[][];
const old = JSON.parse(readFileSync(new URL('../../../../../giants/old.json', import.meta.url), 'utf8')) as { dice: { one: number[]; normal: number[]; late: number[]; count: number[]; last: number }; flow: Record<string, { births: number; b: number[]; spot: number[]; q: Grid; psi: Grid }>; maps: Record<string, number[][][]> };
const whole = (g: Generator<number, GiantMap>) => { for (;;) { const s = g.next(); if (s.done) return s.value; } };
const small = { spinup: 1, keep: 8, dt: 5400 }, made = new Map<KindName, GiantMap>(), map = (k: KindName) => { if (!made.has(k)) made.set(k, whole(giantMap(k === 'hot' ? FLOWS.hot(64) : FLOWS[k](64, 5, small), KINDS[k], 64))); return made.get(k)!; };

it('throws the dice of numpy', () => {
  const d = new Dice(5); for (const x of old.dice.one) expect(d.one()).toBeCloseTo(x, 9); for (let i = 0; i < 3000; i++) { const v = d.normal(); if (i % 97 === 0) expect(v).toBeCloseTo(old.dice.normal[i / 97]!, 8); } for (const x of old.dice.late) expect(d.between(1.2, 1.7)).toBeCloseTo(x, 8);
  const e = new Dice(5, 100007), many = Array.from({ length: 500 }, () => e.count(60)), few = Array.from({ length: 500 }, () => e.count(8)); expect([...many.slice(0, 40), ...few.slice(0, 40)]).toEqual(old.dice.count); expect(e.one()).toBeCloseTo(old.dice.last, 9);
});
describe.each(['jupiter', 'saturn', 'neptune'] as const)('%s', k => {
  it('has the old storms and spots, and the old flow after twenty steps', () => {
    const F = FLOWS[k](64, 5, { spinup: 1, keep: 2, dt: 5400 }), s = new Solver(F), o = old.flow[k]!; expect(s.births.length).toBe(o.births); s.births[7]!.forEach((v, i) => expect(v / (o.b[i]! || 1)).toBeCloseTo(o.b[i] ? 1 : 0, 7)); F.vortices[Math.min(3, F.vortices.length - 1)]!.forEach((v, i) => expect(Math.abs(v - o.spot[i]!)).toBeLessThan(1e-7 * Math.abs(v) + 1e-9));
    let p = s.step(); for (let i = 1; i < 20; i++) p = s.step();
    const near = (a: Float64Array, b: Grid) => { const most = Math.max(...b.flat().map(Math.abs)); b.forEach((row, j) => row.forEach((v, i) => expect(Math.abs(a[14 * j * s.nx + 33 * i]! - v) / most).toBeLessThan(1e-6))); }; near(s.q, o.q); near(p, o.psi);
  });
  it('is painted as it was: cloud and dye within .0004 of the steps between columns', () => {
    const m = map(k); old.maps[k]!.forEach((row, j) => row.forEach((v, i) => { const o = (10 * j * 128 + 21 * i) * FIELDS; expect(Math.abs(m.data[o]! - v[0]!)).toBeLessThan(4e-4); expect(Math.abs(m.data[o + 1]! - v[1]!)).toBeLessThan(4e-4); if (k === 'jupiter') { const r = old.maps.jupiterRaw![j]![i]!; expect(Math.abs(m.data[o + 2]! - r[0]!)).toBeLessThan(.005); expect(Math.abs(m.data[o + 3]! - r[1]!)).toBeLessThan(1e-4); } }));
  });
});
it('makes the cloud of a hot one, whose winds cross a step of the grid in minutes', () => { const m = map('hot'); old.maps.hot!.forEach((row, j) => row.forEach((v, i) => { const o = (10 * j * 128 + 21 * i) * FIELDS; expect(Math.abs(m.data[o]! * 4 - 1.5 - v[0]!)).toBeLessThan(.002); expect(Math.abs(m.data[o + 1]! * 8 - 4 - v[1]!)).toBeLessThan(1e-4); })); });
it('goes into a file and comes back in steps of a 255th, with rows of halves and level slopes where the tops are level', async () => {
  const m = map('saturn'), q = quantized(m, 3, 4, 3), f = valueOf(await pack(q)), back = valueOf(await unpack(f.buffer)); expect(back.data).toEqual(q.data); expect(back.high).toBeCloseTo(q.high, 4); expect(f.length).toBeLessThan(q.data.length);
  const l = levels(back, 58200); expect(l.map(x => x.size[1])).toEqual([64, 32, 16, 8, 4, 2, 1]); expect(l[0]!.layers).toHaveLength(1); const mean = (d: Uint8Array, c: number) => { let s = 0; for (let i = c; i < d.length; i += 4) s += d[i]!; return 4 * s / d.length; };
  expect(mean(l[0]!.layers[0]!, 0)).toBeCloseTo(mean(l[3]!.layers[0]!, 0), -.5); expect(mean(l[0]!.layers[0]!, 2)).toBeCloseTo(127.5, 0);
});
