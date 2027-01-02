import * as det from '../../../../core/math/det';
const absMoment = Float64Array.from({ length: 25 }, (_, k) => {
  let sum = 0;
  for (let j = -24; j <= 24; j++)
    sum += Math.abs(k + j) / 4 * det.exp(-((j * j)) / 32) / (4 * Math.sqrt(2 * Math.PI));
  return sum;
});

export function heightMoment(z: number, sigma: number) {
  const t = Math.abs(z) * 4 / sigma;
  if (t >= 24 || !sigma) return Math.abs(z) * absMoment[24]! / 6;
  const i = Math.floor(t);
  return sigma * (absMoment[i]! + (t - i) * (absMoment[i + 1]! - absMoment[i]!));
}

export const HEIGHT_STARS = 8192;
