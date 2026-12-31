import { expect, it } from 'vitest';
import { compareShoots } from '../../../../../src/engine/simulate/surface/bunches';
import { measuredM } from '../../../../../src/engine/simulate/surface/measure';
import { library } from '../../../../../src/kinds/life/herb/library';
import { PLANT } from '../../../../../src/makers/life/flora/herbs/records';

it('stands for a plant by the outlines of its largest leaves, a few dozen triangles near its shape', () => {
  for (const id of ['heliconia', 'ginger', 'fern', 'begonia', 'philodendron', 'fescue', 'meadow'] as const) {
    const few = library(id, 8, 72), error = measuredM(compareShoots(library(id, 1), few, true), true);
    expect(few.index.length / 3, id).toBeLessThanOrEqual(72);
    expect(few.index.length / 3, id).toBeGreaterThan(8);
    expect(error, `${id} ${error.toFixed(3)} of ${PLANT[id].reach.toFixed(2)}`).toBeLessThan(0.25 * PLANT[id].reach);
  }
});
