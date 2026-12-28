import { erfc } from './erf.twin';
export { erf, erfc } from './erf.twin';

// source: NIST DLMF 7.1, normal distribution.
export const normalCdf = (x: number) => 0.5 * erfc(-x / Math.SQRT2);
