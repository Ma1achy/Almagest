import { astronomicalUnitM, solarRadiusM } from '../../../core/physics/constants';
import { radiance } from '../../../core/physics/light/planck';
import { mean3, type Bands } from '../../../core/physics/light/emission/bands';

export const SUN_SR = Math.PI * (solarRadiusM / astronomicalUnitM) ** 2;
export const sunIn = (bands: Bands): number[] => mean3(bands, x => radiance(5772, x, bands.z)).map(x => x * SUN_SR);
