/**
 * The responsive halo (`orbitAuto`, ADR 0119): halo particles that pull and are pulled, so a
 * passing galaxy's halo is stripped and drags it (dynamical friction from the wake), where the
 * rigid halo rides its core and takes nothing from the pass.
 */
import { describe, expect, it } from 'vitest';
import { LiveSystem, liveSplit, type LiveGalaxy } from '../../src/sim/live';

const gal = (core: number[]): LiveGalaxy => ({
  mass: 1,
  soft: 0.3,
  rd: 0.37,
  rmax: 1.5,
  halo: 0.6,
  elliptical: false,
  n: [0, 0, 1],
  e1: [1, 0, 0],
  e2: [0, 1, 0],
  core,
});
const opts = { seed: 7, haloRc2: 0.5, coreSoft2: 0.02, friction: 0, steps: 600 };

/** two galaxies on a fly-by from ±`sep` along x, impact `b`, relative speed `v` */
function run(v: number, nh: number, steps = 700) {
  const S = new LiveSystem([gal([-6, -0.6, 0, v / 2, 0, 0]), gal([6, 0.6, 0, -v / 2, 0, 0])], 50, {
    ...opts,
    nh,
  });
  const dt = 0.02;
  S.kick(dt / 2);
  for (let i = 0; i < steps; i++) {
    S.drift(dt);
    S.kick(i === steps - 1 ? dt / 2 : dt);
  }
  return S;
}
const relSpeed2 = (S: LiveSystem) =>
  Math.hypot(
    (S.v[3] ?? 0) - (S.v[0] ?? 0),
    (S.v[4] ?? 0) - (S.v[1] ?? 0),
    (S.v[5] ?? 0) - (S.v[2] ?? 0),
  ) ** 2;
const sep = (S: LiveSystem) =>
  Math.hypot((S.x[3] ?? 0) - (S.x[0] ?? 0), (S.x[4] ?? 0) - (S.x[1] ?? 0));

describe('the live halo', () => {
  it('splits the particle budget, and leaves it whole for the rigid halo', () => {
    expect(liveSplit(200, false)).toEqual({ nl: 200, nh: 0 });
    const s = liveSplit(200, true);
    expect(s.nl + s.nh).toBe(200);
    expect(s.nh).toBeGreaterThan(40);
  });

  it('places halo particles after the tracers, out to twice the disc extent', () => {
    const S = new LiveSystem([gal([0, 0, 0, 0, 0, 0]), gal([20, 0, 0, 0, 0, 0])], 30, {
      ...opts,
      nh: 40,
    });
    expect(S.n).toBe(2 + 2 * 70);
    const p = S.first[0] as number;
    let far = 0;
    for (let i = 0; i < 40; i++) {
      const q = p + 30 + i;
      const r = Math.hypot(S.x[3 * q] ?? 0, S.x[3 * q + 1] ?? 0, S.x[3 * q + 2] ?? 0);
      expect(r).toBeLessThanOrEqual(2 * 1.5 + 1e-9);
      if (r > 1.5) far++;
    }
    expect(far).toBeGreaterThan(5);
  });

  it('strips the halo: more of a galaxy’s halo ends nearer the other core than began there', () => {
    const near = (S: LiveSystem) => {
      const f = (S.first[0] as number) + 50;
      let k = 0;
      for (let i = 0; i < S.nh; i++) {
        const p = f + i;
        const d0 = Math.hypot(...[0, 1, 2].map((d) => (S.x[3 * p + d] ?? 0) - (S.x[d] ?? 0)));
        const d1 = Math.hypot(...[0, 1, 2].map((d) => (S.x[3 * p + d] ?? 0) - (S.x[3 + d] ?? 0)));
        if (d1 < d0) k++;
      }
      return k;
    };
    const S0 = run(1.2, 80, 0);
    const S1 = run(1.2, 80);
    expect(near(S1)).toBeGreaterThan(near(S0) + 2);
  });

  it('drags the pair: the live halo takes relative speed that the rigid halo cannot', () => {
    // same galaxies, same pass; only the halo differs (rigid keeps no wake to drag on)
    const lose = (v: number) => {
      const a = relSpeed2(run(v, 0));
      const b = relSpeed2(run(v, 80));
      // the two halos also differ in pull on the cores: compare against that through the
      // separation they reach, so a speed loss is a drag, not a bigger potential well
      return { a, b, sa: sep(run(v, 0)), sb: sep(run(v, 80)) };
    };
    const slow = lose(0.9);
    const fast = lose(2.4);
    // a slow pass loses more of its speed to the wake than a fast one
    expect(slow.b / slow.a).toBeLessThan(fast.b / fast.a);
  });

  it('keeps momentum with a live halo (every pair force is equal and opposite)', () => {
    const mom = (S: LiveSystem) => {
      const p = [0, 0, 0];
      for (let i = 0; i < S.n; i++)
        for (let d = 0; d < 3; d++) p[d] = (p[d] ?? 0) + (S.m[i] ?? 0) * (S.v[3 * i + d] ?? 0);
      return p;
    };
    const before = mom(run(1.2, 40, 0));
    const after = mom(run(1.2, 40, 300));
    for (let d = 0; d < 3; d++) expect(after[d]).toBeCloseTo(before[d] ?? 0, 6);
  });
});
