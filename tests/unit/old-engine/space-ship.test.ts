import { describe, expect, it } from 'vitest';
import { onSite } from '../../../src/engine/scene';
import { HOME } from '../../../src/kinds/space-ship/form';
import { marsSpin, shipItem, spaceShip } from '../../../src/kinds/space-ship/index';
import { posed } from './pose';

const place = onSite(0, [0, 0, 0], 0).place;
describe('a space ship', () => {
  it('poses its turning cabins in the shader', () => {
    const item = shipItem(0, place, marsSpin()), all = item.pieces!;
    expect(posed(spaceShip, { ...item, pieces: all.slice(-1), groups: undefined }, 4, 1, 50, HOME)[0]!.length).toBeGreaterThan(0);
  });
});
