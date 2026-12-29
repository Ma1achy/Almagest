import { afterEach, expect, it } from 'vitest';
import { REEF_VIEWS } from '../../../src/reef/places';
import { VIEWS } from '../../../src/reef/old/views.ts';
import { type Known, reefLaid, reefView, shapeKey, shapesIn } from '../../../src/reef/reef';
import known from '../../../src/reef/shapes.json';
import old from './reefs.old.json';

/** Written by the old program (cloud/reef-life 38752a019): of each kind alone its meshes, triangles, sum of all corners; of each place its things, the triangles that stand there, sums of their places and sizes. */
const O = old as unknown as { ones: Record<string, readonly [meshes: number, triangles: number, corners: number]>; places: Record<string, readonly [things: number, standing: number, places: readonly number[], sizes: number]> };
/** By how much the places of all fish of a view together may differ, m. */
const LOOSE: Readonly<Record<string, number>> = { 'fish-school': 250 };
afterEach(() => new Promise<void>(r => { setTimeout(r); }));
it('has every kind and place', () => { expect(Object.keys(VIEWS).filter(k => k.startsWith('one-')).sort()).toEqual(Object.keys(O.ones).sort()); for (const v of REEF_VIEWS) expect(O.places[v], v).toBeDefined(); });
it.each(Object.entries(O.ones))('%s grows as in the old program', (name, [meshes, triangles, corners]) => {
  const s = VIEWS[name]!().scene; let nt = 0, c = 0; for (const m of s.mesh) { nt += m.nt; for (let i = 0; i < 3 * m.nv; i++) c += Math.abs(m.p.a[i]!); }
  expect([s.mesh.length, nt]).toEqual([meshes, triangles]); expect(Math.abs(c / corners - 1)).toBeLessThan(1e-6);
}, 120_000);
it.each(Object.entries(O.places))('%s stands as in the old program', (name, [things, standing, places, sizes]) => {
  const [view, t] = name.split(' ') as [typeof REEF_VIEWS[number], string?], { scene: s } = reefView(view, Number(t ?? 0)), own = shapesIn(s), K = (known as unknown as Known).shapes, at = [0, 0, 0]; let n = 0, all = 0, size = 0;
  const of = s.obj.map((o, i) => { const q = own.get(i), k = q && K[shapeKey(q.ask)]; if (q && !t) expect(k, shapeKey(q.ask)).toBeDefined(); return k ? k[3] : o.reduce((a, p) => a + s.mesh[p.mesh!]!.nt, 0); });
  s.copies((o, m) => { n++; all += of[o]!; [3, 7, 11].forEach((k, i) => { at[i]! += m[k]!; }); size += Math.hypot(m[0]!, m[4]!, m[8]!); });
  // Fish found their places by minutes of keeping clear of one another: a last digit of the reckoning moves a school by half a fish (measured: 0.27 m in the middle after 16 s). All else stands to the last digit, seen one by one.
  const f = LOOSE[view] ?? 0; expect(n).toBe(things); if (!t) expect(Math.abs(all / standing - 1)).toBeLessThanOrEqual(f ? 0.02 : 0); places.forEach((p, i) => expect(Math.abs(at[i]! - p)).toBeLessThan(1e-6 * Math.abs(p) + 1e-3 + f)); expect(Math.abs(size / sizes - 1)).toBeLessThan(1e-6);
  if (!t) { const l = reefLaid(view); expect(l.length).toBeGreaterThan(10); for (const { laid: x } of l) expect(x.shape.mats.length).toBeGreaterThan(0); }
}, 300_000);
