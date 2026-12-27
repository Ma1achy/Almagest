/**
 * Line spectra of stored flows (engine/volume/flow.ts): each kind is three groups, one per light channel
 * of a piece. A new kind of object adds its groups to FLOW_SPECTRA and names them in its file.
 *
 * `shock`: line light of gas cooling behind the shocks of a young star's jet, in the three groups
 * a stored flow carries (engine/volume/flow.ts): hydrogen, singly ionised and neutral metals,
 * doubly ionised oxygen. The solver splits each cell's lost heat among them by the
 * temperature it left at; the ratios inside a group are fixed here.
 *
 * [rest wavelength um, share of the group's energy]. Hydrogen is Case B at 10^4 K; the
 * forbidden lines follow the usual spectra of Herbig-Haro objects, rounded from memory
 * (PRIOR, +-50%), except pairs from one upper level, which are atomic constants.
 * Missing: Lyman alpha, molecular hydrogen, and every continuum.
 */
type Groups = readonly (readonly (readonly [number, number])[])[];
const SHOCK: Groups = [
  norm([[.65647, 1], [.48627, .35], [.43417, .164], [.41029, .09], [1.28216, .057], [1.87561, .118], [2.16612, .0097]]),
  norm([[.67183, .85], [.67327, 1], [.63020, .65], [.63655, .21], [.65853, .45], [.65499, .15], [.40698, .2],
    [.37284, .45], [.51998, .1], [1.25702, .3], [1.64400, .24]]),
  norm([[.50082, .749], [.49603, .251], [.43642, .03]]),
];
/**
 * Light of electrons in the field of a radio galaxy's jets: no lines but a continuum, stored as L_nu at three frequencies (tools/objects/jets-2/radio.py). Between them it is read along its
 * power law; past them the slope of fresh gas holds [A]. Shorter than SHORTEST it gives nothing: how far the electrons reach there is not in the pieces.
 * The light of a piece, FlowSpec.lumLsun, is here nu L_nu at 1.4 GHz as if all three groups sent there.
 */
export const RADIO = { ghz: [.15, 1.4, 8], slope: .65, shortestUm: 3000 } as const;
const um = (ghz: number) => 299792.458 / ghz;
/** Weight of each stored frequency in L_nu at a rest wavelength, um. */
export function radioWeights(restUm: number): [number, number, number] {
  if (!(restUm >= RADIO.shortestUm)) return [0, 0, 0];
  const nu = um(restUm), x = Math.log(nu), at = RADIO.ghz.map(Math.log), i = x < at[1]! ? 0 : 1, f = Math.min(Math.max((x - at[i]!) / (at[i + 1]! - at[i]!), 0), 1), out: [number, number, number] = [0, 0, 0];
  out[i] = (1 - f) * (RADIO.ghz[i]! / nu) ** RADIO.slope; out[i + 1] = f * (RADIO.ghz[i + 1]! / nu) ** RADIO.slope; return out;
}
export const FLOW_SPECTRA = { shock: SHOCK, radio: RADIO.ghz.map(g => [[um(g), 1]] as const) } as const satisfies Record<string, Groups>;
export type FlowSpectrum = keyof typeof FLOW_SPECTRA;
/** Place of a spectrum in the band buffer and in a packet's fourth score. */
export const flowSpectrumIndex = (name: FlowSpectrum) => Object.keys(FLOW_SPECTRA).indexOf(name);
function norm(lines: [number, number][]): [number, number][] {
  const sum = lines.reduce((s, l) => s + l[1], 0);
  return lines.map(([um, share]) => [um, share / sum]);
}
