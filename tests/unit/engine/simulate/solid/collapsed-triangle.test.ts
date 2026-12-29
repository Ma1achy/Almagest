import { describe, expect, it } from 'vitest';
import { gapTriangle, off, pointGapSquaredM2 } from '../../../../../src/engine/simulate/solid/ground/triangles';
import type { Vector3 } from '../../../../../src/engine/simulate/solid/geometry/vec';

const up: Vector3 = [0, 0, 1];
const point = [0, 0, 0, 0, 0, 0, 0, 0, 0];
const line = [0, 0, 0, 0, 0, 0, 4, 0, 0];

describe('contact with a collapsed ground triangle', () => {
  it('reports an exact point hit with an up normal', () => {
    expect(gapTriangle(point, 0, [0, 0, 0], up, 0)).toBe(0);
    expect(off).toEqual(up);
  });

  it('finds the closest point along a collapsed edge', () => {
    expect(pointGapSquaredM2(line, 0, [2, 1, 0])).toBe(1);
    expect(gapTriangle(line, 0, [2, 1, 0], up, 0)).toBe(1);
    expect(off).toEqual([0, 1, 0]);
  });

  it('finds a collapsed vertex beside or on the middle of a capsule', () => {
    expect(gapTriangle(point, 0, [0, 1, -2], up, 4)).toBe(1);
    expect(off).toEqual([0, 1, 0]);
    expect(gapTriangle(point, 0, [0, 0, -2], up, 4)).toBe(0);
    expect(off).toEqual(up);
  });
});
