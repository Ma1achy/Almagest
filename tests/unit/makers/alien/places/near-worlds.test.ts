import { expect, it } from 'vitest';
import { animalsOf } from '../../../../../src/makers/alien/life/animals';
import { WORLDS, people } from '../../../../../src/makers/alien/earth-cousins/worlds';
import { alienScene } from '../../../../../src/makers/alien/places/index';
import '../../../../../src/makers/flora/trees/all';
import old from './near-worlds.reference.json';

/** Written by the old programs (cloud/earth-cousins): who lives on each of the six worlds near to Earth, and the grazers of one view with every word of theirs. */
const near = (a: unknown, b: unknown): boolean => typeof a === 'number' ? Math.abs(a - (b as number)) < 1e-6 * Math.max(1, Math.abs(a)) : Array.isArray(a) ? a.length === (b as unknown[]).length && a.every((x, i) => near(x, (b as unknown[])[i])) : typeof a === 'object' && a ? near(Object.entries(a), Object.entries(b as object)) : a === b;
it.each(Object.values(WORLDS).map(w => [w.name, w] as const))('has on %s the plants and animals of before', (name, w) => {
  const p = people(w), was = (old.worlds as unknown as Record<string, Record<string, unknown>>)[name]!, now: Record<string, unknown> = { trees: p.trees, bushes: p.bushes, herbs: p.herbs, much: p.much, herd: p.herd.map(c => [c.name, c.sort, c.mass, c.body.h ?? 0]), flyers: p.flyers.map(c => c.name) };
  for (const k of Object.keys(now)) expect(near(was[k], now[k]), k).toBe(true);
});
it('puts the stems and the grazers of goldlea where they stood', () => {
  const { scene } = alienScene({ id: 'goldlea', cam: 'eye' }), a = animalsOf(scene); expect(scene.trees.reduce((s, t) => s + t.stems.length, 0)).toBe(old.goldlea.stems); expect(a.length).toBe(old.goldlea.beasts.length);
  old.goldlea.beasts.forEach((l, i) => { const o = l.trim().split(/\s+/), n = a[i]!.being.cousin!.line.trim().split(/\s+/); expect(Math.hypot(a[i]!.m[3]! - +o[2]!, a[i]!.m[7]! - +o[3]!), `grazer ${i}`).toBeLessThan(1e-3); expect(n.filter((_, k) => k !== 2 && k !== 3)).toEqual(o.filter((_, k) => k !== 2 && k !== 3)); });
}, 600_000);
