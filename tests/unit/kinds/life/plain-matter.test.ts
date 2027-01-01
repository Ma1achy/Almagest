import { expect, it } from 'vitest';
import { drawnCode } from '../../../../src/kinds/shared/registry/drawn';
import { sourceOfKind } from '../../../../src/kinds/shared/registry/world';
import { matterOf, matterIn } from '../../../../src/engine/simulate/life/tree/record';
import { TREES } from '../../../../src/makers/life/flora/trees/all';
import { PLANT, type PlantId } from '../../../../src/makers/life/flora/herbs/records';
import { herb } from '../../../../src/kinds/life/herb/world';

it('plants draw without the rocks, and no plant is made of one', async () => {
  for (const id of ['tree', 'herb', 'fern', 'far-wood', 'beech-wood']) {
    const code = await drawnCode({ id, source: sourceOfKind(id)! });
    expect(code.ok && /\bfn mat_(crystal|layered)\b/.test(code.value), id).toBe(false);
    expect(code.ok, id).toBe(true);
  }
  const rows = [...Object.keys(TREES).flatMap(id => Object.values(matterOf(id))), ...Object.values(matterIn({ species: 'oak', weathered: {} }))];
  for (const { family } of rows) expect(family).toBe(0);
  for (const plant of Object.keys(PLANT) as PlantId[]) {
    const row = herb.fixed({ plant, reachM: 1, seenM: 1, fromM: 0, endsM: 0 }) as unknown as Record<string, { family: number }>;
    for (const slot of ['a', 'b', 'c', 'd', 'a2', 'b2', 'c2', 'd2']) expect(row[slot]!.family, plant).toBe(0);
  }
});
