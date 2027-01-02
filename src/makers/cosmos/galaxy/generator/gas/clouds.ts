// source: commit f69cebb74
import * as det from '../../../../../core/math/det';
import { shockSite } from '../../physics/gas/structure/shocks';
import { azimuth, radialPair } from '../../physics/gas/structure/columns';
import type { AnalyticDiscGas } from '../../physics/gas/field';


export function exponentialSite(field: AnalyticDiscGas, id: number, seed: number, random: (seed: number, id: number, lane: number) => number, goldenStep: number) {
  const t = field.tables;
  const r = -t.profiles.lH2 * det.log(Math.max(1e-10, random(seed, id, 7) * random(seed, id, 8)));
  const row = radialPair(t, r);
  const angle = azimuth(row, false, (random(seed, 0, 1) + id * goldenStep) % 1);
  const { phi, ridge, bend } = shockSite(field, r, angle, random(seed, id, 9) < .32, 0, id % 2, true);
  return { r, row, phi, ridge, bend };
}
