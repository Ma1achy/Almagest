import type { Millimetres, UnitInterval } from '../../../units';
import type { Result } from '../../../result';
import { interpolateAt } from '../../light/emission/bands';
import { walk, type Medium, type Transport, type WalkFault } from '../../light/within/walk';
import { PAINT_UM } from './paint';
import { visibleCoefficients } from './tables/scattering';

export interface LivingSkin {
  readonly melanosomes: UnitInterval;
  readonly blood: UnitInterval;
  readonly oxygen: UnitInterval;
  readonly epidermisMm: Millimetres;
}

// source: Prahl (1998), tabulated molar extinction of oxygenated and bare haemoglobin, 1/(cm M), omlc.org/spectra/hemoglobin. ESTIMATE: written down from memory, the page could not be read; published tables differ by up to 10 %.
const BLOOD = [
  [0.43, 214120, 528600], [0.44, 102580, 413280], [0.45, 62816, 103292], [0.46, 44480, 23389], [0.48, 26629, 14550], [0.5, 20933, 20862],
  [0.52, 24202, 31590], [0.54, 53236, 46592], [0.55, 43016, 53412], [0.56, 32613, 53788], [0.577, 55540, 37010], [0.59, 14401, 28324],
  [0.6, 3200, 14677], [0.61, 1506, 9444], [0.62, 942, 6510], [0.63, 610, 5149], [0.64, 442, 4345], [0.65, 368, 3750], [0.66, 320, 3227], [0.68, 278, 2408], [0.7, 290, 1794],
] as const;
const BLOOD_UM = BLOOD.map(row => row[0]);

// source: whole blood of 150 g haemoglobin a litre, 64 500 g a mole
export function bloodLossPerM(um: number, oxygen: UnitInterval): number {
  const at = (column: 1 | 2) => interpolateAt(BLOOD_UM, BLOOD.map(row => row[column]), um);
  return 100 * 2.303 * (oxygen * at(1) + (1 - oxygen) * at(2)) * 150 / 64500;
}
// source: Jacques, omlc.org/spectra/melanin: melanosomes 1.70e12 nm^-3.48 1/cm; bloodless skin 7.84e8 nm^-3.255 1/cm, quoted in arXiv 2201.10695
export const melanosomeLossPerM = (um: number) => 100 * 1.7e12 * (um * 1000) ** -3.48;
const bareLossPerM = (um: number) => 100 * 7.84e8 * (um * 1000) ** -3.255;

const BLUE_FIRST_UM = [...PAINT_UM].reverse();

export function livingLayers(skin: LivingSkin, um: number, thicknessMm: Millimetres): readonly (Medium & { readonly thicknessM: number })[] {
  const measured = visibleCoefficients('light skin');
  if (!measured.ok) return [];
  const { index, asymmetryG, scatterPerM } = measured.value;
  const scatter = interpolateAt(BLUE_FIRST_UM, [...scatterPerM].reverse(), um), bare = bareLossPerM(um);
  const layer = (lossPerM: number, mm: Millimetres) => ({ index, asymmetryG, scatterPerM: scatter, lossPerM, thicknessM: mm * 1e-3 });
  return [
    layer(skin.melanosomes * melanosomeLossPerM(um) + (1 - skin.melanosomes) * bare, skin.epidermisMm),
    layer(skin.blood * bloodLossPerM(um, skin.oxygen) + (1 - skin.blood) * bare, thicknessMm - skin.epidermisMm),
  ];
}

// source: light from the whole half sky enters at a mean cosine of two thirds
export const throughSkin = (skin: LivingSkin, um: number, thicknessMm: Millimetres, packets: number, cosine = 2 / 3): Result<Transport, WalkFault> =>
  walk({ layers: livingLayers(skin, um, thicknessMm), cosine, packets, seed: 7919 + Math.round(um * 1000) });
