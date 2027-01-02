// source: Hensley & Draine (2021) Table 2 ISM totals, ppm of H.
import * as det from '../../../math/det';
import HD21_ISM from './ism-ppm.json';

// source: Rémy-Ruyer et al. (2014), arXiv:1312.3442.
export const SOLAR_OH = 8.69;
export const ISM_OFFSET = 12 + det.log10(HD21_ISM.O * 1e-6) - SOLAR_OH;
