import * as det from '../../core/math/det';
import { defaultCosmology } from '../../core/physics/cosmology';
import { openCatalogue } from './index';
import { KNOTS } from '../interface';
import { hydrogen, lightAt } from '../time/light';
import { magnitudeOfNmgy } from '../units';
import { dimming } from '../sky/index';

// source: Hubble F606W counts (error 0.06 dex ESTIMATE)
export const HUBBLE: readonly [magnitude: number, log: number, error: number][] = [[23.5, 4.594, .08], [24.5, 4.864, .06], [25.5, 5.134, .06], [26.5, 5.404, .06], [27.5, 5.674, .06], [28.5, 5.94, .1]];
// source: tools/studies/objects/universe/counts.ts, shell volume d(chi³)/3 with samples interpolated in log(1+z).
export function countBins(um: number, edges: readonly number[], sky = openCatalogue()): number[] {
  const out = edges.slice(1).map(() => 0);
  for (let k = 0; k < KNOTS.length - 1; k++) {
    if (um / (1 + KNOTS[k]!) < .0912) break;
    const lo = det.log1p(KNOTS[k]!), hi = det.log1p(KNOTS[k + 1]!);
    const parts = k ? 6 : 40, at = (f: number) => det.expm1(lo + (hi - lo) * f);
    const early = sky.sampleAt(k + 1), late = sky.sampleAt(k);
    for (let j = 0; j < parts; j++) {
      const f = (j + .5) / parts, z = at(f), rest = um / (1 + z);
      if (rest < .0912) continue;
      const volume = (det.whole(defaultCosmology().comovingMpc(at((j + 1) / parts)), 3) - det.whole(defaultCosmology().comovingMpc(at(j / parts)), 3)) / 3 * det.whole(Math.PI / 180, 2);
      const flux = dimming(defaultCosmology().comovingMpc(z), z) * hydrogen(um, z);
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
