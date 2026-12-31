import { expect, it } from 'vitest';
import { grownOver } from '../../../../../src/makers/life/flora/bark';
import { TREES } from '../../../../../src/makers/life/flora/trees/all';

const mean = (all: readonly number[]) => all.reduce((a, b) => a + b, 0) / all.length;
const seen = (id: string, z: number, up: number) => {
  const { moss = 0, lichen = 0 } = TREES[id]!.bark;
  const all = Array.from({ length: 400 }, (_, i) => grownOver([i % 20 * 0.21, Math.floor(i / 20) * 0.23, z], up, moss, lichen, 41));
  return { moss: mean(all.map(s => s.moss)), pale: mean(all.map(s => s.crust * (1 - s.moss))) };
};

it('lays moss on the back of a root and little on a hanging twig, and no pale crust on either where the bark bears none', () => {
  for (const id of ['kapok', 'mahogany', 'beech']) {
    const root = seen(id, 0.02, 1), twig = seen(id, 12, -0.6);
    expect(root.moss, id).toBeGreaterThan(twig.moss + 0.3);
    expect(twig.moss, id).toBeLessThan(0.05);
  }
  expect(seen('kapok', 0.02, 1).pale).toBeLessThan(0.06);
});
