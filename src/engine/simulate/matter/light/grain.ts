import { fresnel } from '../../../../core/physics/light/fresnel.twin';
import { optics } from './front';

// source: projected solid angle integral of unpolarised Fresnel over isotropic incident radiance, composite Simpson quadrature.
export function grainReturn(indexRatio: number, intervals = 16): number {
  if (indexRatio < 1) return 1 - indexRatio ** 2 * (1 - grainReturn(1 / indexRatio, intervals));
  let sum = fresnel(1, indexRatio);
  for (let i = 1; i < intervals; i++) {
    const cosine = i / intervals;
    sum += (i % 2 ? 4 : 2) * cosine * fresnel(cosine, indexRatio);
  }
  return 2 * sum / (3 * intervals);
}

export function wetScatterRatio(index: number): number {
  return grainReturn(index / optics.WATER_INDEX) / grainReturn(index);
}
