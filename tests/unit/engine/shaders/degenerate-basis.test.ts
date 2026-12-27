import { describe, expect, it } from 'vitest';
import { canonicalDegenerateBasis, symEigen3 } from '../../../../src/makers/galaxy/scene/deformation';

type M = Float64Array;
const cov = (V: M, w: M) => {
  const C = new Float64Array(9);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) C[r * 3 + c] = C[r * 3 + c]! + V[r * 3 + k]! * w[k]! * V[c * 3 + k]!;
  return C;
};
// Rotation about unit axis a by angle t (row-major).
const rot = (a: number[], t: number) => {
  const [x, y, z] = a as [number, number, number]; const c = Math.cos(t), s = Math.sin(t), C = 1 - c;
  return Float64Array.from([c + x * x * C, x * y * C - z * s, x * z * C + y * s, y * x * C + z * s, c + y * y * C, y * z * C - x * s, z * x * C - y * s, z * y * C + x * s, c + z * z * C]);
};

describe('canonicalDegenerateBasis', () => {
  it('keeps the covariance and gives one basis however the equal pair was rotated', () => {
    const u = [0.48, -0.6, 0.64]; const n = Math.hypot(...u); const axis = u.map(v => v / n);
    // Basis whose first column (the distinct axis) is `axis`.
    const b1 = [axis[1]!, -axis[0]!, 0]; const l1 = Math.hypot(...b1); const c1 = b1.map(v => v / l1);
    const c2 = [axis[1]! * c1[2]! - axis[2]! * c1[1]!, axis[2]! * c1[0]! - axis[0]! * c1[2]!, axis[0]! * c1[1]! - axis[1]! * c1[0]!];
    const R0 = Float64Array.from([axis[0]!, c1[0]!, c2[0]!, axis[1]!, c1[1]!, c2[1]!, axis[2]!, c1[2]!, c2[2]!]);
    const w = Float64Array.from([4, 1, 1]);
    let first: M | undefined;
    for (const spin of [0, 0.7, 2.3, -1.9]) {
      // Same shape, different arbitrary basis of the equal-eigenvalue plane.
      const Rs = rot(axis, spin);
      const V = new Float64Array(9);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) V[r * 3 + c] = V[r * 3 + c]! + Rs[r * 3 + k]! * R0[k * 3 + c]!;
      const before = cov(V, w);
      canonicalDegenerateBasis(V, w);
      const after = cov(V, w);
      for (let i = 0; i < 9; i++) expect(after[i]).toBeCloseTo(before[i]!, 12);
      if (!first) first = V.slice(); else for (let i = 0; i < 9; i++) expect(V[i]).toBeCloseTo(first[i]!, 12);
    }
  });

  it('settles the Jacobi basis of a matrix whose equal pair differs only by rounding', () => {
    const base = Float64Array.from([2, 0, 0, 0, 1, 1e-17, 0, 1e-17, 1]);
    const noisy = Float64Array.from([2, 0, 0, 0, 1, -3e-17, 0, -3e-17, 1 + 2e-16]);
    const out = [base, noisy].map(S => { const V = new Float64Array(9), w = new Float64Array(3); symEigen3(S.slice(), V, w); canonicalDegenerateBasis(V, w); return V; });
    for (let i = 0; i < 9; i++) expect(out[1]![i]).toBeCloseTo(out[0]![i]!, 12);
  });

  it('leaves distinct eigenvalues untouched', () => {
    const V = Float64Array.from([0, 1, 0, 0, 0, 1, 1, 0, 0]); const w = Float64Array.from([3, 2, 1]);
    const copy = V.slice(); canonicalDegenerateBasis(V, w); expect(Array.from(V)).toEqual(Array.from(copy));
  });
});
