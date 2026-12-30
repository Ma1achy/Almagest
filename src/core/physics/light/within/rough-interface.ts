import { cos, log } from '../../../math/det';
import { slopesHide } from '../../matter/hapke.twin';
import { fresnel } from '../fresnel.twin';

// source: Cox & Munk (1954) isotropic Gaussian slopes. Walter et al. (2007) projected microfacet area and separable Smith masking.
export function roughInterfaceReflectance(
  cosine: number, index: number, meanSquareSlope: number, rings: number, bearings: number,
): number {
  if (meanSquareSlope === 0) return fresnel(cosine, index);
  const horizontal = Math.sqrt(1 - cosine * cosine);
  const slopeDeviation = Math.sqrt(meanSquareSlope / 2);
  let incident = 0;
  let reflected = 0;
  for (let bearing = 0; bearing < bearings; bearing++) {
    const across = cos(2 * Math.PI * (bearing + 0.5) / bearings);
    for (let ring = 0; ring < rings; ring++) {
      const slope = Math.sqrt(-meanSquareSlope * log((ring + 0.5) / rings));
      const projected = cosine + horizontal * slope * across;
      if (projected <= 0) continue;
      incident += projected;
      const normalZ = 1 / Math.sqrt(1 + slope * slope);
      const facetCosine = projected * normalZ;
      const outgoing = 2 * facetCosine * normalZ - cosine;
      if (outgoing <= 0) continue;
      reflected += projected * fresnel(facetCosine, index) / (1 + slopesHide(outgoing, slopeDeviation));
    }
  }
  return reflected / incident;
}
