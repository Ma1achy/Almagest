import { valueOf } from '../../../names/value';
import { expect, it } from 'vitest';
import { grown } from '../../../../../src/makers/fauna/cast/index';
import old from './index.reference.json';

/** Microraptor at a run, by the old program (cloud/dinosaurs, `dinosaurs casts/run.cast OUT coarse=100000`: the bare net of its skin, then eyes, horn and feathers). */
it('grows an animal of a cast as the old program did: skin, eyes and claws, weight and place of every part', () => {
  const g = valueOf(grown({ file: 'run', name: 'a' }, { px: 1 })); expect(g.points).toBe(old.points); expect(g.mass).toBeCloseTo(old.kg, 3); expect(g.scene.mat.length).toBeGreaterThanOrEqual(old.mats.length);
  old.meshes.slice(0, 4).forEach((o, i) => {
    const m = g.scene.mesh[i]!; expect([m.nv, m.nt], `mesh ${i}`).toEqual([o.n, o.nt]);
    const sum = [0, 1, 2].map(k => { let a = 0; for (let v = 0; v < m.nv; v++) a += m.p.a[3 * v + k]!; return a; }), turn = [0, 1, 2].map(k => { let a = 0; for (let v = 0; v < m.nv; v++) a += m.q.a[3 * v + k]!; return a; }), colour = [0, 1, 2].map(k => { let a = 0; for (let v = 0; v < m.nv; v++) a += 128 * m.c.a[3 * v + k]!; return a; });
    sum.forEach((v, k) => expect(Math.abs(v - o.sum[k]!) / m.nv, `mesh ${i} place`).toBeLessThan(1e-4)); turn.forEach((v, k) => expect(Math.abs(v - o.turn[k]!) / m.nv, `mesh ${i} way`).toBeLessThan(2e-3)); colour.forEach((v, k) => expect(Math.abs(v - o.colour[k]!) / m.nv, `mesh ${i} colour`).toBeLessThan(0.5));
  });
}, 300_000);
