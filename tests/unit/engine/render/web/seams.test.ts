import { expect, it } from 'vitest';
import { surveySystems } from '../../../../../src/ui/survey/systems.dev';
import { parse } from '../../../../../src/ui/verbs.mjs';
import { webSeams } from '../../../../../src/universe/web/seams.dev';

it('catches an artificial step at a tile wall while passing smooth coordinates', () => {
  const n = 32768;
  const smooth = new Float64Array(3 * n);
  const seamed = new Float64Array(3 * n);
  for (let i = 0; i < n; i++) {
    const ix = i & 31, iy = (i >> 5) & 31, iz = (i >> 10) & 31;
    const x = 64 + (ix + 0.5) * 4, y = 64 + (iy + 0.5) * 4, z = 64 + (iz + 0.5) * 4;
    smooth[3 * i] = x; smooth[3 * i + 1] = y; smooth[3 * i + 2] = z;
    const pushInward = (v: number) => {
      const base = Math.floor(v / 8) * 8, u = v - base;
      return base + 4 + 0.5 * (u - 4);
    };
    seamed[3 * i] = pushInward(x);
    seamed[3 * i + 1] = pushInward(y);
    seamed[3 * i + 2] = pushInward(z);
  }
  const good = webSeams(smooth, undefined, [8, 16, 32]);
  expect(good.worstStepAt8Mpc).toBe(0);
  const bad = webSeams(seamed, undefined, [8]);
  expect(bad.folds[0]!.bins[0]).toBe(0);
  expect(bad.folds[0]!.maxInteriorStep).toBeGreaterThan(1);
});

it('shows no step at 0 and no excess jump at tile walls on both uncut and multi-level drawn web', () => {
  const result = surveySystems(parse(['survey', 'web', '--n', '48', '--seeds', '1:1']));
  if (!('levels' in result)) throw Error('Expected web survey report');
  expect(result.failed).toBe(false);
  expect(result.summary.galaxies).toBeGreaterThan(150_000);
  expect(result.summary.levelsChosen).toBeGreaterThanOrEqual(2);
  expect(result.summary.drawnMarks).toBeLessThan(result.summary.standsFor / 2);
  expect(result.summary.standsFor).toBe(result.summary.galaxies);
  expect(result.summary.rawStep8Mpc).toBeLessThan(0.03);
  expect(result.summary.drawnStep8Mpc).toBeLessThan(0.03);

  for (const row of result.rows) {
    expect(row.rawStepAtZero, `raw ${row.periodMpc} Mpc`).toBeLessThan(0.04);
    expect(row.drawnStepAtZero, `drawn ${row.periodMpc} Mpc`).toBeLessThan(0.04);
    expect(row.drawnWallJumpMean, `wall jump ${row.periodMpc} Mpc`).toBeLessThanOrEqual(row.drawnInteriorJumpMean * 1.5 + 0.02);
  }
}, 120_000);
