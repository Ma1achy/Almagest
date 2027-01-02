// source: Henyey and Greenstein 1941, where measured grains send their light at one wavelength: a share by a narrow lobe, the rest by a wide one
export interface Thrown { readonly um: number; readonly narrow: number; readonly wide: number; readonly share: number }
// source: Chen-Chen, Perez-Hoyos and Sanchez-Lavega 2019, Icarus 330 (arXiv:1905.01074), dust over Gale crater from the sky pictures of Curiosity
export const ROCK_DUST_THROWS: Thrown = { um: 0.65, narrow: 0.889, wide: 0.094, share: 0.743 };
// source: Lemmon et al. 2024, PDS msl_tau_880: depth 0.400 +- 0.014 at 0.88 um, Curiosity sol 2635, Ls 131, Mars year 35; 0.373 at 0.55 um by the extinction of these grains
export const CLEAR_DUST_DEPTH = 0.373;
