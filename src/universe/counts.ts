/** How many galaxies a piece of sky holds, from the census and the numbers of haloes alone, without the web: the mean the catalogue's own lists scatter about. */
import { zAtChi } from './cosmology';
import { openCatalogue } from './catalogue';
import { KNOTS } from './interface';
import { hydrogen, lightAt } from './light';
import { magnitudeOfNmgy } from './units';

/**
 * Hubble's counts in F606W: magnitude, log10 of galaxies a square degree and magnitude, and its error. The first engine's deep field was held to the same line, 0.27 dex a magnitude
 * between 23.5 and 28.4 with 1,313,400 a square degree in all from 23.5 to 28.5. The errors are assumed: 0.06 dex, more where the line is carried on.
 */
export const HUBBLE: readonly [magnitude: number, log: number, error: number][] = [[23.5, 4.594, .08], [24.5, 4.864, .06], [25.5, 5.134, .06], [26.5, 5.404, .06], [27.5, 5.674, .06], [28.5, 5.94, .1]];
const NMGY = 1380.384265e-6;
let chi: number[] | undefined;
const chiOf = (z: number) => { let a = 0, b = 14200; for (let i = 0; i < 50; i++) { const m = (a + b) / 2; if (zAtChi(m) < z) a = m; else b = m; } return (a + b) / 2; };
/** Galaxies a square degree and magnitude at these magnitudes (a bin of one magnitude round each) and this wavelength, um. */
export function fieldCounts(um: number, magnitudes: readonly number[], sky = openCatalogue()): number[] {
  const out = magnitudes.map(() => 0); chi ??= Array.from(KNOTS, chiOf);
  for (let k = 1; k < KNOTS.length - 1 && KNOTS[k]! < 12; k++) {
    const { light, weight } = sky.sampleAt(k), z = KNOTS[k]!, d = chi[k]!, volume = d * d * (chi[k + 1]! - chi[k - 1]!) / 2 * (Math.PI / 180) ** 2, rest = um / (1 + z), through = hydrogen(um, z);
    if (rest < .0912) continue;
    for (let i = 0; i < weight.length; i++) { const m = magnitudeOfNmgy(NMGY * lightAt(light, 8 * i, rest) * through / (d * d * (1 + z))); magnitudes.forEach((c, j) => { if (m >= c - .5 && m < c + .5) out[j]! += weight[i]! * volume; }); }
  }
  return out;
}
