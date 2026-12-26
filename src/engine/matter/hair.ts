/**
 * The colour of hair from its two pigments. A coat sends back what is left after light has gone through many hairs that throw it about (Kubelka and Munk's thick layer).
 * Absorption by pigment: the table of d'Eon 2011 for red, green and blue as typed from memory in makers/fauna/cast/core/animals-2/light/hair.rs; how much of it a coat shows is ours, set so that the summer
 * coat of a red deer sends back about a quarter of the red light and a fourteenth of the blue.
 */
export const HAIR_AT = [0.46, 0.55, 0.62] as const, DARK = [1.37, 0.697, 0.419] as const, RED = [1.05, 0.4, 0.187] as const, SEEN = 1.8, BARE = 0.03;
/** For each hair radius, at a wavelength, um. Between the three straight in logarithms, and on beyond them. */
function taken(t: readonly [number, number, number], um: number): number {
  const i = um < HAIR_AT[1] ? 0 : 1, u = Math.log(um / HAIR_AT[i]) / Math.log(HAIR_AT[i + 1]! / HAIR_AT[i]);
  return Math.exp(Math.log(t[i]) + u * (Math.log(t[i + 1]!) - Math.log(t[i])));
}
/** What a coat of hair with these doses sends back at a wavelength, um. */
export function sentByHair(dark: number, red: number, um: number): number { const a = 1 + BARE + SEEN * (dark * taken(DARK, um) + red * taken(RED, um)); return a - Math.sqrt(a * a - 1); }
/** The three hairs that every coat is mixed from: doses of dark and red pigment. */
export const HAIRS = { pale: [0.04, 0.3], red: [0.3, 4.5], dark: [6, 1.5] } as const;
const COAT_UM = [0.38, 0.42, 0.46, 0.5, 0.55, 0.62, 0.7, 0.85, 1.2, 1.4, 1.7, 1.95, 2.3, 3, 8], WET = [0, 0, 0, 0, 0, 0, 0, 0, 0.1, 0.5, 0.4, 1.2, 1.2, 5, 9];
export const hairSubstance = (h: keyof typeof HAIRS) => ({ um: COAT_UM, sent: COAT_UM.map((um, i) => { const a = 1 + BARE + WET[i]! + SEEN * (HAIRS[h][0] * taken(DARK, um) + HAIRS[h][1] * taken(RED, um)); return a - Math.sqrt(a * a - 1); }) });
