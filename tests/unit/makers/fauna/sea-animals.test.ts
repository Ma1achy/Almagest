import { expect, it } from 'vitest';
import { seaBody, seaPlaces } from '../../../../src/makers/fauna/cast/index';
import old from './sea-animals.reference.json';

/** Written by the old program (cloud/earth-animals, `animals school` and `animals sea`): for every fifth shape points, triangles, middles of places, slopes and colours, and its room; and where every fourth body lies. */
interface Then { mats: number; shapes: number; all: number; mesh: Record<string, number[]>; places: number[][] }
const ASKED = { school: { n: 60, t: 1, y: 2.8, z: 0.6, r: 2.4, seed: 2, specks: 50 }, sea: { n: 1, seed: 3, cell: 0.02 } } as const;
it.each(Object.entries(old as unknown as Record<string, Then>))('has the bodies of the old %s in their places', (name, was) => {
  const is = name as keyof typeof ASKED, words = ASKED[is], places = seaPlaces({ is, words }); expect(places.length).toBe(was.all); expect(1 + Math.max(...places.map(p => p.part))).toBeLessThanOrEqual(was.shapes);
  was.places.forEach((w, i) => { const p = places[4 * i]!; expect(p.part).toBe(w[0]); p.m.forEach((v, k) => expect(Math.abs(v - w[k + 1]!), `body ${4 * i}`).toBeLessThan(4e-5)); });
  for (const [part, w] of Object.entries(was.mesh)) {
    const S = seaBody({ is, words, part: +part }), M = S.mesh[0]!; expect([S.mat.length, M.nv, M.nt], part).toEqual([was.mats, w[0], w[1]]);
    const mean = (a: ArrayLike<number>, by = 1) => [0, 1, 2].map(k => { let v = 0; for (let i = 0; i < M.nv; i++) v += a[3 * i + k]!; return by * v / M.nv; }), end = (f: (a: number, b: number) => number) => [0, 1, 2].map(k => { let v = M.p.a[k]!; for (let i = 1; i < M.nv; i++) v = f(v, M.p.a[3 * i + k]!); return v; });
    [...mean(M.p.a), ...mean(M.q.a), ...mean(M.c.a, 128), ...end(Math.min), ...end(Math.max)].forEach((v, k) => expect(Math.abs(v - w[k + 2]!), `shape ${part}, number ${k}`).toBeLessThan(k >= 6 && k < 9 ? 2e-3 : 3e-5));
  }
}, 300_000);
