import * as det from '../../../../../../core/math/det';
import { birthSites } from '../../../generator';
import { goldenStep, molecularSite, random } from '../clouds';
import type { AnalyticDiscGas } from '../field';
import { bins, turn } from './azimuth';
import { azimuth, modulation, radialPair } from './columns';

export const birthSite = (field: AnalyticDiscGas, index: number, seed: number): { readonly r: number; readonly phi: number; readonly ridge: number } =>
  birthSites(field.frame.params) === 'ridge' ? molecularSite(field, index, seed, true) : columnSite(field, index, seed);

function columnSite(field: AnalyticDiscGas, index: number, seed: number) {
  const { tables } = field;
  const exponential = -det.log(Math.max(1e-10, random(seed, index, 7) * random(seed, index, 8)));
  const r = tables.profiles.molecularRadius((1 + exponential) * det.exp(-exponential), tables.profiles.lH2 * exponential);
  const ring = radialPair(tables, r);
  const rank = (random(seed, 0, 1) + index * goldenStep) % 1;
  // source: A centred triangular basis is the convolution of two equal-width uniform kernels.
  const phi = azimuth(ring, false, rank) + ring.a.hand * (random(seed, index, 12) - .5) * turn / bins;
  let peak = 0;
  for (let i = 0; i < bins; i++) peak = Math.max(peak, (1 - ring.f) * ring.a.H2[i]! + ring.f * ring.b.H2[i]!);
  return { r, phi, ridge: modulation(ring, 'H2', phi) / peak };
}
