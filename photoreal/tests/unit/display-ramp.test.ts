import { expect, it } from 'vitest';
import { lightTolerance, RAMP_LEVELS, RAMP_ROWS, toleranceRatio } from '../../src/photometric/gpu/display-ramp';

const ramp = (tone: (x: number) => number, gain = 1) => { const r = new Float32Array(RAMP_LEVELS * RAMP_ROWS * 4);
  for (let y = 0; y < RAMP_ROWS; y++) for (let i = 0; i < RAMP_LEVELS; i++) { const l = 2 ** (.25 * i - 20); for (let c = 0; c < 3; c++) r[4 * (y * RAMP_LEVELS + i) + c] = Math.min(1, Math.max(0, tone(gain * (y === 0 ? l : y === c + 1 ? 3 * l : 0)))); r[4 * (y * RAMP_LEVELS + i) + 3] = l; } return r; };
const level = (light: number) => Math.round((Math.log2(light) + 20) * 4);

it('allows a linear display the same error at every level it can show', () => {
  const t = lightTolerance(ramp(x => x), 1);
  // One band alone holds three times the mean.
  for (const l of [1e-5, 1e-3, .1]) expect(t.error[level(l)]! / Math.min(1 / 255 / 3, .25 * l)).toBeCloseTo(1, .7);
});
it('allows less in the dark of a display that lifts it, and judges a dark level by the light that may lie over it', () => {
  const root = lightTolerance(ramp(Math.sqrt), 1), toe = lightTolerance(ramp(x => x > .01 ? x - .01 : 0), 1);
  expect(root.error[level(1e-5)]!).toBeLessThan(.02 * root.error[level(.1)]!);
  expect(toe.error[level(1e-5)]!).toBeLessThan(1.3 / 255 / 3);
});
it('tells how much finer a longer exposure shows', () => {
  const now = lightTolerance(ramp(Math.sqrt, 64), .25), then = lightTolerance(ramp(Math.sqrt), .25);
  expect(toleranceRatio(then, then)).toBeCloseTo(1, 6);
  expect(toleranceRatio(now, then)).toBeLessThan(.2);
  // And a shorter one shows what had burnt out.
  expect(toleranceRatio(then, now)).toBeLessThan(.5);
});
