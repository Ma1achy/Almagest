import { expect, it } from 'vitest';
import { ROCK_PLACES, rockScene, type RockPlace } from '../../../../../../src/makers/life/alien/rock-world/index';
import old from './places.reference.json';

// source: cloud/rock-world
type Then = readonly [shapes: number, triangles: number, things: number, standing: number, lamps: number, corners: readonly number[], places: readonly number[], glows: readonly number[], view: readonly number[]];
const num = (v: number | readonly number[] | undefined): number => typeof v === 'number' ? v : 0;
const arr = (v: number | readonly number[] | undefined): readonly number[] => Array.isArray(v) ? v : [];
const readThen = (r: readonly (number | readonly number[])[]): Then => [num(r[0]), num(r[1]), num(r[2]), num(r[3]), num(r[4]), arr(r[5]), arr(r[6]), arr(r[7]), arr(r[8])];
const OLD: Record<RockPlace, Then> = Object.fromEntries(ROCK_PLACES.map(p => [p, readThen(old[p])])) as Record<RockPlace, Then>;
const MOVES = [[3, 15543.695, -17208.572, -54536.365], [6, 53463.643, 25452.814, 153804.854], [8, 283543.89, -76922.737, 141518.777], [11, 579045.891, -171911.386, 159059.343]] as const;
it('has all nine', () => { expect(Object.keys(OLD).sort()).toEqual([...ROCK_PLACES].sort()); });
it.each(ROCK_PLACES.map((p, k) => [k + 1, p] as const))('place %i is set out as by the old program', (_, p) => {
  const [, triangles, , standing, lamps, corners, places, glows, view] = OLD[p], s = rockScene(p), copies = [...s.copies, ...s.goes.flatMap(g => g.copies)], near = (a: number, b: number, by: number, what: string) => expect(Math.abs(a - b), `${what}: ${a}, then ${b}`).toBeLessThanOrEqual(by);
  const share = (a: number, b: number, what: string, by = 1e-3) => near(a, b, by * Math.abs(b) + 1e-6, what);
  share(s.meshes.reduce((a, m) => a + m.triangles, 0), triangles, 'triangles'); share(copies.reduce((a, c) => a + s.meshes[c.mesh]!.triangles, 0), standing, 'standing'); share(s.glows.length, lamps, 'patches', 0.01);
  const sum = [0, 0, 0]; for (const m of s.meshes) for (let j = 0; j < 3 * m.triangles; j++) for (let k = 0; k < 3; k++) sum[k]! += m.p[3 * m.f[j]! + k]!;
  corners.forEach((c, k) => near(sum[k]! / 3 / triangles, c / 3 / triangles, 0.02, `corners ${k}`)); places.forEach((c, k) => near(copies.reduce((a, x) => a + s.meshes[x.mesh]!.triangles * x.m[4 * k + 3]!, 0) / standing, c / standing, 0.01, `places ${k}`));
  if (lamps) [0, 1, 2, 3].forEach(k => near(s.glows.reduce((a, g) => a + (k < 3 ? g.at[k]! : g.halfM), 0) / s.glows.length, glows[k]! / lamps, 0.05, `patches ${k}`));
  if (p === 'wake') for (const [t, ...was] of MOVES) [0, 1, 2].forEach(k => near(s.goes.reduce((q, g) => q + g.copies.reduce((a, c) => a + s.meshes[c.mesh]!.triangles, 0) * (g.m[t! * 24]![4 * k + 3]! - g.m[0]![4 * k + 3]!), 0), was[k]!, 3, `moves at ${t} s, ${k}`));
  else expect(s.goes.length).toBe(0);
  [...s.eye, s.fov].forEach((v, k) => near(v, view[k]!, 1e-3, `view ${k}`));
}, 600_000);
