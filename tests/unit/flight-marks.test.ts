import { expect, it } from 'vitest';
import { flightMarks, forms } from '../../src/app/flight-marks';
import { FlatScene, Shape } from '../../src/engine/flat-scene';
import { LEAST } from '../../src/universe/hosts';

it('packs the film web with a dim catalogue floor and a full strength upper mass bin', () => {
  const { marks } = new FlatScene();
  const flight = flightMarks(words => { marks.reserve(2); marks.words.set(words); });
  for (const mass of [LEAST[2], LEAST[0]]) flight.out.mark(0, 1, 2, 3, 0xffffffff, 1, 0, mass);
  flight.flush();
  const strength = Math.log(2) / Math.log1p(LEAST[0] / LEAST[2]);
  const ink = forms[0]!.colour;
  for (const shift of [0, 8, 16]) {
    const expected = Math.round((ink >> shift & 255) * (.12 + .88 * strength));
    expect(marks.words[3]! >> shift & 255).toBe(expected);
  }
  expect(marks.words[marks.stride + 3]).toBe(ink);
  for (const i of [8, 9]) {
    expect(marks.floats[i]).toBeCloseTo(1 + 1.2 * strength);
    expect(marks.floats[marks.stride + i]).toBeCloseTo(2.2);
  }
  expect(marks.words[10]).toBe(Shape.square);
});
