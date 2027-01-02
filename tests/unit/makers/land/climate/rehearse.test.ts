import { expect, it, vi } from 'vitest';
import { rehearseGround } from '../../../../../src/makers/land/planet-sites/living/rehearse';
import { towerOf } from '../../../../../src/makers/land/climate/tower';
import { gridOf } from '../../../../../src/makers/land/climate/grid';
import { MONTHS } from '../../../../../src/makers/land/climate';

it('prepares the coarse and fine solve in pieces without touching the shared scratch or returning a map', () => {
  const shared = [4, 8].flatMap(n => [vi.spyOn(towerOf(n), 'run'), vi.spyOn(gridOf(n), 'blur')]);
  try {
    const work = rehearseGround();
    let parts = 0;
    let step = work.next();
    while (!step.done) { parts++; step = work.next(); }
    expect(parts).toBeGreaterThanOrEqual(6 * MONTHS);
    expect(step.value).toEqual({});
    for (const spy of shared) expect(spy).not.toHaveBeenCalled();
  } finally {
    for (const spy of shared) spy.mockRestore();
  }
});
