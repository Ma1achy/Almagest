import { radiance } from '../../core/light/planck';
import type { Bands } from '../../core/light/bands';
import { mean3 } from '../matter/table';

export const SUN_SR = Math.PI * (6.957e8 / 1.495978707e11) ** 2;
export const sunIn = (bands: Bands): number[] => mean3(bands, x => radiance(5772, x, bands.z)).map(x => x * SUN_SR);
