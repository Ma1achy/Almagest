import { expect, it } from 'vitest';
import { ALL_SEA, ALL_SEA_ANIMALS, PORTERS, allSeaParts, allSeaScene, type AllSeaView } from '../../../src/alien-seas/all-sea';
import old from './all-sea.old.json';
import places from './all-sea-places.old.json';
import type { SeaLife } from '../../../src/alien-seas/seas';
import { sameLife, type Told } from './sea-told';

/** Written by the old program (cloud/ocean-world 7fa49decd, `planet-ocean porter …` at its full size). */
it('knows the thirteen animals and the four porters of its family', () => { expect(ALL_SEA_ANIMALS.length).toBe(13); expect(PORTERS.length).toBe(4); expect(Object.keys(old).every(k => (ALL_SEA as readonly string[]).includes(k))).toBe(true); });
it.each(Object.entries(old as unknown as Record<string, Told>))('%s is as the old program set it out', (view, was) => sameLife(allSeaScene(view as AllSeaView).life, was), 600_000);
/**
 * The ten places that hold islands or a roof of leaves, life by life: each island's, then what goes free. Of each: shapes, triangles, bodies, lamps, skins; sums of sizes and corners; how far it is from body to body, to the next and to the 37th next, which no
 * turn of an island changes; of the free ones the sums of their places too.
 */
it.each(Object.entries(places as unknown as Record<string, number[][]>))('%s holds the lives of the old program', (view, lives) => {
  const near = (a: number, b: number, by: number, what: string) => expect(Math.abs(a - b), `${what}: ${a}, then ${b}`).toBeLessThanOrEqual(by * Math.abs(b) + (by ? 1e-3 : 0)), parts = allSeaParts(view as AllSeaView);
  expect(parts.length === 1 || parts.length === lives.length).toBe(true); let l!: SeaLife, m = 0, c = 0;
  const ask = (k: number) => { const mine = parts.length === 1 ? lives : [lives[k]!], all = (j: number) => mine.reduce((a, q) => a + q[j]!, 0); l = allSeaScene(parts[k]!).life; m = c = 0; expect([l.meshes.length, l.copies.length, l.embers.length, l.hides.length]).toEqual([0, 2, 3, 4].map(all)); };
  lives.forEach(([shapes, triangles, bodies, , , sizes, corners, next, far, ...at], i) => {
    if (!i || parts.length > 1) ask(i);
    const M = l.meshes.slice(m, m += shapes!), C = l.copies.slice(c, c += bodies!), P = C.map(b => [b.m[3]!, b.m[7]!, b.m[11]!]), gap = (s: number) => P.reduce((a, p, k) => k + s < P.length ? a + Math.hypot(...p.map((x, j) => x - P[k + s]![j]!)) : a, 0); let sum = 0;
    for (const x of M) for (let k = 0; k < 3 * x.nv; k++) sum += Math.abs(x.p[k]!);
    near(M.reduce((a, x) => a + x.nt, 0), triangles!, 0, `${i} triangles`); near(C.reduce((a, b) => a + Math.hypot(b.m[0]!, b.m[4]!, b.m[8]!), 0), sizes!, 1e-5, `${i} sizes`); near(sum, corners!, 1e-5, `${i} corners`); near(gap(1), next!, 1e-5, `${i} to the next`); near(gap(37), far!, 1e-5, `${i} to the 37th`);
    at.forEach((x, k) => expect(Math.abs(P.reduce((a, p) => a + p[k]!, 0) - x), `${i} places ${k}`).toBeLessThan(1e-3 * (1 + bodies!)));
  });
}, 900_000);
