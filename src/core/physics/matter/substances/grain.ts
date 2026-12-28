import { absorbingShare } from '../../light/front.twin';

// source: Hapke (1981) slab grain single-scattering albedo
export function slabSingleScatter(refractiveIndex: number, alphaCm: number, wavelengthUm: number, grainUm: number, maxOuter = 1): number {
  const k = alphaCm * wavelengthUm * 1e-4 / (4 * Math.PI);
  const fresnel = absorbingShare(refractiveIndex, k);
  const outerReflect = Math.min(maxOuter, fresnel + 0.05);
  const innerReflect = 1 - 4 / (refractiveIndex * (refractiveIndex + 1) ** 2);
  const transmit = Math.exp(-alphaCm * grainUm * 1e-4);
  return outerReflect + (1 - outerReflect) * (1 - innerReflect) * transmit / (1 - innerReflect * transmit);
}
