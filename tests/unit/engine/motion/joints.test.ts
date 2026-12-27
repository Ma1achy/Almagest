// Joints (src/engine/things/joints.ts): parts of a thing that move against one another, from its record and the clock.
import { describe, expect, it } from 'vitest';
import { jointed, setJoint } from '../../../../src/engine/things/joints';

const about = (a: number) => [0, Math.sin(a / 2), 0, Math.cos(a / 2)] as const;

describe('joints', () => {
  it('turn about their pivot, then move', () => {
    const out = new Float32Array(16); setJoint(out, 1, about(Math.PI / 2), [1, 0, 0], [0, 0, .1], 2);
    jointed(out, 1, [1, 0, 0]).forEach((x, i) => expect(x).toBeCloseTo([1, 0, .1][i]!, 6)); jointed(out, 1, [2, 0, 0]).forEach((x, i) => expect(x).toBeCloseTo([1, 0, -1.9][i]!, 6));
  });
});
