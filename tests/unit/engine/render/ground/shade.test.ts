import { expect, it } from 'vitest';
import { able } from '../../../helpers/native';
import { behindStep, shadeAlong } from './shade';

it.runIf(able)('shades ridges without an edge between neighbouring pixels, also where one page meets another or a finer level', () => {
  const { within, across, over, levels, seen, missedOpen, missedReturned, truly, told } = shadeAlong();
  console.log({ within, across, over, levels, seen, missedOpen, missedReturned, truly, told });
  expect(levels).toBeGreaterThan(6);
  expect(seen[0]).toBeLessThan(.95);
  expect(seen[1]).toBeGreaterThan(.03);
  // half a step of a dark tone on a screen of 256 steps, for light that leaves the ground at a tenth of the sun's
  expect(within).toBeLessThan(.002);
  expect(across).toBeLessThan(.001);
  expect(over).toBeLessThan(.0005);
  // the land itself, followed sixty-four ways
  expect(missedOpen).toBeLessThan(.006);
  expect(missedReturned).toBeLessThan(.003);
  expect(told / truly).toBeGreaterThan(.8);
}, 240_000);

it.runIf(able).each([[1, .38], [1, .9], [2, .15], [2, .38], [2, 1]])('keeps the shadow of a step %s texels high at its foot and as long as the sun, %s up for each 1 along, makes it', (high, up) => {
  const row = behindStep(high, up), dark = row.filter(place => place.dark), first = dark[0]!.behind, last = Math.min(dark.at(-1)!.behind, row.at(-1)!.behind);
  expect(first, 'the foot, a texel from the edge at most').toBeLessThan(0);
  expect(dark.length, 'no light between the step and the end of its shadow').toBe(Math.round(10 * (last - first)) + 1);
  // the edge itself is as wide as a texel, for heights are straight between two of them
  expect(Math.abs(last - Math.min(row.at(-1)!.behind, high / up))).toBeLessThan(.6);
});
