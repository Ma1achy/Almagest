/** Old buildings beside their own program: the thatched cottage of its picture has as many triangles as that program said (25 December 2026). */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { wavesOf } from '../../../../../../src/makers/built/made/core';
import { WORKS, worksMaker, worksOf, type WorkId } from '../../../../../../src/makers/built/made/townscapes/index';

it('raises the cottage as its maker did', () => {
  const { meshes, materials, copies } = worksMaker.scene({ view: 'b-cottage' });
  expect(WORKS).toContain('b-lane'); expect(meshes.reduce((a, m) => a + m.triangles, 0)).toBe(137217); expect([...copies].length).toBeGreaterThan(0);
  for (const m of meshes) { expect([...Array.from(m.p).slice(0, 3 * m.corners)].every(Number.isFinite)).toBe(true); for (let i = 0; i < m.triangles; i++) if (!materials[m.m[i]!]) throw new Error('a triangle of nothing'); }
}, 120_000);
it('lists the waves under a boat as the old program did', () => {
  const rows = (t: string) => t.trim().split('\n').map(l => l.split(' ').map(Number)), old = rows(readFileSync(new URL('./sea.reference.txt', import.meta.url), 'utf8')), now = rows(wavesOf([7, 60000, 48, 1e9, 60, 3, 1.2, 80, 40]));
  expect(now.length).toBe(old.length); let far = 0; old.forEach((r, i) => r.forEach((x, k) => { far = Math.max(far, Math.abs(x - now[i]![k]!) / Math.max(1, Math.abs(x))); })); expect(far).toBeLessThan(1e-4);
});
it.each(['b-boat-sailing', 'b-stilt'])('raises %s with its sea', view => { expect(worksMaker.scene({ view }).meshes.reduce((a, m) => a + m.triangles, 0)).toBeGreaterThan(1000); }, 120_000);
const built = JSON.parse(readFileSync(new URL('../rust/built.json', import.meta.url), 'utf8')) as Record<string, number>;
// Every building and boat of cloud/buildings 18d744f11 beside its own program, 25 December 2026; BUILT=all tries them all.
it.each(Object.keys(built).filter(n => process.env.BUILT === 'all' || ['bridge', 'slate', 'mill'].includes(n)))('raises %s as its maker did', name => { expect(worksOf({ view: `b-${name}` as WorkId }).scene.mesh.reduce((a: number, m: { nt: number }) => a + m.nt, 0)).toBe(built[name]); }, 300_000);
