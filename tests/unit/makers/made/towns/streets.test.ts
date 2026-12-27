/** Old streets beside their own program (cloud/architecture 3d05d7467, 25 December 2026): as many triangles in all, streets.json; STREETS=all tries every one. */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { recordOf, worksMaker, worksOf, type WorkId } from '../../../../../src/makers/made/works/index';

const old = JSON.parse(readFileSync(new URL('./streets.json', import.meta.url), 'utf8')) as Record<string, number>;
it.each(Object.keys(old).filter(n => process.env.STREETS === 'all' || n === 'canal'))('%s', name => {
  const id: WorkId = `a-${name}`, { scene } = worksOf({ view: id }), l = worksMaker.scene({ view: id });
  expect(scene.mesh.reduce((a: number, m: { nt: number }) => a + m.nt, 0)).toBe(old[name]);
  // 23 is water that lies at a level of its own (src/makers/craft/laid/built.wgsl).
  for (const m of l.materials) expect([0, 2, 3, 4, 20, 21, 22, 23]).toContain(m.kind);
  expect(l.meshes.every(m => m.triangles <= 20000)).toBe(true); expect(recordOf(id).high).toBeGreaterThan(0);
}, 300_000);
