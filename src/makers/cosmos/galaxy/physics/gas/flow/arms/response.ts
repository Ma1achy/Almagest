import * as det from '../../../../../../../core/math/det';
import { mark } from '../../../../../../../core/tape/start';
import { heldFile } from '../../../../../../../core/loading/held-file';
import { type ResponseTable, unpack } from './table';

// source: in Node, 30 ms and 5 MB for every worker that opened with the table in its own code, whether it made a galaxy or not
export const ARMS = heldFile('gas of spiral arms', () => new URL('../../data/roberts-table.txt', import.meta.url));

let cache: ResponseTable | undefined;
export function responseTable() {
  if (cache) return cache;
  mark('unpack arms');
  cache = unpack(new TextDecoder().decode(ARMS.loaded()));
  mark('arms ready');
  return cache;
}

export function armResponse(mach: number, qs: number, gamma: number, sin: number, omega: number, arms: number) {
  const { axes, peaks, profiles } = responseTable();
  const args = [Math.abs(mach), qs * arms / 2, gamma, sin, omega];
  const coords = axes.map((axis, k) => {
    const v = Math.max(axis[0]!, Math.min(axis.at(-1)!, args[k]!));
    let i = 0;
    while (i < axis.length - 2 && axis[i + 1]! < v) i++;
    const lo = axis[i]!, hi = axis[i + 1]!;
    return { i, t: k === 2 ? (v - lo) / (hi - lo) : det.log(v / lo) / det.log(hi / lo), n: axis.length };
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
    const peak = peaks[index]!, at = 64 * index;
    const angle = 2 * Math.PI * (peak + .5) / 64;
    re += w * det.cos(angle);
    im += w * det.sin(angle);
    for (let j = 0; j < 64; ++j) profile[j]! += profiles[at + ((j + peak) % 64)]! * w;
  }
  const mean = profile.reduce((s, x) => s + x) / 64;
  for (let j = 0; j < 64; ++j) profile[j]! /= mean;
  return { profile, peakPhase: det.atan2(im, re) };
}
