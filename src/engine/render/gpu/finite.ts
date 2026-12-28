import { RADIATIVE_SPLAT_3D_FLOATS, Word } from '../../../generated/abi.gen';

export function sanitise(values: Float32Array, notice: (message: string) => void, stats?: {nonFiniteCount: number}) {
  let count = 0;
  for (let i = 0; i < values.length; i++) {
    if (!Number.isFinite(values[i])) {
      values[i] = 0;
      count++;
    }
  }
  if (stats) stats.nonFiniteCount += count;
  if (count) notice('Non-finite pixel or colour values detected and replaced with zero.');
  return values;
}

export function sanitiseSplats(data: Float32Array, count: number, notice: (message: string) => void) {
  let invalid = false;
  for (let i = 0; i < count * RADIATIVE_SPLAT_3D_FLOATS; i += RADIATIVE_SPLAT_3D_FLOATS) {
    for (let j = 0; j <= Word.log_amp; j++) {
      if (j === Word.meta || Number.isFinite(data[i+j])) continue;
      invalid = true;
      data[i+j] = 0;
      data[i+Word.log_amp] = -80;
    }
  }
  if (invalid) notice('Non-finite splats detected and suppressed.');
}
