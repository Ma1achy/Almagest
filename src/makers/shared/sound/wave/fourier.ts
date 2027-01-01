import { fft1dStrided } from '../../../../core/math/fourier/fft';

export function fourier(re: Float64Array, im: Float64Array, back: boolean) {
  fft1dStrided(re, im, 0, 1, re.length, back);
}
