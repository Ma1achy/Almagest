import { casesInPart } from '../../../cases';
import { expect, it } from 'vitest';
import { recordOf, worksMaker, worksOf, type WorkId } from '../../../../../../src/makers/built/towns/scenes/index';

// source: cloud/architecture 3d05d7467, 25 December 2026.
import streets from './streets.json';
const old: Record<string, number> = streets;

export function checkStreets(url: string): void {
  const files = import.meta.glob('./parts/streets/**/*.test.ts');
  for (const name of casesInPart(Object.keys(old), files, url)) {
    it.runIf(process.env.STREETS === 'all' || name === 'canal')(name, () => {
      const id: WorkId = `a-${name}`, { scene } = worksOf({ view: id }), l = worksMaker.scene({ view: id });
      expect(scene.mesh.reduce((a: number, m: { nt: number }) => a + m.nt, 0)).toBe(old[name]);
      for (const m of l.materials) expect([0, 2, 3, 4, 20, 21, 22, 23]).toContain(m.kind);
      expect(l.meshes.every(m => m.triangles <= 20000)).toBe(true); expect(recordOf(id).high).toBeGreaterThan(0);
    });
  }
}
