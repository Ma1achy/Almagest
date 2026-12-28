import { describe, expect, it } from 'vitest';
import { bred } from '../../../../../../src/makers/life/fauna/cast/index';
import old from './bred.reference.json';

// source: cloud/creature-generator
const num = (v: number | readonly number[] | undefined): number => typeof v === 'number' ? v : 0;
describe('what the generator breeds', () => {
  it.each(Object.entries(old))('%s is the one of before', (key, was) => {
    const [world, second, third] = key.split(' ') as [string, string, string], plant = second === 'plant', g = bred({ world, seed: Number(plant ? third : second), t: plant ? 0 : Number(third), ...plant && { plant: true as const } }, { fine: 3 }), close = (a: number, b: number, by: number, what: string) => expect(Math.abs(a - b), `${key}, ${what}: ${a}, then ${b}`).toBeLessThanOrEqual(by);
    const mass = num(was[0]), sheets = num(was[1]), triangles = num(was[2]);
    close(g.mass, mass, 1e-3 * mass, 'mass'); expect(g.scene.mesh.length).toBe(sheets); const all = g.scene.mesh.reduce((s, m) => s + m.nt, 0); close(all, triangles, 1e-3 * triangles, 'triangles');
    was.slice(3).filter((s): s is number[] => Array.isArray(s)).forEach((s, i) => {
      const M = g.scene.mesh[i]!, tint = g.scene.mat[i]!.refl, mean = (a: ArrayLike<number>, by: readonly number[] = [1, 1, 1]) => [0, 1, 2].map(k => { let v = 0; for (let j = 0; j < M.nv; j++) v += a[3 * j + k]!; return v / M.nv * by[k]!; }), big = 1 + Math.hypot(...s.slice(2, 5)); close(M.nv, s[0]!, 4, `sheet ${i}, points`); close(M.nt, s[1]!, 8, `sheet ${i}, triangles`);
      mean(M.p.a).forEach((v, k) => close(v, s[2 + k]!, 2e-4 * big, `sheet ${i}, place ${k}`)); mean(M.q.a).forEach((v, k) => close(v, s[5 + k]!, 3e-3, `sheet ${i}, slope ${k}`)); mean(M.c.a, tint).forEach((v, k) => close(v, s[8 + k]!, 2e-3, `sheet ${i}, colour ${k}`));
    });
  }, 300_000);
});
