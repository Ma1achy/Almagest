import { expect, it } from 'vitest';
import { grownAt } from '../../../../../../src/makers/life/flora/sites/all';
import { WANTS } from '../../../../../../src/makers/life/flora/herbs/wants';

it('draws far grass wider for the plants it stands for, and no higher than near', () => {
  const place = grownAt('l-meadow')!, box = [-6, 20, 6, 32] as const;
  let grasses = 0;
  for (const [q, id] of place.herbs.entries()) {
    const [near, , far] = [0, 1, 2].map(band => [...place.plants(q, band, ...box)]);
    if (WANTS[id]!.n < 1.2 || near!.length < 100 || far!.length < 20) continue;
    const mean = (all: typeof near, of: (s: NonNullable<typeof near>[number]) => number) => all!.reduce((sum, s) => sum + of(s), 0) / all!.length;
    grasses++;
    expect(mean(far, s => s.size) / mean(near, s => s.size), id).toBeCloseTo(1, 0.5);
    const cover = far!.length * mean(far, s => s.wide ?? 1) / near!.length;
    expect(cover, `cover of ${id}`).toBeGreaterThan(0.7);
    expect(cover, `cover of ${id}`).toBeLessThan(1.4);
  }
  expect(grasses).toBeGreaterThan(1);
});
