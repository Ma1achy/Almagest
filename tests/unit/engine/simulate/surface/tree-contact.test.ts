import { expect, it, vi } from 'vitest';
import { fieldsWith, groundOfCell } from '../../../../../src/engine/run/fields/near';
import { cellsRound, placeContext, settingsOf } from '../../../../../src/engine/run/things/place';
import { tree } from '../../../../../src/kinds/life/tree/world';
import { Ground } from '../../../../../src/makers/life/flora/sites/grown';
import { landing } from './scan';

it('places the same solid trees and logs without preparing or sampling canopy shade', () => {
  const { ground } = landing(), layer = 2, band = tree.place!.layers[layer]!;
  const cell = { ...cellsRound(ground, band.cellM, 60 + band.cellM)[0]!, layer };
  const fields = fieldsWith([tree], groundOfCell(ground.land, ground.radiusM, cell));
  const context = { ...placeContext(tree, cell, ground, fields, settingsOf(tree)), whole: true };
  const shade = vi.spyOn(Ground.prototype, 'open').mockReturnValue(0.25), ready = vi.spyOn(Ground.prototype, 'ready');
  try {
    const solid = [...tree.place!.items({ ...context, forContact: true }, cell)];
    expect(solid.length).toBeGreaterThan(0);
    expect(shade).not.toHaveBeenCalled();
    expect(ready.mock.calls.some(([, options]) => options?.shade)).toBe(false);
    const drawn = [...tree.place!.items(context, cell)];
    expect(shade).toHaveBeenCalled();
    expect(ready.mock.calls.some(([, options]) => options?.shade)).toBe(true);
    expect(solid).toEqual(drawn.map(({ data: { open: _, ...data }, ...item }) => ({ ...item, data })));
  } finally {
    shade.mockRestore();
    ready.mockRestore();
  }
});
