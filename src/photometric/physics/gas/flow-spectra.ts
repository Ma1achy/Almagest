/**
 * Line spectra of stored flows (volume/flow.ts): each kind is three groups, one per light channel
 * of a piece. A new kind of object adds its groups to FLOW_SPECTRA and names them in its file.
 *
 * `shock`: line light of gas cooling behind the shocks of a young star's jet, in the three groups
 * a stored flow carries (volume/flow.ts): hydrogen, singly ionised and neutral metals,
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
 * Light of electrons in the field of a galaxy's jets: no lines but a continuum, stored at three frequencies as L_nu over the power law of fresh gas (tools/objects/jets-2/radio.py: fresh gas has
 * the same number in all three, old gas less in the higher ones). The law is put back here, from the middle frequency; between the three the share is read along log nu, past them the nearest holds [A], and outside `um` it gives nothing: how the light runs from 3 mm to 3 um, and shorter than .2 um, is not in the pieces.
 * `radio` is for the radio bands, `synchrotron` for the same electrons in visible light (the jet of M87).
 * The light of a piece, FlowSpec.lumLsun, is here nu L_nu at the middle frequency as if all three groups sent there.
 */
export const CONTINUA = {
  radio: { ghz: [.15, 1.4, 8], slope: .65, um: [3000, Infinity] },
  synchrotron: { ghz: [4.76e5, 5.55e5, 6.67e5], slope: .65, um: [.2, 3] },
} as const;
export type Continuum = keyof typeof CONTINUA;
export const RADIO = CONTINUA.radio;
const um = (ghz: number) => 299792.458 / ghz;
/** Weight of each stored share in L_nu at a rest wavelength, um. */
export function continuumWeights(kind: Continuum, restUm: number): [number, number, number] {
  const { ghz, slope, um: [short, long] } = CONTINUA[kind];
  if (!(restUm >= short && restUm <= long)) return [0, 0, 0];
  const nu = um(restUm), x = Math.log(nu), at = ghz.map(Math.log), i = x < at[1]! ? 0 : 1, f = Math.min(Math.max((x - at[i]!) / (at[i + 1]! - at[i]!), 0), 1), out: [number, number, number] = [0, 0, 0];
  const law = (ghz[1] / nu) ** slope; out[i] = (1 - f) * law; out[i + 1] = f * law; return out;
}
const groups = (kind: Continuum) => CONTINUA[kind].ghz.map(g => [[um(g), 1]] as const);
export const FLOW_SPECTRA = { shock: SHOCK, radio: groups('radio'), synchrotron: groups('synchrotron') } as const satisfies Record<string, Groups>;
export type FlowSpectrum = keyof typeof FLOW_SPECTRA;
/** Place of a spectrum in the band buffer and in a packet's fourth score. */
export const flowSpectrumIndex = (name: FlowSpectrum) => Object.keys(FLOW_SPECTRA).indexOf(name);
function norm(lines: [number, number][]): [number, number][] {
  const sum = lines.reduce((s, l) => s + l[1], 0);
  return lines.map(([um, share]) => [um, share / sum]);
}
