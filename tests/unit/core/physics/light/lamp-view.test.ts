import { describe, expect, it } from 'vitest';
import { lineIn } from '../../../../../src/core/physics/light/emission/lamp-line';

describe('a lamp of one wavelength', () => {
  const eye = { channels: [[[.61, .5], [.65, .5]], [[.55, 1]], [[.44, .3], [.465, .4], [.49, .3]]] as [number, number][][], z: 0 }, near = { channels: [[[.75, .2], [.85, .6], [.95, .2]], [[.85, 1]], [[1.6, 1]]] as [number, number][][], z: 0, widths: [null, .1, null] };
  it('gives nothing to an eye, and all of its watts to a channel that holds it', () => {
    expect([0, 1, 2].map(c => lineIn(eye, c, .85))).toEqual([0, 0, 0]); expect(lineIn(near, 2, .85)).toBe(0); expect(lineIn(near, 1, .85)).toBeCloseTo(1 / .085, 6);
    let sum = 0; for (let um = .6; um < 1.1; um += .001) sum += lineIn(near, 0, um) * .001; expect(sum).toBeCloseTo(1, 1);
  });
});
