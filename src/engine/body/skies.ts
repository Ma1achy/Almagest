export const SKY_NAMES = { 'eclipse-total': 'Total eclipse over a coast', 'eclipse-close': 'Total eclipse, the gas about the sun', 'eclipse-diamond': 'Last bead of light before totality', 'eclipse-crescent': 'Sun as a crescent', 'suns-two': 'Two suns set over a coast' } as const;
export const SUN_K = 5772;
export interface OldSkyOver { suns: readonly (readonly [el: number, right: number, kelvin: number, light: number])[]; moon?: readonly [size: number, right: number, up: number]; pitch: number; wide: number; highM: number }
// source: eclipse.rec and twosuns.rec: az 318 with the sun at 305, az 309 with suns at 303 and 309. In partial eclipse as crescent.png: the moon half way out.
export const OLD_SKIES = {
  'eclipse-total': { suns: [[17, -13, SUN_K, 1]], moon: [1.045, 0, 0.01], pitch: 5, wide: 62, highM: 300 },
  'eclipse-close': { suns: [[17, 0, SUN_K, 1]], moon: [1.045, 0, 0.01], pitch: 17, wide: 5, highM: 300 },
  'eclipse-diamond': { suns: [[17, 0, SUN_K, 1]], moon: [1.045, 0.052, 0.01], pitch: 17, wide: 3, highM: 300 },
  'eclipse-crescent': { suns: [[17, 0, SUN_K, 1]], moon: [1.045, 0.62, 0.2], pitch: 17, wide: 3, highM: 300 },

  'suns-two': { suns: [[2.6, -6, 3900, 0.36], [7.2, 0, 6400, 0.6]], pitch: 1.5, wide: 34, highM: 300 },
} as const satisfies Record<keyof typeof SKY_NAMES, OldSkyOver>;
