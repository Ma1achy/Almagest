import { expect, it } from 'vitest';
import { formOf, leaves } from '../../../../../src/engine/simulate/life/tree/form';
import { tree } from '../../../../../src/kinds/life/tree/index';
import { CORNER } from '../../../../../src/makers/life/flora/pack';

it('keeps a curved midrib where even a half blade chord misses the leaf by more than the near error', () => {
  const form = { species: 'banana', stand: 1, g: 10, as: { age: .12, seed: 42, crowd: 0 } };
  const { shoots } = formOf(form);
  const spans: number[] = [];
  for (const [level, spec] of tree.levels.entries()) {
    if (!spec.more?.[0]?.needs) continue;
    const { words } = leaves(form, level);
    const positions = new Float32Array(words.buffer);
    const most = words[0]!, lists = words[2]!, corners = words[3]!;
    for (const [variant, shoot] of shoots.entries()) {
      const lengthM = shoot.leaf.L * shoot.leaves[0]!.k;
      let spanM = 0;
      for (let i = 0; i < most; i++) {
        const first = lists + variant * most;
        const a = corners + CORNER * words[first + i]!;
        if ((words[a + 4]! & 255) !== 0) continue;
        const b = corners + CORNER * words[first + i - i % 3 + (i + 1) % 3]!;
        const edgeM = Math.hypot(...[0, 1, 2].map(k => positions[a + k]! - positions[b + k]!));
        spanM = Math.max(spanM, edgeM);
      }
      spans.push(spanM / lengthM);
    }
  }
  expect(Math.min(...spans)).toBeGreaterThan(0);
  expect(Math.max(...spans)).toBeLessThan(.5);
});
