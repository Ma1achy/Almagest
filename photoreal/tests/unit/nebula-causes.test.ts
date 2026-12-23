import { describe, expect, it } from 'vitest';
import { gather, gathered, gatherPoint } from '../../src/photometric/physics/gas/gather';
import { boundEddy, EDDY_MOST, eddyStrain, stirFlows, stirTile, STIR_N } from '../../src/photometric/physics/nebular/stir';

const even = () => 5;
describe('clouds gathered from the disc', () => {
  it('moves gas without making or losing any, and leaves the rest alone', () => {
    const g = gather([0, 0, 0], 1e5, 2e4, 1, even);
    // Gas now inside r is what was inside from(r).
    for (const r of [0.01, 0.1, 0.4, 0.7, 0.95].map(x => x * g.reach)) {
      let m = 0; const n = 20000;
      for (let i = 0; i < n; i++) { const a = r * (i / n) ** 2, b = r * ((i + 1) / n) ** 2, q = (a + b) / 2; m += gathered(g, q).dense * (b ** 3 - a ** 3); }
      expect(m / gathered(g, r).from ** 3).toBeCloseTo(1, 3);
      expect(gathered(g, r).dense).toBeGreaterThan(0.29);
    }
    expect(gathered(g, g.reach).from).toBe(g.reach);
    // Its own mass lies within its own radius.
    expect(gathered(g, g.radius).from / g.from).toBeCloseTo(1, 2);
  });
  it('is denser and smaller under higher pressure, and nothing is gathered for no mass', () => {
    const a = gather([0, 0, 0], 1e5, 1e4, 1, even), b = gather([0, 0, 0], 1e5, 4e4, 1, even);
    expect(b.column / a.column).toBeCloseTo(2, 6); expect(b.radius).toBeLessThan(a.radius);
    const o = new Float64Array([0, 0, 0, 1, 1]);
    gatherPoint(gather([0, 0, 0], 0, 1e4, 1, even), [3, 4, 5], 1, o);
    expect([...o]).toEqual([3, 4, 5, 1, 1]);
  });
});
describe('eddies', () => {
  it('tear slow fronts in dense gas and spare fast ones in thin gas', () => {
    const at = (n0: number) => eddyStrain(1, 0.8, 1, n0, 50);
    expect(at(10)).toBeCloseTo(at(50), 9); expect(at(200) / at(50)).toBeCloseTo(2, 6); expect(at(1e6)).toBe(EDDY_MOST);
    // Young regions have had no time; still gas has no eddies; columns set the speed.
    expect(eddyStrain(1, 0.8, 0.01, 1e4, 50)).toBeLessThan(0.01); expect(eddyStrain(1, 0, 1, 1e4, 50)).toBe(0);
    expect(boundEddy(160) / boundEddy(40)).toBeCloseTo(2, 9);
  });
  it('carry gas along without folding it', () => {
    const f = stirFlows(stirTile(1.33)), n = STIR_N;
    for (const [l, most] of [[0, 1e-9], [1, 1e-3], [2, 0.02]] as const) {
      let folded = 0;
      for (let i = 0; i < n ** 3; i++) {
        const x = [i % n, Math.floor(i / n) % n, Math.floor(i / n / n)];
        const J = [0, 1, 2].map(k => { const p = [...x]; p[k] = (p[k]! + 1) % n; const q = 3 * (p[0]! + n * (p[1]! + n * p[2]!)); return [0, 1, 2].map(c => +(c === k) + (f[l]![q + c]! - f[l]![3 * i + c]!) * n / 3); });
        const [a, b, c] = J as [number[], number[], number[]];
        if (a[0]! * (b[1]! * c[2]! - b[2]! * c[1]!) - a[1]! * (b[0]! * c[2]! - b[2]! * c[0]!) + a[2]! * (b[0]! * c[1]! - b[1]! * c[0]!) <= 0) folded++;
      }
      expect(folded / n ** 3).toBeLessThanOrEqual(most);
    }
  });
});
