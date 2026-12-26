import { bandAt, bandsOf, type Bands8 } from './bands';
import { fourier } from './fourier';

const PIECE = 4096;
export interface Spectrum { readonly powerPa2: number; readonly bandsPa2: Bands8; readonly stepHz: number; readonly binsPa2: Float64Array }
// source: Welch 1967, mean of half-overlapping pieces under a Hann window.
export function spectrumOf(samples: Float32Array, sampleRateHz: number): Spectrum {
  const window = Float64Array.from({ length: PIECE }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / PIECE)), windowPower = window.reduce((sum, w) => sum + w * w, 0);
  const stepHz = sampleRateHz / PIECE, binsPa2 = new Float64Array(PIECE / 2), re = new Float64Array(PIECE), im = new Float64Array(PIECE), pieces = Math.max(1, Math.floor(2 * samples.length / PIECE) - 1);
  for (let p = 0; p < pieces; p++) {
    for (let i = 0; i < PIECE; i++) { re[i] = (samples[p * PIECE / 2 + i] ?? 0) * window[i]!; im[i] = 0; }
    fourier(re, im, false);
    for (let k = 1; k < PIECE / 2; k++) binsPa2[k]! += 2 * (re[k]! ** 2 + im[k]! ** 2) / (PIECE * windowPower * pieces);
  }
  const powerPa2 = samples.reduce((sum, x) => sum + x * x, 0) / Math.max(1, samples.length), bands = new Float64Array(8);
  binsPa2.forEach((power, k) => { const b = bandAt(k * stepHz); if (b >= 0) bands[b]! += power; });
  return { powerPa2, bandsPa2: bandsOf(b => bands[b]!), stepHz, binsPa2 };
}
export function loudestHz({ binsPa2, stepHz }: Spectrum): number {
  let k = 1;
  binsPa2.forEach((power, i) => { if (power > binsPa2[k]!) k = i; });
  const before = binsPa2[k - 1]!, at = binsPa2[k]!, after = binsPa2[k + 1] ?? 0, bend = before - 2 * at + after;
  return (k + (bend < 0 ? 0.5 * (before - after) / bend : 0)) * stepHz;
}
export function middleHz({ binsPa2, stepHz }: Spectrum): number {
  let sum = 0, all = 0;
  binsPa2.forEach((power, k) => { sum += k * stepHz * power; all += power; });
  return all > 0 ? sum / all : 0;
}
export const decibels = (powerPa2: number, againstPa: number): number => 10 * Math.log10(powerPa2 / againstPa ** 2);
