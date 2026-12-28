// source: BRICKS.md §4.3 and R15, GAMER transform (floor² + z²)^(−alpha/2), floor 0.1, alpha 2
import { describe, expect, test } from 'vitest';
import { GAMER_DEFAULTS, GAMER_OCTAVE_RMS, gamerNoise, gamerT } from '../../../../../../src/makers/cosmos/galaxy/physics/dust/gamer';

const srgb = (x: number) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
const level = (lin: number) => Math.round(255 * srgb(Math.min(Math.max(lin, 0), 1)));

export function bakeError(n: number, stretch = 2) {
  const g = GAMER_DEFAULTS;
  const z = (x: number) => gamerNoise(stretch * x, 0.37, 0.71) / GAMER_OCTAVE_RMS;
  const N = 200000, L = 40;
  let mean = 0;
  for (let i = 0; i < N; i++) mean += gamerT(z((i + 0.5) * L / N), g);
  mean /= N;
  const errs: number[] = [];
  const vox = 1 / (n * stretch);
  for (let i = 0; i < N; i++) {
    const x = (i + 0.5) * L / N;
    const zt = z(x);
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
    // source: measured 2026-12-19, 64 voxels per sheared period for at most one level of error, two at 32
    expect(threshold).toBe(64);
  });
});
