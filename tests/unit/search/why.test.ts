import { expect, it, vi } from 'vitest';
import type { FormKey } from '../../../src/engine/simulate/life/tree/form';
import type { AnyKind, Cell } from '../../../src/engine/run/things/kind';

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
const { faceOf } = await import('../../../src/core/math/geometry/cube');

const { ground } = filmGround(), kinds = [tree, farWood, herb], source = placing(kinds);
const growth = growthOf(worldFor(ground.land!, ground.radiusM).living!), f = faceOf(ground.eyeM), [x, y] = growth.causes.onFace(f.face, f.u, f.v);

it('grows no tree to place one, living or dead', () => {
  const layers = kinds.flatMap(kind => kind.place!.layers.flatMap((spec, layer) =>
    spec.applies && !spec.applies(ground.land) ? [] : [{ kind, cells: cellsRound(ground, spec.cellM, spec.reachM).map(cell => ({ ...cell, layer })) }]));
  const formsAt = (kind: AnyKind, cell: Cell) => {
    const { items } = source.jobs!.cell!.run({ kind: kind.id, whole: true, cell, ground: { ...ground, eyeM: [0, 0, 0] }, settings: settingsOf(kind), on: kinds.map(k => k.id) }) as { items: { data: { form?: FormKey } }[] };
    return items.flatMap(({ data: { form } }) => form && !form.log ? [form] : []);
  };
  const nearest = layers.flatMap(({ kind, cells: [cell] }) => cell ? formsAt(kind, cell) : []);
  expect(nearest.length).toBeGreaterThan(50);
  const snag = (form: FormKey) => !!form.as?.snag;
  const dead = nearest.some(snag) || layers.some(({ kind, cells }) => kind === tree && cells.slice(1).some(cell => formsAt(kind, cell).some(snag)));
  expect(dead, 'A tree cell within reach must contain a standing dead tree').toBe(true);
  expect(grown.filter(k => !k.log)).toEqual([]);
});

it('says of a place what each plant lacks there, by the laws that sow it', () => {
  const stems = growth.stand(f.face).in(x - 60, y - 60, x + 60, y + 60).filter(s => !s.bush);
  expect(stems.length).toBeGreaterThan(20);
  for (const s of stems.slice(0, 40)) {
    const why = whyAt(growth, f.face, s.x, s.y), own = why.trees.find(t => t.name === s.S.name)!;
    expect(why.under[0]).toMatchObject({ name: s.S.name, footM: 0 });
    for (const need of ['warmth', 'water', 'slope', 'soil', 'dry ground'] as const) expect(own.needs[need], `${s.S.name} ${need}`).toBeGreaterThan(0);
  }
  const why = whyAt(growth, f.face, x, y);
  const stem = stems[0]!;
  const beneath = whyAt(growth, f.face, stem.x, stem.y);
  for (const at of [why, beneath]) for (const all of [at.trees, at.plants]) {
    expect(all.length).toBeGreaterThan(20);
    for (const r of all) {
      const shares = Object.values(r.needs);
      expect(r.needs[r.least]).toBe(Math.min(...shares));
      expect(r.all).toBeLessThanOrEqual(r.needs[r.least]!);
      expect(r.all).toBeCloseTo(shares.reduce((product, share) => product * share, 1), 12);
    }
  }
  expect(new Set(beneath.trees.map(t => t.least)).size).toBeGreaterThan(1);
  console.log(JSON.stringify({ ...why, trees: why.trees.slice(0, 3), plants: why.plants.slice(0, 2) }));
});
