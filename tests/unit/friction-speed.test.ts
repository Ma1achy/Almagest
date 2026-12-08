/**
 * Chandrasekhar's drag falls as 1/(v² + v0²) (`orbitAuto`, ADR 0116). The test isolates the drag:
 * the same fly-by is run with the drag off and on, and the speed it takes from the pair is the
 * difference. A pass at low speed must lose a larger share of its speed than a fast one, and by more
 * than the speed-free drag of v21 does.
 */
import { describe, expect, it } from 'vitest';
import { LiveSystem, type LiveGalaxy } from '../../src/sim/live';
import { FRICTION_V0SQ } from '../../src/sim/merger';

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

/** the pair's relative speed back at the separation they started at, after a fly-by at `v` */
function after(v: number, friction: number, v02: number | undefined) {
  const S = new LiveSystem([gal([-8, -0.3, 0, v / 2, 0, 0]), gal([8, 0.3, 0, -v / 2, 0, 0])], 2, {
    seed: 3,
    haloRc2: 0.5,
    coreSoft2: 0.02,
    friction,
    ...(v02 === undefined ? {} : { v02 }),
    steps: 1200,
  });
  const dt = 0.02;
  const sepx = () => (S.x[3] ?? 0) - (S.x[0] ?? 0);
  // run through the pass, and stop where the pair is as far apart as it started: the potential
  // is then the same with and without the drag, so the speed left is the drag's alone
  S.kick(dt / 2);
  let crossed = false;
  for (let i = 0; i < 4000; i++) {
    S.drift(dt);
    S.kick(dt);
    if (sepx() < 0) crossed = true;
    if (crossed && Math.hypot(sepx(), (S.x[4] ?? 0) - (S.x[1] ?? 0)) >= 16) break;
  }
  return Math.hypot(
    (S.v[3] ?? 0) - (S.v[0] ?? 0),
    (S.v[4] ?? 0) - (S.v[1] ?? 0),
    (S.v[5] ?? 0) - (S.v[2] ?? 0),
  );
}

/** the share of the speed the drag takes from a pass at `v` */
const share = (v: number, v02: number | undefined) => {
  const free = after(v, 0, v02);
  return (free - after(v, 0.12, v02)) / free;
};

describe('the speed dependence of the drag, isolated', () => {
  const slow = 0.9;
  const fast = 2.4;

  it('takes some speed at all', () => {
    expect(share(slow, undefined)).toBeGreaterThan(0.001);
  });

  it('takes a larger share from a slow pass than a fast one, and more steeply than v21’s drag', () => {
    const withV0 = share(slow, FRICTION_V0SQ * 2) / share(fast, FRICTION_V0SQ * 2);
    const plain = share(slow, undefined) / share(fast, undefined);
    expect(withV0).toBeGreaterThan(1);
    expect(withV0).toBeGreaterThan(plain);
  });
});
