import { expect, it } from 'vitest';
import { treeLevels } from '../../../../../src/kinds/life/tree/levels';
import type { Made } from '../../../../../src/makers/shared/records/things';

it('gives a page its own trunk, so that the leaves made after it still have one to stand on', () => {
  const form = { species: 'birch', stand: 3, g: 10 }, send = (made: Made) => structuredClone(made, { transfer: [made.words.buffer, made.index.buffer] });
  for (const level of [4, 5]) {
    const { [`wood${level}`]: wood, [`leaves${level}`]: leaves } = treeLevels.jobs as Record<string, { run(form: object): Made }>;
    expect(send(wood!.run(form)).words.length).toBeGreaterThan(0);
    expect(leaves!.run(form).words.length).toBeGreaterThan(0);
  }
});
