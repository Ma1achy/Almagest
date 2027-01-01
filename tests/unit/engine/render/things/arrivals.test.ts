import { expect, it } from 'vitest';
import { Arrivals, easedErrorPx } from '../../../../../src/engine/render/things/arrivals';

it('shows at once what a form begins with, and lets each later level in over 0.4 s, one after another', () => {
  const arrivals = new Arrivals();
  expect(arrivals.ripe(0, [0, 1], 5)).toEqual([1, 1]);
  expect(arrivals.moving).toBe(false);
  const seen: number[][] = [];
  for (let i = 0; i <= 60; i++) { arrivals.begin(); seen.push(arrivals.ripe(0, [0, 1, 2, 3], 6 + i / 60)); if (i === 20) expect(arrivals.moving).toBe(true); }
  expect(arrivals.moving).toBe(false);
  expect(seen[0]![3]).toBe(0);
  expect(seen.at(-1)).toEqual([1, 1, 1, 1]);
  for (let i = 1; i < seen.length; i++) {
    expect(seen[i]!.filter(x => x > 0 && x < 1).length).toBeLessThan(2);
    for (let l = 0; l < 4; l++) expect(seen[i]![l]! - seen[i - 1]![l]!).toBeLessThan(0.05);
  }
});

it('lets the allowed error go without a jump, and never holds a picture that is far too fine', () => {
  let shown = easedErrorPx(undefined, 1, 0), steps = 0;
  expect(shown).toBe(1);
  while (shown < 1.9) { const next = easedErrorPx(shown, 1.9, 1 / 60); expect(next / shown).toBeLessThan(1.05); shown = next; steps++; }
  expect(steps).toBeGreaterThan(7);
  expect(easedErrorPx(1, 16, 1 / 60)).toBe(8);
});
