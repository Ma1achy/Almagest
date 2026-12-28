import { describe, expect, it } from 'vitest';
import { STAND } from '../../../../../../src/engine/simulate/solid/visitor';
import { acrossSeam } from '../../../../../../src/app/measure/bench/proof/feet.dev';
import { unit, len, along } from '../../../../../../src/engine/simulate/solid/geometry/vec';

describe('engine proof', () => {
  it('puts the near wall of the engine cottage beyond the seam', () => {
    const step = acrossSeam(unit([.11, 1, -.32]), { radiusM: 6e6, height: () => 0, version: () => 0, gravity: 10 });
    const end = along(step.start, step.ahead, 2);
    expect(step.page(end).i - step.page(step.start).i).toBe(1);
    expect(len(step.start)).toBeCloseTo(6e6 + STAND);
  });
});
