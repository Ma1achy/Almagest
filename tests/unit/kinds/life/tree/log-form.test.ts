import { expect, it } from 'vitest';
import { TREES } from '../../../../../src/makers/life/flora/trees/all';
import { formOf } from '../../../../../src/engine/simulate/life/tree/form';

it('a log on the ground has a form without a crown', () => {
  const species = Object.keys(TREES)[0]!;
  const form = formOf({ species, stand: 0, g: 98, log: { r: 0.2, L: 3, id: 1, ground: [0, 0.1, 0.05] } } as Parameters<typeof formOf>[0]);
  expect(form.puts.every(p => !p)).toBe(true);
  expect([...form.sky].every(Number.isFinite)).toBe(true);
});
