import { expect, it } from 'vitest';
import { CASES } from '../../../src/makers/alien/old/alien-beasts/cases';
import { camera, poseOf } from '../../../src/makers/alien/old/alien-beasts/scenes';
import { Scene } from '../../../src/makers/alien/old/living-ground/kit';
import old from './beast-places.old.json';

/** Written by the old program (cloud/alien-beasts): of each animal of a place its seed, size, all numbers of its form, mass, where it stands and turns, all numbers of its stance; and the three cameras. */
const sum = (o: unknown): number => typeof o === 'number' ? Math.abs(o) : o && typeof o === 'object' ? Object.values(o).reduce((a: number, v) => a + sum(v), 0) : 0;
const same = (now: readonly number[], was: readonly number[], what: string) => { expect(now.length).toBe(was.length); now.forEach((v, i) => expect(Math.abs(v - was[i]!), `${what}, ${i}: ${v}, then ${was[i]}`).toBeLessThan(1e-6 * (1 + Math.abs(was[i]!)))); };
it('has the twelve places of the old beasts', () => expect(Object.keys(CASES).sort()).toEqual(Object.keys(old).sort()));
it.each(Object.entries(old))('%s: who is there, where and how it stands', (name, was) => {
  const c = CASES[name]!({}), shot = (s: 'body' | 'face') => camera(c.cast[c.main]!, c.t, s, c.site, s === 'face' ? c.face : c.body);
  expect(c.t).toBe(was.t); expect(c.cast.length).toBe(was.cast.length);
  c.cast.forEach((a, i) => { const p = poseOf(a, c.t); same([a.b.seed, a.b.size, sum(a.b.f), a.mass, ...p.p, p.yaw, sum(p.ask)], was.cast[i]!, `animal ${i}`); });
  [c.place(c), shot('body'), shot('face')].forEach((v, i) => same([...v.eye, ...v.look, v.fov], was.where[i]!, `camera ${i}`));
}, 300_000);
it('the nest has its bowl and eggs: triangles and corners', () => {
  const c = CASES.nest!({}), sc = new Scene(); c.more!(sc, c, c.place(c).eye); expect(sc.mesh.length).toBe(1); const m = sc.mesh[0]!; expect(m.nt).toBe(20992);
  let p = 0; for (let i = 0; i < 3 * m.nv; i++) p += Math.abs(m.p.a[i]!); expect(Math.abs(p / 97830.04336728499 - 1)).toBeLessThan(1e-6);
});
