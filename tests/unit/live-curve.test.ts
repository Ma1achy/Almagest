/**
 * The live system's rotation curve (`orbitAuto`, ADR 0124): the tracers start on the circular speed
 * the system's own pull gives, with the baryons spread and the live halo in place, and that speed
 * is flat (within 10% of its peak) from two disc scale lengths out to the edge, for a 1:1 and a
 * 1:2 galaxy. The halo's stratified pairs also start with no net momentum and no dipole.
 */
import { describe, expect, it } from 'vitest';
import { LiveSystem, liveSplit, type LiveGalaxy } from '../../src/sim/live';
import { MERGER_HALO_FLAT, MERGER_HALO_RC2 } from '../../src/sim/merger';

const galaxy = (m: number, core: number[]): LiveGalaxy => ({
  mass: m,
  soft: Math.max(0.3, 0.55 * Math.sqrt(m)),
  rd: 0.37 * Math.sqrt(m),
  rmax: 2.3 * Math.sqrt(m),
  halo: MERGER_HALO_FLAT,
  elliptical: false,
  n: [0, 0, 1],
  e1: [1, 0, 0],
  e2: [0, 1, 0],
  core,
});

const system = (m: number, seed = 5) => {
  const { nl, nh } = liveSplit(400, true);
  return new LiveSystem([galaxy(m, [0, 0, 0, 0, 0, 0]), galaxy(m, [60, 0, 0, 0, 0, 0])], nl, {
    seed,
    haloRc2: MERGER_HALO_RC2,
    coreSoft2: 0.02,
    friction: 0,
    steps: 600,
    nh,
  });
};

describe('the live rotation curve', () => {
  for (const m of [1, 0.5]) {
    it(`is flat from two scale lengths out (mass ${String(m)})`, () => {
      const S = system(m);
      const G = S.gals[0] as LiveGalaxy;
      const f0 = S.first[0] as number;
      const bins = new Map<number, number[]>();
      for (let i = 0; i < S.nl; i++) {
        const p = f0 + i;
        const R = Math.hypot(S.x[3 * p] as number, S.x[3 * p + 1] as number);
        const b = Math.floor(R / (0.5 * G.rd));
        bins.set(b, [
          ...(bins.get(b) ?? []),
          Math.hypot(S.v[3 * p] as number, S.v[3 * p + 1] as number),
        ]);
      }
      const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
      const curve = [...bins.entries()]
        .filter(([b, v]) => (b + 0.5) * 0.5 >= 2 && v.length >= 5)
        .map(([, v]) => mean(v));
      expect(curve.length).toBeGreaterThanOrEqual(3);
      const peak = Math.max(...curve);
      for (const v of curve) expect(v).toBeGreaterThan(0.9 * peak);
    });
  }
});

describe('the halo in antipodal pairs', () => {
  it('starts with no net momentum and no dipole', () => {
    const S = system(1, 11);
    const f0 = (S.first[0] as number) + S.nl;
    const sum = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < S.nh; i++)
      for (let d = 0; d < 3; d++) {
        sum[d] = (sum[d] as number) + (S.x[3 * (f0 + i) + d] as number);
        sum[3 + d] = (sum[3 + d] as number) + (S.v[3 * (f0 + i) + d] as number);
      }
    for (const x of sum) expect(Math.abs(x)).toBeLessThan(1e-9);
  });

  it('has far less seed-to-seed noise in the mass within the disc extent than independent draws', () => {
    const counts = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => {
      const S = system(1, seed);
      const G = S.gals[0] as LiveGalaxy;
      const f0 = (S.first[0] as number) + S.nl;
      let k = 0;
      for (let i = 0; i < S.nh; i++) {
        const p = f0 + i;
        if (
          Math.hypot(S.x[3 * p] as number, S.x[3 * p + 1] as number, S.x[3 * p + 2] as number) <=
          G.rmax
        )
          k++;
      }
      return k;
    });
    const m = counts.reduce((a, b) => a + b, 0) / counts.length;
    const sd = Math.sqrt(counts.reduce((a, b) => a + (b - m) ** 2, 0) / counts.length);
    // independent uniform draws of r would scatter by about sqrt(n/2 · 1/2) ≈ 6 of the ~70
    expect(sd).toBeLessThan(1.5);
  });
});
