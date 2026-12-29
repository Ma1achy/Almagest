import source from '../data/roberts-table.json?raw';

export interface ResponseTable {
  axes: number[][];
  rows: number[][];
  sha256: string;
  massError: number;
  unconverged: number;
  limited: number;
}

let cache: ResponseTable | undefined;
export const responseTable = () => cache ??= JSON.parse(source) as ResponseTable;

// Interpolate on the physical grid. Register each peak before mixing
// profiles so a shock crossing phase zero does not split into two lanes.
export function armResponse(mach: number, qs: number, gamma: number, sin: number, omega: number, arms: number) {
  const { axes, rows } = responseTable();
  const args = [Math.abs(mach), qs * arms / 2, gamma, sin, omega];
  const coords = axes.map((axis, k) => {
    const v = Math.max(axis[0]!, Math.min(axis.at(-1)!, args[k]!));
    let i = 0;
    while (i < axis.length - 2 && axis[i + 1]! < v) i++;
    const lo = axis[i]!, hi = axis[i + 1]!;
    return { i, t: k === 2 ? (v - lo) / (hi - lo) : Math.log(v / lo) / Math.log(hi / lo), n: axis.length };
  });
  const profile = new Float64Array(64);
  let re = 0, im = 0;
  for (let mask = 0; mask < 32; mask++) {
    let index = 0, w = 1;
    for (let k = 0; k < coords.length; k++) {
      const { i, n, t } = coords[k]!, bit = (mask >> k) & 1;
      index = index * n + i + bit;
      w *= bit ? t : 1 - t;
    }
    if (!w) continue;
    // Rows store crossing error, integral, peak, contrast, attained
    // forcing fraction, then 64 phase averages. Limited continuation
    // rows are diagnostics for the disabled candidate, not a new prior.
    const row = rows[index]!, peak = row[2]!;
    const angle = 2 * Math.PI * (peak + .5) / 64;
    re += w * Math.cos(angle);
    im += w * Math.sin(angle);
    for (let j = 0; j < 64; ++j) profile[j]! += row[5 + ((j + peak) % 64)]! * w;
  }
  const mean = profile.reduce((s, x) => s + x) / 64;
  for (let j = 0; j < 64; ++j) profile[j]! /= mean;
  return { profile, peakPhase: Math.atan2(im, re) };
}
