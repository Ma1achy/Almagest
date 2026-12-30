import { bandsOf } from '../../../makers/shared/sound/wave/bands';
import type { TracedPath } from './paths/straight';

// source: ISO 9613-2:1996 table A.1, dense foliage attenuation in dB at 10–20 m and dB/m from 20 to 200 m, octave centres 63 Hz to 8 kHz.
const firstDb = [0, 0, 1, 1, 1, 1, 2, 3];
const perM = [0.02, 0.03, 0.04, 0.05, 0.06, 0.08, 0.09, 0.12];

export function throughFoliage(path: TracedPath, depthM: number): TracedPath {
  if (depthM < 10) return path;
  const gain = bandsOf(b => {
    const lossDb = depthM < 20 ? firstDb[b]! : perM[b]! * Math.min(200, depthM);
    return path.gain[b]! * 10 ** (-lossDb / 10);
  });
  return { ...path, gain, why: path.why + ', through ' + depthM.toFixed(1) + ' m of foliage' };
}
