import { log1p } from '../../math/det';

// source: Navarro, Frenk & White 1997 enclosed mass, x = r/r_s. Expand the difference near zero.
export function nfwIntegral(x: number): number {
  if (x >= 0.01) return log1p(x) - x / (1 + x);
  let sum = 9 / 10;
  for (let n = 8; n >= 1; --n) sum = n / (n + 1) - x * sum;
  return x * x * sum;
}
