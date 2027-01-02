import { cross, scale, unit, type Vector3 } from '../../../../core/math/vec';
import { WindWaveField } from '../../../simulate/motion/plant';

export const WIND_WAVES = 26;
const HEAD = 4, BACK = HEAD + 8 * WIND_WAVES;
export const WIND_FLOATS = BACK + 2 * WIND_WAVES;
const TURN = 2 * Math.PI;

export function windWords(wind: WindWaveField | undefined, eyeM: Readonly<Vector3>, timeS: number, sinceS = 0): Float32Array<ArrayBuffer> {
  const out = new Float32Array(WIND_FLOATS);
  if (!wind) return out;
  const up = unit([...eyeM]), east = unit(cross(Math.abs(up[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], up)), north = cross(up, east);
  const laid = ([x, y]: readonly number[]): Vector3 => { const a = scale(east, x!), b = scale(north, y!); return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; };
  out.set([...laid(wind.meanMps), wind.waves.length]);
  wind.waves.forEach(({ k, omegaRadPerS, amp, phaseRad }, i) => {
    const way = laid(k), phase = way[0] * eyeM[0] + way[1] * eyeM[1] + way[2] * eyeM[2] - omegaRadPerS * timeS + phaseRad;
    out.set([...way, omegaRadPerS, ...laid(amp), phase - TURN * Math.floor(phase / TURN)], HEAD + 8 * i);
    out.set([Math.cos(omegaRadPerS * sinceS), Math.sin(omegaRadPerS * sinceS)], BACK + 2 * i);
  });
  return out;
}

// source: OURS, a light breeze over a wood, Beaufort 2, with the gusts of rough country
export const breeze = (seed: number): WindWaveField => new WindWaveField(3, TURN * ((seed * 0.618034) % 1), 0.35, 12, seed);
