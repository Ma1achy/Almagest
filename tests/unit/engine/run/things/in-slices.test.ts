import { expect, it, vi } from 'vitest';
import { fieldsWith, groundOfCell } from '../../../../../src/engine/run/fields/near';
import { cellsRound, fieldSources, placeContext, placing, settingsOf, type NearGround, type Placed } from '../../../../../src/engine/run/things/place';
import { CELL, treesIn } from '../../../../../src/engine/simulate/life/tree/sown';
import { herb } from '../../../../../src/kinds/life/herb';
import { tree } from '../../../../../src/kinds/life/tree';
import { farWood } from '../../../../../src/kinds/life/forest-canopy';
import { STRANGE_WORLDS } from '../../../../../src/makers/cosmos/strange/catalogue';
import { datumOf } from '../../../../../src/makers/land/planet-sites/land/ground/datum';
import { reliefOf, sheet, sheetPlaces, world } from '../../../../../src/makers/land/planet-sites/land/ground/relief';
import type { LivingSheet } from '../../../../../src/makers/land/planet-sites/living/ground/relief';
import { plantsOn } from '../../../../../src/makers/land/planet-sites/living/of-body';
import { filmGround } from '../../simulate/life/film-ground';

const kinds = [tree, herb, farWood];

it('lands on a seeded sea world that grows a tall stand', () => {
  const { ground, world: { land } } = filmGround();
  expect(plantsOn(land.planet!).woods).toBe(true);
  const cell = { ...cellsRound(ground, CELL, 200)[0]!, layer: 0 };
  const fields = fieldsWith([tree], groundOfCell(land, ground.radiusM, cell));
  const context = placeContext(tree, cell, ground, fields, settingsOf(tree));
  expect([...treesIn(context, cell)].length).toBeGreaterThan(300);
  expect([...treesIn(context, cell, true, 24)].length).toBeGreaterThan(20);
});

it.each(['a round world', 'a fast-turning world'])('works out a place of a living ground of %s by itself, the same as in its whole rectangle', name => {
  const { ground: g } = filmGround(), { shape } = STRANGE_WORLDS.find(({ id }) => id === 'fast-spinner')!, datum = name === 'a round world' ? undefined : datumOf({ ...shape, meanRadiusM: g.radiusM }), w = world({ ...g.land!, datum }, g.radiusM);
  const cell = cellsRound(g, 130, 300)[0]!, [face, i, j] = cell.at, whole = sheet(w, face, cell.level, 64 * i, 64 * j, 65, 65), some = sheetPlaces(w, face, cell.level, 64 * i, 64 * j, 65, 65);
  for (const at of [4224, 0, 2000, 66, 2000]) {
    some.fill(at);
    for (const part of ['h', 'rubble', 'water'] as const) expect((some.sheet as LivingSheet)[part][at], part).toBe((whole as LivingSheet)[part][at]);
    expect(reliefOf(some.sheet)[at]).toBe(reliefOf(whole)[at]);
  }
  expect(some.sheet.h === reliefOf(some.sheet)).toBe(!datum);
  expect(some.sheet.h[1000]).toBe(0);
  expect(whole.h[1000]).not.toBe(0);
});

it('lets the worker go many times over a long cell, and places the same things', async () => {
  const { ground } = filmGround(), source = placing(kinds);
  let clock = 0;
  for (const [kind, layer] of [[farWood, 2], [tree, 2], [herb, 4]] as const) {
    const l = kind.place!.layers[layer]!, cell = { ...cellsRound(ground, l.cellM, l.reachM)[0]!, layer };
    const ask = { kind: kind.id, whole: true, cell, ground: { ...ground, eyeM: [0, 0, 0] } as NearGround, settings: settingsOf(kind, { amount: 1 }), on: fieldSources(kind, kinds) };
    const now = vi.spyOn(performance, 'now').mockImplementation(() => clock += 1000);
    const work = source.jobs!.cell!.steps!(ask);
    let rests = 0, step = await work.next();
    for (; !step.done; step = await work.next()) rests++;
    now.mockRestore();
    const items = (step.value as Placed).items;
    expect(rests, kind.id).toBeGreaterThan(8);
    expect(items.length, kind.id).toBeGreaterThan(0);
    expect(JSON.stringify(items), kind.id).toBe(JSON.stringify((source.jobs!.cell!.run(ask) as Placed).items));
  }
});
