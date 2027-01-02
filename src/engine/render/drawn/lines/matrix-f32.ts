import type { Mat2 } from './camera';

const f = Math.fround;

export const multiplyMat2F32 = (a: Mat2, b: Mat2): Mat2 => [
  f(f(a[0] * b[0]) + f(a[2] * b[1])),
  f(f(a[1] * b[0]) + f(a[3] * b[1])),
  f(f(a[0] * b[2]) + f(a[2] * b[3])),
  f(f(a[1] * b[2]) + f(a[3] * b[3])),
];
