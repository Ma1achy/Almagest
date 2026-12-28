import { turn } from '../../core/math/det';

const angle = { s: 0, c: 0 };

// source: spherical Bessel functions j0 = sin(x)/x and j1 = (j0 - cos(x))/x, Maclaurin series near zero.
export function sphericalBessel(x: number, out: { j0: number; j1: number }) {
  if (x >= 1e-3) turn(x / (2 * Math.PI), angle);
  out.j0 = x < 1e-3 ? 1 - x * x / 6 : angle.s / x;
  out.j1 = x < 1e-2 ? x / 3 * (1 - x * x / 10) : (out.j0 - angle.c) / x;
}
