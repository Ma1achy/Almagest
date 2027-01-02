import * as det from '../../../../../../core/math/det';
import { lightSpeedKmS } from '../../../../../../core/physics/constants';
// source: ESTIMATE, Case B 10^4 K + Herbig-Haro ratios from memory (+-50%)
type Groups = readonly (readonly (readonly [number, number])[])[];
const SHOCK: Groups = [
  norm([[.65647, 1], [.48627, .35], [.43417, .164], [.41029, .09], [1.28216, .057], [1.87561, .118], [2.16612, .0097]]),
  norm([[.67183, .85], [.67327, 1], [.63020, .65], [.63655, .21], [.65853, .45], [.65499, .15], [.40698, .2],
    [.37284, .45], [.51998, .1], [1.25702, .3], [1.64400, .24]]),
  norm([[.50082, .749], [.49603, .251], [.43642, .03]]),
];
// source: tools/studies/objects/jets-2/radio.py; ESTIMATE past stored range
export const RADIO = { ghz: [.15, 1.4, 8], slope: .65, shortestUm: 3000 } as const;
const um = (ghz: number) => lightSpeedKmS / ghz;
export function radioWeights(restUm: number): [number, number, number] {
  if (!(restUm >= RADIO.shortestUm)) return [0, 0, 0];
  const nu = um(restUm),
    x = det.log(nu),
    at = RADIO.ghz.map(det.log),
    i = x < at[1]! ? 0 : 1,
    f = Math.min(Math.max((x - at[i]!) / (at[i + 1]! - at[i]!), 0), 1),
    out: [number, number, number] = [0, 0, 0];
  out[i] = (1 - f) * det.pow((RADIO.ghz[i]! / nu), RADIO.slope); out[i + 1] = f * det.pow((RADIO.ghz[i + 1]! / nu), RADIO.slope); return out;
}
export const FLOW_SPECTRA = { shock: SHOCK, radio: RADIO.ghz.map(g => [[um(g), 1]] as const) } as const satisfies Record<string, Groups>;
export type FlowSpectrum = keyof typeof FLOW_SPECTRA;
export const flowSpectrumIndex = (name: FlowSpectrum) => Object.keys(FLOW_SPECTRA).indexOf(name);
function norm(lines: [number, number][]): [number, number][] {
  const sum = lines.reduce((s, l) => s + l[1], 0);
  return lines.map(([um, share]) => [um, share / sum]);
}
