import { expect, it } from 'vitest';
import { able } from '../../../helpers/native';
import { shadeAlong } from './shade';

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
