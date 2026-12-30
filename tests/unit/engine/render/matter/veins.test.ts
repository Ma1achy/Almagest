import { expect, it } from 'vitest';
import { KINDS } from '../../../../../src/engine/simulate/matter/kinds';
import { samples, type Sample } from './twin';

it('keeps the vascular area fixed when the surrounding leaf dies', () => {
  const row = KINDS.leaf();
  const points: Sample[] = [];
  for (const fp of [.0001, .003, 30]) {
    for (const age of [0, 1]) {
      points.push([row, [.013, .007, 0], [0,0,1], fp, { edge: 0, up: 1, own: .5, age }]);
    }
  }
  const values = samples(points);
  for (let i = 0; i < values.length; i += 2) {
    const living = values[i]!.share, aged = values[i+1]!.share;
    expect(living[1]).toBeCloseTo(aged[1], 6);
    expect(aged[0] + aged[2]).toBeCloseTo(living[0], 6);
  }
});
