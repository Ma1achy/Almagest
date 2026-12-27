/** How many galaxies a piece of sky holds, from the census and the numbers of haloes alone, without the web: the mean the catalogue's own lists scatter about. */
import { chiAt } from '../time/cosmology';
import { openCatalogue } from './index';
import { KNOTS } from '../interface';
import { hydrogen, lightAt } from '../time/light';
import { magnitudeOfNmgy } from '../units';
import { dimming } from '../sky/index';

/**
 * Hubble's counts in F606W: magnitude, log10 of galaxies a square degree and magnitude, and its error. The first engine's deep field was held to the same line, 0.27 dex a magnitude
 * between 23.5 and 28.4 with 1,313,400 a square degree in all from 23.5 to 28.5. The errors are assumed: 0.06 dex, more where the line is carried on.
 */
export const HUBBLE: readonly [magnitude: number, log: number, error: number][] = [[23.5, 4.594, .08], [24.5, 4.864, .06], [25.5, 5.134, .06], [26.5, 5.404, .06], [27.5, 5.674, .06], [28.5, 5.94, .1]];
// source: tools/objects/universe/counts.ts, shell volume d(chi³)/3 with samples interpolated in log(1+z).
export function countBins(um: number, edges: readonly number[], sky = openCatalogue()): number[] {
  const out = edges.slice(1).map(() => 0);
  for (let k = 0; k < KNOTS.length - 1; k++) {
    if (um / (1 + KNOTS[k]!) < .0912) break;
    const lo = Math.log1p(KNOTS[k]!), hi = Math.log1p(KNOTS[k + 1]!);
    const parts = k ? 6 : 40, at = (f: number) => Math.expm1(lo + (hi - lo) * f);
    const early = sky.sampleAt(k + 1), late = sky.sampleAt(k);
    for (let j = 0; j < parts; j++) {
      const f = (j + .5) / parts, z = at(f), rest = um / (1 + z);
      if (rest < .0912) continue;
      const volume = (chiAt(at((j + 1) / parts)) ** 3 - chiAt(at(j / parts)) ** 3) / 3 * (Math.PI / 180) ** 2;
      const flux = dimming(chiAt(z), z) * hydrogen(um, z);
      for (const [{ light, weight }, share] of [[late, 1 - f], [early, f]] as const) {
        for (let i = 0; i < weight.length; i++) {
          const magnitude = magnitudeOfNmgy(flux * lightAt(light, 8 * i, rest));
          let b = 0;
          while (b < edges.length && magnitude >= edges[b]!) b++;
          if (b > 0 && b < edges.length) out[b - 1]! += weight[i]! * share * volume;
        }
      }
    }
  }
  return out;
}

export function fieldCounts(um: number, magnitudes: readonly number[], sky = openCatalogue()): number[] {
  const edges = [...new Set(magnitudes.flatMap(m => [m - .5, m + .5]))].sort((a, b) => a - b);
  const bins = countBins(um, edges, sky);
  return magnitudes.map(m => bins.slice(edges.indexOf(m - .5), edges.indexOf(m + .5)).reduce((a, b) => a + b, 0));
}
