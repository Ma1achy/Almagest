import { expect, it } from 'vitest';
import { Arrivals } from '../../../../../src/engine/render/things/arrivals';
import { ARRIVES_S, easedErrorPx, isUnderWay, Passing } from '../../../../../src/engine/run/level/passing';
import { outdone } from '../../../../../src/engine/render/things/levels';

const own = (...levels: number[]) => levels.map(level => ({ level, needs: ['mesh' + level] }));

it('shows at once what a form begins with, and lets each later level in over 0.4 s, one after another', () => {
  const arrivals = new Arrivals(), clock = new Passing(5);
  expect(arrivals.ripe(0, own(0, 1), clock)).toEqual([1, 1]);
  expect(isUnderWay(clock)).toBe(false);
  const seen: number[][] = [];
  for (let i = 0; i <= 60; i++) { seen.push(arrivals.ripe(0, own(0, 1, 2, 3), clock.frame(6 + i / 60))); expect(isUnderWay(clock), `frame ${i}`).toBe(seen[i]!.some(share => share < 1)); }
  expect(seen[0]![3]).toBe(0);
  expect(seen.at(-1)).toEqual([1, 1, 1, 1]);
  for (let i = 1; i < seen.length; i++) {
    expect(seen[i]!.filter(x => x > 0 && x < 1).length).toBeLessThan(2);
    for (let l = 0; l < 4; l++) expect(seen[i]![l]! - seen[i - 1]![l]!).toBeLessThan(0.05);
  }
});

it('lets the allowed error go without a jump, and never holds a picture that is far too fine', () => {
  let shown = easedErrorPx(new Passing(), undefined, 1, undefined), steps = 0;
  expect(shown).toBe(1);
  while (shown < 1.9) { const next = easedErrorPx(new Passing(1 / 60), shown, 1.9, 0); expect(next / shown).toBeLessThan(1.05); shown = next; steps++; }
  expect(steps).toBeGreaterThan(7);
  expect(easedErrorPx(new Passing(1 / 60), 1, 16, 0)).toBe(8);
});

// source: kinds/life/tree/levels.ts, the marks of a tree need nothing and its four steps of sprays are one job, 'grown'
it('lets all levels of one job in together, whole after one arrival', () => {
  const arrivals = new Arrivals(), clock = new Passing(0), marks = [0, 1].map(level => ({ level, needs: [] })), sprays = [2, 3, 4, 5].map(level => ({ level, needs: ['grown'] })), mesh = { level: 6, needs: ['grown', 'mesh'] };
  const at = (share: number) => arrivals.ripe(0, [...marks, ...sprays, mesh], clock.frame(1 + share * ARRIVES_S));
  expect(arrivals.ripe(0, marks, clock)).toEqual([1, 1]);
  const half = [0, 0.2, 0.4, 0.5].map(at).at(-1)!;
  expect(half.slice(0, 2)).toEqual([1, 1]);
  for (const share of half.slice(2, 6)) expect(share).toBeCloseTo(0.5, 6);
  expect(half[6]).toBe(0);
  expect([0.7, 0.9, 1.001].map(at).at(-1)!.slice(0, 6)).toEqual([1, 1, 1, 1, 1, 1]);
});

it('keeps the marks of a tree until what has grown is here, and its sprays until a mesh is', () => {
  const mark = { errorM: 0.4, stands: true as const, needs: [] }, spray = { errorM: 0.4, stands: true as const, needs: ['grown'] }, mesh = { errorM: 0.4, needs: ['grown', 'mesh'] };
  expect(outdone(mark, [])).toBe(false);
  expect(outdone(mark, [spray])).toBe(true);
  expect(outdone(spray, [spray])).toBe(false);
  expect(outdone(spray, [spray], true)).toBe(false);
  expect(outdone(spray, [mesh])).toBe(true);
});
