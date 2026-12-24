/**
 * The colour of hair from its two pigments. A coat sends back what is left after light has gone through many hairs that throw it about (Kubelka and Munk's thick layer).
 * Absorption by pigment: the table of d'Eon 2011 for red, green and blue as typed from memory in animals-2/light/hair.rs; how much of it a coat shows is ours, set so that the summer
 * coat of a red deer sends back about a quarter of the red light and a fourteenth of the blue.
 */
const UM = [0.46, 0.55, 0.62] as const, DARK = [1.37, 0.697, 0.419] as const, RED = [1.05, 0.4, 0.187] as const, SEEN = 1.8, BARE = 0.03;
/** For each hair radius, at a wavelength, um. Between the three straight in logarithms, and on beyond them. */
function taken(t: readonly [number, number, number], um: number): number {
  const i = um < UM[1] ? 0 : 1, u = Math.log(um / UM[i]) / Math.log(UM[i + 1]! / UM[i]);
  return Math.exp(Math.log(t[i]) + u * (Math.log(t[i + 1]!) - Math.log(t[i])));
}
export function sentByHair(dark: number, red: number, um: number): number { const a = 1 + BARE + SEEN * (dark * taken(DARK, um) + red * taken(RED, um)); return a - Math.sqrt(a * a - 1); }
/** The three hairs that every coat is mixed from: doses of dark and red pigment. */
export const HAIRS = { pale: [0.04, 0.3], red: [0.3, 4.5], dark: [6, 1.5] } as const;
const HAIR_UM = [0.38, 0.42, 0.46, 0.5, 0.55, 0.62, 0.7, 0.85, 1.2, 1.4, 1.7, 1.95, 2.3, 3, 8], WET = [0, 0, 0, 0, 0, 0, 0, 0, 0.1, 0.5, 0.4, 1.2, 1.2, 5, 9];
export const hairSubstance = (h: keyof typeof HAIRS) => ({ um: HAIR_UM, sent: HAIR_UM.map((um, i) => { const a = 1 + BARE + WET[i]! + SEEN * (HAIRS[h][0] * taken(DARK, um) + HAIRS[h][1] * taken(RED, um)); return a - Math.sqrt(a * a - 1); }) });

const STEPS = 32, SPLIT = 24;
let table: Uint32Array | undefined;
/** Shares of pale, red and dark hair, 8 bits each, that come nearest to a hair with these doses, over their roots from 0 to 8. */
function shares(): Uint32Array {
  if (table) return table;
  const own = (['pale', 'red', 'dark'] as const).map(h => UM.map(um => sentByHair(HAIRS[h][0], HAIRS[h][1], um))) as [number[], number[], number[]];
  return table = Uint32Array.from({ length: STEPS * STEPS }, (_, k) => {
    const dose = (i: number) => 8 * (i / (STEPS - 1)) ** 2, want = UM.map(um => Math.sqrt(sentByHair(dose(k % STEPS), dose(Math.floor(k / STEPS)), um)));
    let best = Infinity, at = 0;
    for (let i = 0; i <= SPLIT; i++) for (let j = 0; j <= SPLIT - i; j++) {
      const p = i / SPLIT, r = j / SPLIT, d = 1 - p - r, off = want.reduce((a, w, c) => a + (Math.sqrt(p * own[0][c]! + r * own[1][c]! + d * own[2][c]!) - w) ** 2, 0);
      if (off < best) { best = off; at = Math.round(255 * p) | Math.round(255 * r) << 8 | Math.round(255 * d) << 16; }
    }
    return at;
  });
}
/** A coat word of the builder (dark, red, bareness, length) as the shader wants it: shares of the three hairs, and bareness in the last byte. */
export function coatWord(w: number): number {
  const t = shares(), i = (b: number) => Math.round(b / 255 * (STEPS - 1));
  return (t[i(w >>> 8 & 255) * STEPS + i(w & 255)]! | (w >>> 16 & 255) << 24) >>> 0;
}
