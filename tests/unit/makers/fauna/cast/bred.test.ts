import { describe, expect, it } from 'vitest';
import { bred } from '../../../../../src/makers/fauna/cast/index';
import old from './bred.reference.json';

/** Written by the old generator (cloud/creature-generator): three animals of each of four worlds, at the moment of the sheets and 0.6 s later, and two plants of each: mass, number of sheets, all triangles, and of the first three sheets points, triangles and means of places, slopes and colours. */
type Sheet = readonly number[]; type Then = readonly [mass: number, sheets: number, triangles: number, ...Sheet[]];
const OLD = Object.entries(old as unknown as Record<string, Then>);
describe('what the generator breeds', () => {
  it.each(OLD)('%s is the one of before', (key, was) => {
    const [world, second, third] = key.split(' ') as [string, string, string], plant = second === 'plant', g = bred({ world, seed: Number(plant ? third : second), t: plant ? 0 : Number(third), ...plant && { plant: true as const } }, { fine: 3 }), close = (a: number, b: number, by: number, what: string) => expect(Math.abs(a - b), `${key}, ${what}: ${a}, then ${b}`).toBeLessThanOrEqual(by);
    close(g.mass, was[0], 1e-3 * was[0], 'mass'); expect(g.scene.mesh.length).toBe(was[1]); const all = g.scene.mesh.reduce((s, m) => s + m.nt, 0); close(all, was[2], 1e-3 * was[2], 'triangles');
    (was.slice(3) as Sheet[]).forEach((s, i) => {
      // Its own sines may cut a sliver of skin otherwise than the machine's did (casts.ts).
      const M = g.scene.mesh[i]!, tint = g.scene.mat[i]!.refl, mean = (a: ArrayLike<number>, by: readonly number[] = [1, 1, 1]) => [0, 1, 2].map(k => { let v = 0; for (let j = 0; j < M.nv; j++) v += a[3 * j + k]!; return v / M.nv * by[k]!; }), big = 1 + Math.hypot(...s.slice(2, 5)); close(M.nv, s[0]!, 4, `sheet ${i}, points`); close(M.nt, s[1]!, 8, `sheet ${i}, triangles`);
      mean(M.p.a).forEach((v, k) => close(v, s[2 + k]!, 2e-4 * big, `sheet ${i}, place ${k}`)); mean(M.q.a).forEach((v, k) => close(v, s[5 + k]!, 3e-3, `sheet ${i}, slope ${k}`)); mean(M.c.a, tint).forEach((v, k) => close(v, s[8 + k]!, 2e-3, `sheet ${i}, colour ${k}`));
    });
  }, 300_000);
});
