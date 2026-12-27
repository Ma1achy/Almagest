import { afterEach, expect, it } from 'vitest';
import { animalsOf } from '../../../../../src/makers/alien/life/animals';
import { alienScene, type AnimalPlace } from '../../../../../src/makers/alien/places/index';
import { planOf, standing } from '../../../../../src/makers/fauna/plans/words';
import old from './design.reference.json';

/** Written by the old programs (cloud/aliens-2, cloud/aliens-vesper): of each animal of a place its design, all numbers of its plan, sums of where its limbs' stations are, how many, seed of its coat, wet, dust, and its matrix; lamps; the camera. */
// A gorge takes a minute, then as now: let the runner hear from it between two tests, or it gives up.
afterEach(() => new Promise<void>(r => { setTimeout(r); }));
const sum = (o: unknown): number => typeof o === 'number' ? Math.abs(o) : o && typeof o === 'object' ? Object.values(o).reduce((a: number, v) => a + sum(v), 0) : 0;
it.each(Object.entries(old as unknown as Record<string, { animals: (readonly [string, ...number[]])[]; lamps: number; view: readonly number[] }>))('%s: who is there, where and how it stands', (id, was) => {
  const { scene, view } = alienScene({ id: id as AnimalPlace }), l = animalsOf(scene);
  expect(l.map(a => a.being.design)).toEqual(was.animals.map(a => a[0])); expect(scene.lamps.length).toBe(was.lamps);
  l.forEach(({ being: b, m }, i) => {
    const P = planOf(b), L = standing(b, P), now = [sum(P), ...[0, 1, 2].map(k => L.reduce((a, x) => a + x.st.reduce((s, q) => s + q.p[k]!, 0), 0)), L.reduce((a, x) => a + x.st.length, 0), b.coatSeed ?? b.seed ?? 1, b.wet ?? 0, b.dust ?? 0, ...m];
    // The shade was drawn while the dabble was still a first idea; here its finished body stands on the same spots.
    now.forEach((v, k) => { if (id === 'shade' && b.design === 'dabble' && k < 5) return; const w = was.animals[i]![k + 1] as number; expect(Math.abs(v - w), `animal ${i}, number ${k}: ${v}, then ${w}`).toBeLessThan(1e-5 * (1 + Math.abs(w))); });
  });
  [...view.eye, ...view.look, view.fov].forEach((v, k) => expect(Math.abs(v - was.view[k]!), `camera ${k}`).toBeLessThan(1e-6 * (1 + Math.abs(v))));
}, 300_000);
