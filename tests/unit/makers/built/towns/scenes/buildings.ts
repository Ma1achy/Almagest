import { casesInPart } from '../../../cases';
import { broken } from '../../../../../../src/core/result';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { wavesOf } from '../../../../../../src/makers/built/made/core';
import { WORKS, worksMaker, worksOf, type WorkId } from '../../../../../../src/makers/built/towns/scenes/index';

// source: cloud/buildings 18d744f11, 25 December 2026.
import reference from '../../made/records/built.json';
const built: Record<string, number> = reference;

export function cottageAndSea(): void {
  it('raises the cottage as its maker did', () => {
    const { meshes, materials, copies } = worksMaker.scene({ view: 'b-cottage' });
    expect(WORKS).toContain('b-lane'); expect(meshes.reduce((a, m) => a + m.triangles, 0)).toBe(137217); expect([...copies].length).toBeGreaterThan(0);
    for (const m of meshes) { expect([...Array.from(m.p).slice(0, 3 * m.corners)].every(Number.isFinite)).toBe(true); for (let i = 0; i < m.triangles; i++) if (!materials[m.m[i]!]) broken('a triangle of nothing'); }
  });
  it('lists the waves under a boat as the old program did', () => {
    const rows = (t: string) => t.trim().split('\n').map(l => l.split(' ').map(Number)), old = rows(readFileSync(new URL('./sea.reference.txt', import.meta.url), 'utf8')), now = rows(wavesOf([7, 60000, 48, 1e9, 60, 3, 1.2, 80, 40]));
    expect(now.length).toBe(old.length); let far = 0; old.forEach((r, i) => r.forEach((x, k) => { far = Math.max(far, Math.abs(x - now[i]![k]!) / Math.max(1, Math.abs(x))); })); expect(far).toBeLessThan(1e-4);
  });
  it.each(['b-boat-sailing', 'b-stilt'])('raises %s with its sea', view => { expect(worksMaker.scene({ view }).meshes.reduce((a, m) => a + m.triangles, 0)).toBeGreaterThan(1000); });
}

export function checkBuildings(url: string): void {
  const files = import.meta.glob('./parts/buildings/*.test.ts');
  for (const name of casesInPart(Object.keys(built), files, url)) {
    const quick = ['bridge', 'slate', 'mill'].includes(name);
    it.runIf(process.env.BUILT === 'all' || quick)(`raises ${name} as its maker did`, () => {
      const { scene } = worksOf({ view: `b-${name}` as WorkId });
      expect(scene.mesh.reduce((a: number, m: { nt: number }) => a + m.nt, 0)).toBe(built[name]);
    });
  }
}
