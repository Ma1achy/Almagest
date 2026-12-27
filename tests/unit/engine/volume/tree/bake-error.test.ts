// R15 measured, not assumed: what baking a GAMER octave into trilinear
// voxels costs at filament cores, as displayed 8-bit levels, versus voxels
// per sheared period. GAMER's transform T(z) = (floor^2 + z^2)^(-alpha/2)
// (floor 0.1, alpha 2) amplifies an interpolation error of z by up to
// alpha / (2 floor) at the cores. BRICKS.md 4.3 derived ~32 voxels per
// sheared period for <= 1 level; this test measures it. The S2b near-eye
// coarse-octave cache stays in reserve; its go/no-go reads this number.
import { describe, expect, test } from 'vitest';
import { GAMER_DEFAULTS, GAMER_OCTAVE_RMS, gamerNoise, gamerT } from '../../../../../src/makers/galaxy/physics/dust/gamer';

const srgb = (x: number) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
const level = (lin: number) => Math.round(255 * srgb(Math.min(Math.max(lin, 0), 1)));

/** Worst and p99 display-level error over filament cores for a bake at n voxels per sheared period. */
export function bakeError(n: number, stretch = 2) {
  const g = GAMER_DEFAULTS;
  // One octave, standardised (unit rms), along a line in the sheared frame;
  // a sheared period is 1/stretch of the noise period along this axis.
  const z = (x: number) => gamerNoise(stretch * x, 0.37, 0.71) / GAMER_OCTAVE_RMS;
  // Mean of T over the line normalises Phi to unit mean.
  const N = 200000, L = 40;
  let mean = 0;
  for (let i = 0; i < N; i++) mean += gamerT(z((i + 0.5) * L / N), g);
  mean /= N;
  // Display: transmittance of a column whose mean optical depth is 1 (the
  // contrast regime where filaments are visible), tau = Phi.
  const errs: number[] = [];
  // Voxel in line units: 1/n of a sheared period (period 1/stretch).
  const vox = 1 / (n * stretch);
  for (let i = 0; i < N; i++) {
    const x = (i + 0.5) * L / N;
    const zt = z(x);
    // Cores only: within 3 floors of z = 0.
    if (Math.abs(zt) > 3 * g.floor) continue;
    const k = Math.floor(x / vox), f = x / vox - k;
    const zb = z(k * vox) * (1 - f) + z((k + 1) * vox) * f;
    const exact = Math.exp(-gamerT(zt, g) / mean), baked = Math.exp(-gamerT(zb, g) / mean);
    errs.push(Math.abs(level(exact) - level(baked)));
  }
  errs.sort((a, b) => a - b);
  return { max: errs[errs.length - 1]!, p99: errs[Math.floor(0.99 * (errs.length - 1))]!, cores: errs.length };
}

describe('vt bake error (R15, decides S2b)', () => {
  test('display error at filament cores falls with voxels per sheared period; threshold recorded', () => {
    const rows = [4, 8, 16, 32, 64].map(n => ({ n, ...bakeError(n) }));
    // eslint-disable-next-line no-console
    console.log('vt-bake-error (voxels per sheared period -> core level error max / p99):\n' + rows.map(r => `  ${r.n}: ${r.max} / ${r.p99} (${r.cores} core samples)`).join('\n'));
    for (let i = 1; i < rows.length; i++) expect(rows[i]!.p99).toBeLessThanOrEqual(rows[i - 1]!.p99);
    const threshold = rows.find(r => r.p99 <= 1)?.n ?? Infinity;
    // Measured 2026-12-19: 64 voxels per sheared period for <= 1 level (32 gives 2).
    // BRICKS.md 4.3 assumed 32, so the bake costs at least as much as estimated:
    // R15 stands, S2b stays in reserve. A change here reopens that decision.
    expect(threshold).toBe(64);
  });
});
