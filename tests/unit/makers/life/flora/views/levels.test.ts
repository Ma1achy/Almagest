import { afterEach, expect, it } from 'vitest';
import { Scene } from '../../../../../../src/makers/life/flora/growth/kit';
import { FORMS, OFF_M, made, simplified, THIN } from '../../../../../../src/makers/life/flora/herbs/slots';
import { ready, tree } from '../../../../../../src/makers/life/flora/growth/tree';
import { TREES } from '../../../../../../src/makers/life/flora/trees/all';
import { alone, measure, type Measured } from './measure';
import old from './forms.reference.json';

const HELD = 0.02;
function held(near: Measured, far: Measured, what: string, solid = false): void {
  if (!solid) expect(Math.abs(far.areaM2 / near.areaM2 - 1), `cover of ${what}`).toBeLessThan(HELD);
  near.refl.forEach((r, c) => expect(Math.abs(far.refl[c]! / r - 1), `colour ${c} of ${what}`).toBeLessThan(HELD));
}
const herbs = [...new Set(Object.keys(old.herbs).map(k => k.split('/')[0]!))], trees = Object.keys(old.trees);

afterEach(() => new Promise<void>(done => { setImmediate(done); }));
it.each(herbs.map((name, i) => [name, i % FORMS] as const))('%s covers as much, in the same colours, at every level', (name, form) => {
  const drawn = ({ mesh, paints }: ReturnType<typeof made>) => measure(alone(mesh, paints.paints), 0);
  const near = drawn(made(name, form, 1));
  held(near, drawn(made(name, form, THIN)), `thinned ${THIN} times`);
  for (const offM of OFF_M) held(near, drawn(simplified(name, form, offM)), `${offM} m off`);
}, 60_000);

const young = { age: 0.3, seed: 40, crowd: 0.4 };
it.each(trees)('%s covers as much, in the same colours, at every level', name => {
  const [near, ...far] = [0, 1, 2, 3].map(level => {
    const sc = new Scene(), k = ready(sc, TREES[name]!, {}), t = tree(k, young, level), mat = sc.mat.map((m, i) => i === k.bark ? sc.mat[k.plain]! : m);
    return measure({ mesh: sc.mesh, mat, obj: sc.obj.map(o => o.map(p => ({ ...p, mesh: p.mesh }))) }, t.obj);
  });
  far.forEach((f, i) => held(near!, f, `level ${i + 1}`, TREES[name]!.form === 'column'));
}, 60_000);
