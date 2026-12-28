import { lightSpeedMS } from '../../../../core/physics/constants';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { lineShare } from '../../../../core/physics/light/emission/lines';
import { lineShare as hydrogenShare } from '../sun/hydrogen';

// source: cloud/stars-look-3
export const FAMILIES = [.0304, .0171, .0193, .0211, .0094] as const;
export const COLUMN = 100 / (lightSpeedMS / .0171e-6 * .14) / 3.631e-32;
export const familyLight = (bands: Bands): Vector3[] => FAMILIES.map(um => lineShare(bands, [[um, um / .0171]]));
export const showsHot = (bands: Bands) => familyLight(bands).some(v => Math.max(...v) > .02);
export const showsLine = (bands: Bands) => [0, 1, 2].some(c => hydrogenShare(bands, c) > .2);
