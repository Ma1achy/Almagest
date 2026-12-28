import { expect, it, vi } from 'vitest';
import type { FormKey } from '../../../src/engine/simulate/life/tree/form';

const grown: FormKey[] = [];
vi.mock('../../../src/engine/simulate/life/tree/form', async load => {
  const form = await load<typeof import('../../../src/engine/simulate/life/tree/form')>();
  return { ...form, formOf: (k: FormKey) => { grown.push(k); return form.formOf(k); } };
});

const { cellsRound, placing, settingsOf } = await import('../../../src/engine/run/things/place');
const { filmGround } = await import('../engine/simulate/life/film-ground');
const { tree } = await import('../../../src/kinds/life/tree');
const { farWood } = await import('../../../src/kinds/life/forest-canopy');
const { herb } = await import('../../../src/kinds/life/herb');
const { worldFor } = await import('../../../src/engine/run/fields/near');
const { growthOf } = await import('../../../src/makers/life/flora/sites/grown');
const { whyAt } = await import('../../../src/makers/life/flora/sites/why.dev');
const { faceOf } = await import('../../../src/core/math/cube');

const { ground } = filmGround(), kinds = [tree, farWood, herb], source = placing(kinds);
const growth = growthOf(worldFor(ground.land!, ground.radiusM).living!), f = faceOf(ground.eyeM), [x, y] = growth.causes.onFace(f.face, f.u, f.v);

it('grows no tree to place one, living or dead', () => {
  let trees = 0, dead = 0;
  for (const kind of kinds) for (const [layer, l] of kind.place!.layers.entries()) {
    const cell = cellsRound(ground, l.cellM, l.reachM)[0];
    if (!cell || l.applies && !l.applies(ground.land)) continue;
    const { items } = source.jobs!.cell!.run({ kind: kind.id, whole: true, cell: { ...cell, layer }, ground: { ...ground, eyeM: [0, 0, 0] }, settings: settingsOf(kind), on: kinds.map(k => k.id) }) as { items: { data: { form?: FormKey } }[] };
    for (const { data: { form } } of items) if (form && !form.log) { trees++; if (form.as?.snag) dead++; }
  }
  expect(trees).toBeGreaterThan(50);
  expect(dead).toBeGreaterThan(0);
  expect(grown.filter(k => !k.log)).toEqual([]);
}, 120000);

it('says of a place what each plant lacks there, by the laws that sow it', () => {
  const stems = growth.stand(f.face).in(x - 60, y - 60, x + 60, y + 60).filter(s => !s.bush);
  expect(stems.length).toBeGreaterThan(20);
  for (const s of stems.slice(0, 40)) {
    const why = whyAt(growth, f.face, s.x, s.y), own = why.trees.find(t => t.name === s.S.name)!;
    expect(why.under[0]).toMatchObject({ name: s.S.name, footM: 0 });
    for (const need of ['warmth', 'water', 'slope', 'soil', 'dry ground'] as const) expect(own.needs[need], `${s.S.name} ${need}`).toBeGreaterThan(0);
  }
  const why = whyAt(growth, f.face, x, y);
  for (const all of [why.trees, why.plants]) {
    expect(all.length).toBeGreaterThan(20);
    for (const r of all) { expect(r.needs[r.least]).toBe(Math.min(...Object.values(r.needs))); expect(r.all).toBeLessThanOrEqual(r.needs[r.least]!); }
  }
  expect(new Set(why.trees.map(t => t.least)).size).toBeGreaterThan(1);
  console.log(JSON.stringify({ ...why, trees: why.trees.slice(0, 3), plants: why.plants.slice(0, 2) }));
}, 120000);
