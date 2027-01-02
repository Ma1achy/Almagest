// source: GALEX, SDSS and Webb's F200W, which stands for K, in micrometres; the light in them is integrated over the filters, and for u and z read at the one wavelength
export const BANDS = { fuv: 0.1539, nuv: 0.2316, u: 0.355, g: 0.4686, r: 0.6166, i: 0.748, z: 0.893, k: 1.99 } as const;
export type Band = keyof typeof BANDS;
export const BAND_NAMES = Object.keys(BANDS) as Band[];
export const BAND_COUNT = BAND_NAMES.length;
