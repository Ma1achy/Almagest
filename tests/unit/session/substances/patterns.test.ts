import { between } from '../../../../src/engine/simulate/matter/endless';
import type { StarAt } from '../../../../src/names/place/where';
import { expect, it, vi } from 'vitest';
import { addressKey } from '../../../../src/names/change/address';
import { UniverseChanges } from '../../../../src/names/change/updates';
import { buildSave, openSave, packSave } from '../../../../src/names/saving/write';
import { RECIPES } from '../../../../src/engine/simulate/matter/kinds';
import { layers } from '../../../../src/engine/simulate/matter/patterns';
import { facesFor } from '../../../../src/session/plug/faces';
import type { Visit } from '../../../../src/session/plug/contract';
import substances from '../../../../src/session/substances/plug';
import saving from '../../../../src/session/saving/plug';
import { savingFor } from '../../../../src/session/saving/registry';
import { HOME } from '../../../../src/universe/address/home';
import { NONE } from '../../../../src/universe/common';
import { sure } from '../../engine/sound/ask';

it('gives every material five independent layers and the reason for its pattern', () => {
  for (const [name, make] of Object.entries(RECIPES)) {
    const recipe = make();
    expect(recipe.reason, name).toBeTruthy();
    expect(recipe.design).toBe(name);
    expect(new Set(Object.values(recipe.layers)).size).toBe(layers.length);
    for (const layer of layers) {
      expect(recipe.layers[layer].spacingM, name).toBeGreaterThan(0);
      expect(recipe.layers[layer].changeM).toBeGreaterThan(0);
    }
  }
  const tiles = RECIPES['white tiles']().layers;
  expect(tiles.pieces.regularity).toBe(1);
  expect(tiles.stains.regularity).toBe(0);
  const a = RECIPES.soil(), b = RECIPES.shingle();
  const spacingM = (a.layers.pieces.spacingM + b.layers.pieces.spacingM) / 2;
  expect(between(a, b, .5)).toMatchObject({ layers: { pieces: { spacingM } } });
});

it('saves a dated pattern edit on the visited body and undoes it without changing the other layers', async () => {
  const universe = { seed: 7, how: NONE };
  const store = new UniverseChanges(universe);
  store.clock = () => 19n;
  const { plug, change } = savingFor(store, [saving, substances]);
  const take = facesFor([plug, substances], universe)(substances);
  const face = sure(await take('substances'));
  const star: StarAt = { seed: 101, at: [0,0,0], light: 1, age: 4.6, metals: 0, in: [2,1,2,0,4] };
  const body = { galaxy: HOME, star, body: 'A1' };
  const address = addressKey(body);
  const visit = { change: async (key, field, value) => {
    expect(key).toBe(address);
    return change(body, field, value);
  } } as Visit;
  const ask = (value: string) => substances.verbs[0]!.answer({ ...universe, visit, address, take, moment: 19n,
    flags: {}, args: ['set', 'shingle', 'pieces', 'spacingM', value] });
  const read = async (moment: bigint) => sure(sure(await face.of({ address, moment })).material('shingle'));
  const moved = vi.fn(), stop = face.moved!(moved);
  const before = await read(19n);
  expect(await ask('0')).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
  expect(await ask('0.11')).toMatchObject({ ok: true });
  expect(moved).toHaveBeenCalledWith([address]);
  expect(await read(18n)).toEqual(before);
  const after = await read(19n);
  expect(after.layers!.pieces.spacingM).toBe(.11);
  expect(after.piece.length).toBe(.11);
  const sheet = await substances.verbs[0]!.answer({ ...universe, visit, address, take, moment: 19n, flags: {}, args: ['sheet', 'all'] });
  expect(sheet).toMatchObject({ value: { panels: expect.arrayContaining([expect.objectContaining({
    label: 'shingle', row: expect.objectContaining({ layers: after.layers }),
  })]) } });
  expect(after.layers!.colour).toEqual(before.layers!.colour);
  expect(openSave(packSave(buildSave({ changes: store, moment: 19n })))?.save.changes)
    .toMatchObject([{ field: '@stuffs.shingle.pieces.spacingM', value: .11 }]);
  expect(store.undo()).toBe(true);
  expect(await read(19n)).toEqual(before);
  stop();
});
