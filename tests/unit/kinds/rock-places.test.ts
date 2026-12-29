import { expect, it } from 'vitest';
import { ROCK_PLACES, rockScene, type RockPlace } from '../../../src/alien/rock-world';
import old from './rock-places.old.json';

/** Written by the old program (cloud/rock-world, rock-draw at 1600 by 1000, asked for its scene instead of a picture): shapes, their triangles, things, triangles standing, patches of shining melt; sums over all corners; over all things their place times their triangles; places and half sides of the patches; eye and width of the view. */
type Then = readonly [shapes: number, triangles: number, things: number, standing: number, lamps: number, corners: readonly number[], places: readonly number[], glows: readonly number[], view: readonly number[]];
const OLD = old as unknown as Record<RockPlace, Then>;
it('has all nine', () => { expect(Object.keys(OLD).sort()).toEqual([...ROCK_PLACES].sort()); });
it.each(ROCK_PLACES.map((p, k) => [k + 1, p] as const))('place %i is set out as by the old program', (_, p) => {
  const [, triangles, , standing, lamps, corners, places, glows, view] = OLD[p], s = rockScene(p), copies = [...s.copies], near = (a: number, b: number, by: number, what: string) => expect(Math.abs(a - b), `${what}: ${a}, then ${b}`).toBeLessThanOrEqual(by);
  // Its sines and powers are the core's own, the old program's were the machine's: a corner of the ground may fall otherwise by a sliver.
  const share = (a: number, b: number, what: string, by = 1e-3) => near(a, b, by * Math.abs(b) + 1e-6, what);
  share(s.meshes.reduce((a, m) => a + m.triangles, 0), triangles, 'triangles'); share(copies.reduce((a, c) => a + s.meshes[c.mesh]!.triangles, 0), standing, 'standing'); share(s.glows.length, lamps, 'patches', 0.01);
  const sum = [0, 0, 0]; for (const m of s.meshes) for (let j = 0; j < 3 * m.triangles; j++) for (let k = 0; k < 3; k++) sum[k]! += m.p[3 * m.f[j]! + k]!;
  // In the mean over all corners to a centimetre in the world of fifty metres that they span; over all things to half of one.
  corners.forEach((c, k) => near(sum[k]! / 3 / triangles, c / 3 / triangles, 0.02, `corners ${k}`)); places.forEach((c, k) => near(copies.reduce((a, x) => a + s.meshes[x.mesh]!.triangles * x.m[4 * k + 3]!, 0) / standing, c / standing, 0.01, `places ${k}`));
  if (lamps) [0, 1, 2, 3].forEach(k => near(s.glows.reduce((a, g) => a + (k < 3 ? g.at[k]! : g.halfM), 0) / s.glows.length, glows[k]! / lamps, 0.05, `patches ${k}`));
  [...s.eye, s.fov].forEach((v, k) => near(v, view[k]!, 1e-3, `view ${k}`));
}, 600_000);
