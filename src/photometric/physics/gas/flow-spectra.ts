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
export const FLOW_SPECTRA = { shock: SHOCK } as const satisfies Record<string, Groups>;
export type FlowSpectrum = keyof typeof FLOW_SPECTRA;
/** Place of a spectrum in the band buffer and in a packet's fourth score. */
export const flowSpectrumIndex = (name: FlowSpectrum) => Object.keys(FLOW_SPECTRA).indexOf(name);
function norm(lines: [number, number][]): [number, number][] {
  const sum = lines.reduce((s, l) => s + l[1], 0);
  return lines.map(([um, share]) => [um, share / sum]);
}
