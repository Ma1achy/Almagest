/**
 * What the test stars' rigid halo leaves out (`orbitAuto`, ADR 0124): they feel the live halo's
 * strength (the share still bound to its core), not its particles, so its offset from the core and
 * its shape are missing. This measures the error that leaves, on the live tracers, after a pass.
 */
import { writeFileSync } from 'node:fs';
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
const RC2 = 0.5;
const { nl, nh } = liveSplit(300, true);

function pass(v: number, steps: number) {
  const S = new LiveSystem([gal([-6, -0.6, 0, v / 2, 0, 0]), gal([6, 0.6, 0, -v / 2, 0, 0])], nl, {
    seed: 7,
    haloRc2: RC2,
    coreSoft2: 0.02,
    friction: 0,
    steps: 600,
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

/** the pull of every halo particle on `x`, and the rigid-with-share model of it */
function pulls(S: LiveSystem, x: readonly number[]) {
  let lx = 0;
  let ly = 0;
  let lz = 0;
  let mx = 0;
  let my = 0;
  let mz = 0;
  for (let g = 0; g < S.ng; g++) {
    const G = S.gals[g] as LiveGalaxy;
    const f0 = (S.first[g] as number) + nl;
    for (let i = 0; i < nh; i++) {
      const p = f0 + i;
      const dx = (S.x[3 * p] as number) - (x[0] as number);
      const dy = (S.x[3 * p + 1] as number) - (x[1] as number);
      const dz = (S.x[3 * p + 2] as number) - (x[2] as number);
      const q = dx * dx + dy * dy + dz * dz + RC2;
      const w = (S.m[p] as number) / (q * Math.sqrt(q));
      lx += dx * w;
      ly += dy * w;
      lz += dz * w;
    }
    const dx = (S.x[3 * g] as number) - (x[0] as number);
    const dy = (S.x[3 * g + 1] as number) - (x[1] as number);
    const dz = (S.x[3 * g + 2] as number) - (x[2] as number);
    const j = (G.halo * G.mass * S.haloBound(g)) / (dx * dx + dy * dy + dz * dz + RC2);
    mx += dx * j;
    my += dy * j;
    mz += dz * j;
  }
  return { live: [lx, ly, lz] as const, model: [mx, my, mz] as const };
}

describe('the halo the test stars feel', () => {
  it('leaves a bounded error on the tracers after a pass', () => {
    const rows: string[] = [];
    let worst = 0;
    for (const steps of [300, 500, 700]) {
      const S = pass(1.2, steps);
      S.accel();
      let err = 0;
      let errNo = 0;
      let k = 0;
      for (let g = 0; g < S.ng; g++) {
        const f0 = S.first[g] as number;
        for (let i = 0; i < nl; i++) {
          const p = f0 + i;
          const x = [
            S.x[3 * p] as number,
            S.x[3 * p + 1] as number,
            S.x[3 * p + 2] as number,
          ] as const;
          const tot = Math.hypot(
            S.a[3 * p] as number,
            S.a[3 * p + 1] as number,
            S.a[3 * p + 2] as number,
          );
          const { live, model } = pulls(S, x);
          err += Math.hypot(live[0] - model[0], live[1] - model[1], live[2] - model[2]) / tot;
          // the same, with the halo's strength left at 1 (a rigid halo that never answers)
          let rigid: readonly [number, number, number] = [0, 0, 0];
          for (let h = 0; h < S.ng; h++) {
            const G = S.gals[h] as LiveGalaxy;
            const dx = (S.x[3 * h] as number) - x[0];
            const dy = (S.x[3 * h + 1] as number) - x[1];
            const dz = (S.x[3 * h + 2] as number) - x[2];
            const j = (G.halo * G.mass) / (dx * dx + dy * dy + dz * dz + RC2);
            rigid = [rigid[0] + dx * j, rigid[1] + dy * j, rigid[2] + dz * j];
          }
          errNo += Math.hypot(live[0] - rigid[0], live[1] - rigid[1], live[2] - rigid[2]) / tot;
          k++;
        }
      }
      rows.push(
        `steps ${String(steps)}: share-scaled ${(err / k).toFixed(3)}, unscaled ${(errNo / k).toFixed(3)}`,
      );
      worst = Math.max(worst, err / k);
      expect(err).toBeLessThanOrEqual(errNo * 1.05);
    }
    if (process.env.HALO_OUT) writeFileSync(process.env.HALO_OUT, rows.join('\n') + '\n');
    expect(worst).toBeLessThan(0.12);
  });

  it('is not made better by centring the halo on where its particles are (so none is carried)', () => {
    // The error is the halo's shot noise (about 100 particles a galaxy), already 4–5% before the
    // galaxies have met, not an offset of the halo from its core: moving the model's centre to the
    // mean of the particles within one disc extent changes it by under a percentage point.
    const rel = (steps: number, centred: boolean) => {
      const S = pass(1.2, steps);
      S.accel();
      let err = 0;
      let k = 0;
      for (let g = 0; g < S.ng; g++)
        for (let i = 0; i < nl; i++) {
          const p = (S.first[g] as number) + i;
          const x = [S.x[3 * p] as number, S.x[3 * p + 1] as number, S.x[3 * p + 2] as number];
          const tot = Math.hypot(
            S.a[3 * p] as number,
            S.a[3 * p + 1] as number,
            S.a[3 * p + 2] as number,
          );
          const { live } = pulls(S, x);
          let mx = 0;
          let my = 0;
          let mz = 0;
          for (let h = 0; h < S.ng; h++) {
            const G = S.gals[h] as LiveGalaxy;
            const f0 = (S.first[h] as number) + nl;
            let ox = 0;
            let oy = 0;
            let oz = 0;
            let kk = 0;
            for (let j = 0; j < nh && centred; j++) {
              const q = f0 + j;
              const dx = (S.x[3 * q] as number) - (S.x[3 * h] as number);
              const dy = (S.x[3 * q + 1] as number) - (S.x[3 * h + 1] as number);
              const dz = (S.x[3 * q + 2] as number) - (S.x[3 * h + 2] as number);
              if (Math.hypot(dx, dy, dz) > G.rmax) continue;
              ox += dx;
              oy += dy;
              oz += dz;
              kk++;
            }
            const dx = (S.x[3 * h] as number) + (kk ? ox / kk : 0) - (x[0] as number);
            const dy = (S.x[3 * h + 1] as number) + (kk ? oy / kk : 0) - (x[1] as number);
            const dz = (S.x[3 * h + 2] as number) + (kk ? oz / kk : 0) - (x[2] as number);
            const j2 = (G.halo * G.mass * S.haloBound(h)) / (dx * dx + dy * dy + dz * dz + RC2);
            mx += dx * j2;
            my += dy * j2;
            mz += dz * j2;
          }
          err += Math.hypot(live[0] - mx, live[1] - my, live[2] - mz) / tot;
          k++;
        }
      return err / k;
    };
    const before = rel(0, false);
    expect(before).toBeGreaterThan(0.03);
    expect(before).toBeLessThan(0.06);
    for (const steps of [300, 500]) {
      const plain = rel(steps, false);
      const centred = rel(steps, true);
      expect(Math.abs(plain - centred)).toBeLessThan(0.01);
    }
  });
});
