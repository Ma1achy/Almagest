import { expect, it } from 'vitest';
import { bareRock } from '../../../../../../src/makers/land/planet-sites/living/ground/growing';

it('averages exposure over both sides of the slope distribution through the plateau rim', () => {
  for (const lost of [0.1, 0.857, 1.2876, 3]) for (const tan of [0.034, 0.6, 1.2]) {
    let expected = 0;
    const step = 1 / 1024;
    for (let z = -8 + step / 2; z < 8; z += step) {
      expected += step * Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI) * bareRock(Math.abs(tan + Math.sqrt(lost / 2) * z), 0);
    }
    expect(bareRock(tan, lost)).toBeCloseTo(expected, 6);
  }
});
