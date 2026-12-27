import { SCENE_RD } from '../../../core/math/dynamics-units';
import { RADIATIVE_SPLAT_3D_FLOATS, Word, metaComponent, metaArchetype, VolumeKind, SplatComponent } from '../types';
import type { SplatBufferWriter } from '../subsystems/writer';

// Fixed quadrature weights for E|Z| in the G0 thin-light aperture.
// The sum of weighted absolute offsets is piecewise linear. Tabulate
// the 25 non-negative knots once instead of 49 samples per stellar splat.
const absMoment = Float64Array.from({ length: 25 }, (_, k) => {
  let sum = 0;
  for (let j = -24; j <= 24; j++)
    sum += Math.abs(k + j) / 4 * Math.exp(-(j ** 2) / 32) / (4 * Math.sqrt(2 * Math.PI));
  return sum;
});

function heightMoment(z: number, sigma: number) {
  const t = Math.abs(z) * 4 / sigma;
  if (t >= 24 || !sigma) return Math.abs(z) * absMoment[24]! / 6;
  const i = Math.floor(t);
  return sigma * (absMoment[i]! + (t - i) * (absMoment[i + 1]! - absMoment[i]!));
}

/** Adds one splat's light times height, and its light, if it is of the thin disc: G0's light-weighted aperture and thick-disc IDs. */
export function thinDisc(writer: SplatBufferWriter, i: number, lr: number, sum: [number, number]) {
  const o = i * RADIATIVE_SPLAT_3D_FLOATS, meta = writer.words[o + Word.meta]!;
  if (Math.abs(writer.buf[o]!) > 2.5 * SCENE_RD || metaArchetype(meta) !== VolumeKind.STELLAR ||
      metaComponent(meta) !== SplatComponent.DISC || writer.words[o + Word.seed_id]! % 5 === 0) return;
  const q = o + Word.quat, k = o + Word.scale;
  const [a, b, c, d] = [writer.buf[q]!, writer.buf[q + 1]!, writer.buf[q + 2]!, writer.buf[q + 3]!];
  const sigma = Math.hypot(2 * (a*c-b*d) * writer.buf[k]!, 2 * (b*c+a*d) * writer.buf[k+1]!,
    (1 - 2 * (a*a+b*b)) * writer.buf[k+2]!);
  sum[0] += lr * heightMoment(writer.buf[o + 2]!, sigma);
  sum[1] += lr;
}
/** Disc stars drawn ahead of everything else to find the disc's height. */
export const HEIGHT_STARS = 8192;
