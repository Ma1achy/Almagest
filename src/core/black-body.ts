/**
 * The black-body law, for everything warm. Heat has one law; what differs here is the unit asked for and the last digits of hc/k that each maker was
 * accepted with (14387.77, .769, .8 or 14388 um K), which move the last bits and so stay as they were. New code asks `radiance` of photometric/body/planck.ts. It imports nothing.
 */

/** W m-2 sr-1 for each um of wavelength; nothing under 2 K. Land, lava and their skies. */
export const radiancePerUm = (um: number, T: number): number => (T < 2 ? 0 : 1.191043e8 / (um ** 5 * Math.expm1(14387.77 / (um * T))));

// The form of the law alone, any scale: for ratios and for white.
/** Energy for each nm, wavelength in nm. Pigments and leaves. */
export const formPerNm = (nm: number, T: number): number => 1 / (nm ** 5 * (Math.exp(1.4388e7 / (nm * T)) - 1));
/** Energy for each um. Embers and lamps of old peoples. */
export const formPerUm = (um: number, T: number): number => um ** -5 / (Math.exp(14387.8 / (um * T)) - 1);
/** Energy for each hertz, as what it is divided by: tone, weather. */
export const underPerHertz = (um: number, T: number): number => um ** 3 * Math.expm1(14387.769 / (um * T));
/** Energy for each hertz. Colours of bands. */
export const formPerHertz = (um: number, T: number): number => um ** -3 / Math.expm1(14387.77 / (um * T));
/** Colour of glowing matter in the three old waves (0.61, 0.55 and 0.465 um): its light over that of red at 1250 K. */
export const ember = (T: number): [number, number, number] => { const r = formPerUm(0.61, 1250); return [formPerUm(0.61, T) / r, formPerUm(0.55, T) / r, formPerUm(0.465, T) / r]; };
