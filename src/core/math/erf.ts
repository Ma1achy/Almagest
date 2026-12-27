// Abramowitz & Stegun 7.1.26, |error| < 1.5e-7.
export function erf(x: number) {
  const t = 1 / (1 + .3275911 * Math.abs(x));
  const y = 1 - t * (.254829592 + t * (-.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-x * x);
  return Math.sign(x) * y;
}
