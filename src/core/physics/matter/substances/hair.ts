import { pile } from './pile';

// source: PRIOR, absorption by the two pigments in red, green and blue: d'Eon 2011, from memory (cloud/animals-2, light/hair.rs).
// source: A coat is Kubelka and Munk's thick layer; how much of its pigment it shows is ours, set so that a red deer in summer sends back a quarter of the red light and a fourteenth of the blue.
export const HAIR_AT = [0.46, 0.55, 0.62] as const, DARK = [1.37, 0.697, 0.419] as const, RED = [1.05, 0.4, 0.187] as const, SEEN = 1.8, BARE = 0.03;
function taken(t: readonly [number, number, number], um: number): number {
  const i = um < HAIR_AT[1] ? 0 : 1, u = Math.log(um / HAIR_AT[i]) / Math.log(HAIR_AT[i + 1]! / HAIR_AT[i]);
  return Math.exp(Math.log(t[i]) + u * (Math.log(t[i + 1]!) - Math.log(t[i])));
}
export function sentByHair(dark: number, red: number, um: number, waterLoss = 0): number {
  const a = 1 + BARE + waterLoss + SEEN * (dark * taken(DARK, um) + red * taken(RED, um));
  return pile(a);
}
// source: the three hair designs in tables/base.ts
export const HAIR_DIAMETER_M = 6e-5;
export const HAIRS = { pale: [0.04, 0.3], red: [0.3, 4.5], dark: [6, 1.5] } as const;
const COAT_UM = [0.38, 0.42, 0.46, 0.5, 0.55, 0.62, 0.7, 0.85, 1.2, 1.4, 1.7, 1.95, 2.3, 3, 8], WET = [0, 0, 0, 0, 0, 0, 0, 0, 0.1, 0.5, 0.4, 1.2, 1.2, 5, 9];
export const hairLight = (h: keyof typeof HAIRS) => ({
  wavelengthUm: COAT_UM,
  sent: COAT_UM.map((um, i) => sentByHair(HAIRS[h][0], HAIRS[h][1], um, WET[i]!)),
});
