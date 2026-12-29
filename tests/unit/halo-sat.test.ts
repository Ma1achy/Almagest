/**
 * A satellite and the halo it keeps (`orbitAuto`, ADR 0124): the share of its live halo still within
 * its disc extent after a first pericentre, against what the tidal radius says it should keep.
 */
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LiveSystem, liveSplit, type LiveGalaxy } from '../../src/sim/live';

const mk = (core: number[], mass: number, rmax: number): LiveGalaxy => ({
  mass,
  soft: 0.3 * Math.sqrt(mass),
  rd: 0.37 * Math.sqrt(mass),
  rmax,
  halo: 0.6,
  elliptical: false,
  n: [0, 0, 1],
  e1: [1, 0, 0],
  e2: [0, 1, 0],
  core,
});
const { nl, nh } = liveSplit(300, true);

describe('a satellite keeps the halo within its tidal radius', () => {
  it('measures the bound share against the tidal radius', () => {
    const rows: string[] = [];
    for (const q of [0.1, 0.25, 0.5]) {
      let prev = 0;
      for (const b of [1.5, 3, 4.5]) {
        const S = new LiveSystem(
          [mk([0, 0, 0, 0, 0, 0], 1, 1.5), mk([-9, b, 0, 0.9, 0, 0], q, 1.5 * Math.sqrt(q))],
          nl,
          { seed: 7, haloRc2: 0.5, coreSoft2: 0.02, friction: 0, steps: 600, nh },
        );
        const dt = 0.02;
        S.kick(dt / 2);
        let rmin = 1e9;
        for (let i = 0; i < 900; i++) {
          S.drift(dt);
          S.kick(i === 899 ? dt / 2 : dt);
          rmin = Math.min(
            rmin,
            Math.hypot((S.x[3] ?? 0) - (S.x[0] ?? 0), (S.x[4] ?? 0) - (S.x[1] ?? 0)),
          );
        }
        const rt = rmin * Math.cbrt(q / 3);
        // a satellite keeps more of its halo the farther out its pericentre lies (a deep plunge
        // strips the outer halo, a distant pass leaves it), and loses little beyond the tidal radius
        const kept = S.haloBound(1);
        expect(kept).toBeGreaterThanOrEqual(prev - 0.05);
        prev = kept;
        if (rt > 0.9 * 1.5 * Math.sqrt(q)) expect(kept).toBeGreaterThan(0.85);
        if (rmin > 2.2) expect(kept).toBeGreaterThan(0.8);
        expect(kept).toBeGreaterThan(0.4);
        rows.push(
          `q ${String(q)} b ${String(b)} pericentre ${rmin.toFixed(2)} tidal radius ${rt.toFixed(2)} (sat rmax ${(1.5 * Math.sqrt(q)).toFixed(2)}) kept ${S.haloBound(1).toFixed(2)}`,
        );
      }
    }
    if (process.env.SAT_OUT) writeFileSync(process.env.SAT_OUT, rows.join('\n') + '\n');
    expect(rows.length).toBe(9);
  }, 120000);
});
