import { expect, it } from 'vitest';
import { Closing, soon } from '../../../src/engine/ahead';
import { inPixels } from '../../../src/engine/choose';
import { greyBall, template } from '../../../src/kinds/template/index';

const ball = greyBall(1), off = (d: number) => inPixels(d, 1000, 1);
it('asks for the next level in the time that it takes, and not for a thing that goes away or stands', () => {
  // The finest of a ball of 1 m is off by 0.6 mm, the one before by 9 mm: wanted at 9 m.
  expect(soon(template, ball, 20, 0, off)).toEqual([]); expect(soon(template, ball, 20, -5, off)).toEqual([]);
  const at = Array.from({ length: 200 }, (_, i) => 20 - 0.05 * i).find(d => soon(template, ball, d, 10, off).length)!;
  // It says 20 ms: with half a second for luck that is 0.53 s, 5.3 m at this speed.
  expect(at - 5.3).toBeGreaterThan(8.9); expect(at - 5.3).toBeLessThan(9.3); expect(soon(template, ball, at, 10, off)).toEqual(['fine']);
  expect(soon(template, ball, 2, 10, off)).toEqual([]);
});
it('takes the speed from one picture to the next, and forgets it over a pause', () => {
  const c = new Closing(), a = {}, b = {}; let v = 0;
  for (let i = 0; i <= 60; i++) v = c.of(a, 100 - i / 60 * 5, i / 60);
  expect(v).toBeCloseTo(5, 1); expect(c.of(b, 50, 1)).toBe(0); expect(c.of(a, 40, 5)).toBe(0); for (let i = 1; i < 30; i++) v = c.of(a, 40 + i, 5 + i / 30); expect(v).toBe(0);
});
