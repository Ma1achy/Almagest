import { jointPositionM } from '../../render/motion/joint-position';
import { describe, expect, it } from 'vitest';
import { setJoint } from '../../../../../src/engine/run/things/joints';

const about = (a: number) => [0, Math.sin(a / 2), 0, Math.cos(a / 2)] as const;

describe('joints', () => {
  it('turn about their pivot, then move', () => {
    const out = new Float32Array(16); setJoint(out, 1, about(Math.PI / 2), [1, 0, 0], [0, 0, .1], 2);
    jointPositionM(out, 1, [1, 0, 0]).forEach((x, i) => expect(x).toBeCloseTo([1, 0, .1][i]!, 6)); jointPositionM(out, 1, [2, 0, 0]).forEach((x, i) => expect(x).toBeCloseTo([1, 0, -1.9][i]!, 6));
  });
});
