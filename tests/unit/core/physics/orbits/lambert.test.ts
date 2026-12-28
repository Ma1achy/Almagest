import { describe, expect, it } from 'vitest';
import { atTime, through } from '../../../../../src/core/physics/orbits/conic';
import { lambert } from '../../../../../src/core/physics/orbits/lambert';
import { len, sub, type Vector3 } from '../../../../../src/core/math/vec';

describe('Lambert', () => {
  it('Curtis, example 5.2: 5000, 10000, 2100 km to -14600, 2500, 7000 km in an hour', () => {
    const [a, b] = lambert(398600e9, [5e6, 1e7, 2.1e6], [-1.46e7, 2.5e6, 7e6], 3600, [0, 0, 1])!;
    [-5992.5, 1925.4, 3245.6].forEach((v, i) => expect(a[i]).toBeCloseTo(v, -0.5)); [-3312.5, -4196.6, -385.3].forEach((v, i) => expect(b[i]).toBeCloseTo(v, -0.5));
  });
  it('Vallado, example 7-5: 15945.34 km to 12214.83899, 10249.46731 km in 76 min', () => {
    const [a, b] = lambert(3.986004418e14, [15945340, 0, 0], [12214838.99, 10249467.31, 0], 76 * 60, [0, 0, 1])!;
    [2058.913, 2915.965, 0].forEach((v, i) => expect(a[i]).toBeCloseTo(v, 1)); [-3451.565, 910.315, 0].forEach((v, i) => expect(b[i]).toBeCloseTo(v, 1));
  });
  it('arrives, for 4000 paths of every shape, both ways round, up to 3 whole turns', () => {
    let n = 0, worst = 0;
    for (let i = 0; i < 4000; i++) {
      const h = (k: number) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
      const r1: Vector3 = [1 + h(1), h(2) - 0.5, h(3) - 0.5], R = 10 ** (2 * h(4) - 1), w = h(5) * 6.283, r2: Vector3 = [R * Math.cos(w), R * Math.sin(w), R * (h(6) - 0.5)];
      const dt = 10 ** (4 * h(7) - 2), turns = i % 4, s = lambert(1, r1, r2, dt * (1 + 10 * turns), [0, 0, i % 3 ? 1 : -1], turns, h(8) > 0.5);
      if (!s) { expect(turns).toBeGreaterThan(0); continue; }
      n++; const e = atTime(through(1, { r: r1, v: s[0] }, 0), dt * (1 + 10 * turns)), err = len(sub(e.r, r2)) / (1 + R + len(s[0]) * dt * 1e-1);
      worst = Math.max(worst, err);
    }
    expect(n).toBeGreaterThan(2000); expect(worst).toBeLessThan(1e-6);
  });
});
