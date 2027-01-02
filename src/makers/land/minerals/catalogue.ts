import { broken, failed, succeeded, type Result } from '../../../core/result';
import { stuffById } from '../../../core/physics/matter/substances/face';
import { STUFF_ATOMIC_MASS_U } from '../../../core/physics/matter/substances/tables/elements';
import { atoms, emptyInventory, type Atom, type Inventory } from '../../../universe/elements';

// source: IUPAC standard atomic weights from src/core/physics/matter/substances/tables/elements.ts
export const MINERAL_ATOMIC_MASS_U = {
  H: STUFF_ATOMIC_MASS_U.H, He: STUFF_ATOMIC_MASS_U.He, Li: STUFF_ATOMIC_MASS_U.Li,
  C: STUFF_ATOMIC_MASS_U.C, N: STUFF_ATOMIC_MASS_U.N, O: STUFF_ATOMIC_MASS_U.O,
  Ne: STUFF_ATOMIC_MASS_U.Ne, Na: STUFF_ATOMIC_MASS_U.Na, Mg: STUFF_ATOMIC_MASS_U.Mg,
  Al: STUFF_ATOMIC_MASS_U.Al, Si: STUFF_ATOMIC_MASS_U.Si, P: STUFF_ATOMIC_MASS_U.P,
  S: STUFF_ATOMIC_MASS_U.S, Cl: STUFF_ATOMIC_MASS_U.Cl, Ar: STUFF_ATOMIC_MASS_U.Ar,
  K: STUFF_ATOMIC_MASS_U.K, Ca: STUFF_ATOMIC_MASS_U.Ca, Ti: STUFF_ATOMIC_MASS_U.Ti,
  Fe: STUFF_ATOMIC_MASS_U.Fe, Ni: STUFF_ATOMIC_MASS_U.Ni, Th: STUFF_ATOMIC_MASS_U.Th,
  U: STUFF_ATOMIC_MASS_U.U,
} as const;

export type MineralElement = keyof typeof MINERAL_ATOMIC_MASS_U;
export const MINERAL_ELEMENTS = Object.keys(MINERAL_ATOMIC_MASS_U) as MineralElement[];

// source: IUPAC atomic numbers
export const MINERAL_ATOMIC_NUMBER: Record<MineralElement, number> = {
  H: 1, He: 2, Li: 3, C: 6, N: 7, O: 8, Ne: 10, Na: 11, Mg: 12, Al: 13, Si: 14,
  P: 15, S: 16, Cl: 17, Ar: 18, K: 19, Ca: 20, Ti: 22, Fe: 26, Ni: 28, Th: 90, U: 92,
};

export interface MineralOptic {
  readonly refractiveIndex: number;
  readonly greyAbsorptionCm: number;
  readonly bands?: readonly (readonly [centreUm: number, widthUm: number, strengthCm: number])[];
  readonly edges?: readonly (readonly [centreUm: number, softnessUm: number, strengthCm: number])[];
  readonly uvSlope?: readonly [strengthCm: number, scaleUm: number];
  readonly metal?: boolean;
}

export interface MineralRecord {
  readonly stuffId: string;
  readonly formula: string;
  readonly densityGCm3: number;
  readonly phase: string;
  readonly relativeGrain: number;
  readonly mohs: number;
  readonly meltingK: number;
  readonly christiansenUm: number;
  readonly permittivity: number;
  readonly optic: MineralOptic;
}

function makeMineral(
  stuffId: string,
  phase: string,
  relativeGrain: number,
  optic: MineralOptic,
): MineralRecord {
  const found = stuffById(stuffId);
  if (!found.ok) return broken(`mineral substance '${stuffId}' exists in core/physics/matter/substances`);
  const stuff = found.value;
  if (!stuff.formula) return broken(`mineral substance '${stuffId}' carries a chemical formula`);
  const mohs = stuff.structure.hardnessMohs.known ? stuff.structure.hardnessMohs.value : 3;
  const meltingK = stuff.thermal.meltingK.known ? stuff.thermal.meltingK.value : 1500;
  const christiansenUm = stuff.optics.christiansenUm.known ? stuff.optics.christiansenUm.value : 0;
  const permittivity = optic.metal ? stuff.radio.lossTangent.value : stuff.radio.permittivity.value;
  return {
    stuffId,
    formula: stuff.formula,
    densityGCm3: stuff.grainDensity.value / 1000,
    phase,
    relativeGrain,
    mohs,
    meltingK,
    christiansenUm,
    permittivity,
    optic,
  };
}

// source: physical constants read from src/core/physics/matter/substances;
// source: optical band parameters and relative grain sizes from planet-elements/minerals.ts (cloud/planet-elements 3ae538810).
export const MINERALS = {
  anorthite: makeMineral('anorthite', 'plagioclase', 1, { refractiveIndex: 1.58, greyAbsorptionCm: 3.5, uvSlope: [55, 0.075], bands: [[1.25, 0.14, 2.5]] }),
  albite: makeMineral('albite', 'plagioclase', 1, { refractiveIndex: 1.53, greyAbsorptionCm: 3, uvSlope: [45, 0.075] }),
  orthoclase: makeMineral('orthoclase', 'plagioclase', 1, { refractiveIndex: 1.52, greyAbsorptionCm: 3, uvSlope: [70, 0.08], bands: [[0.86, 0.08, 1.5]] }),
  enstatite: makeMineral('enstatite', 'orthopyroxene', 1, { refractiveIndex: 1.66, greyAbsorptionCm: 4, uvSlope: [35, 0.07] }),
  ferrosilite: makeMineral('ferrosilite', 'orthopyroxene', 1, { refractiveIndex: 1.77, greyAbsorptionCm: 45, uvSlope: [900, 0.085], bands: [[0.925, 0.075, 330], [1.88, 0.23, 300], [1.2, 0.12, 25]] }),
  diopside: makeMineral('diopside', 'clinopyroxene', 1, { refractiveIndex: 1.68, greyAbsorptionCm: 5, uvSlope: [50, 0.07] }),
  hedenbergite: makeMineral('hedenbergite', 'clinopyroxene', 1, { refractiveIndex: 1.74, greyAbsorptionCm: 55, uvSlope: [1000, 0.09], bands: [[1.01, 0.095, 260], [2.22, 0.26, 200], [1.2, 0.13, 50]] }),
  forsterite: makeMineral('forsterite', 'olivine', 1, { refractiveIndex: 1.65, greyAbsorptionCm: 4, uvSlope: [25, 0.06] }),
  fayalite: makeMineral('fayalite', 'olivine', 1, { refractiveIndex: 1.85, greyAbsorptionCm: 35, uvSlope: [650, 0.075], bands: [[1.06, 0.16, 190], [0.86, 0.09, 60], [1.26, 0.13, 100]] }),
  spinel: makeMineral('spinel', 'spinel', 1, { refractiveIndex: 1.72, greyAbsorptionCm: 6, uvSlope: [60, 0.08], bands: [[2.0, 0.35, 160]] }),
  quartz: makeMineral('quartz', 'silica', 1, { refractiveIndex: 1.54, greyAbsorptionCm: 1.5, uvSlope: [8, 0.07] }),
  biotite: makeMineral('biotite', 'mica', 0.8, { refractiveIndex: 1.63, greyAbsorptionCm: 320, uvSlope: [600, 0.09], bands: [[0.92, 0.14, 120], [2.32, 0.05, 80]] }),
  illite: makeMineral('illite', 'clay', 0.6, { refractiveIndex: 1.57, greyAbsorptionCm: 18, uvSlope: [180, 0.08], bands: [[1.41, 0.03, 55], [1.91, 0.05, 90], [2.21, 0.03, 110]] }),
  kaolinite: makeMineral('kaolinite', 'clay', 0.5, { refractiveIndex: 1.56, greyAbsorptionCm: 4, uvSlope: [20, 0.07], bands: [[1.40, 0.03, 75], [2.20, 0.03, 140]] }),
  chlorite: makeMineral('chlorite', 'phyllosilicate', 0.6, { refractiveIndex: 1.60, greyAbsorptionCm: 95, uvSlope: [350, 0.09], bands: [[0.90, 0.12, 130], [2.33, 0.04, 120]] }),
  ilmenite: makeMineral('ilmenite', 'ilmenite', 0.171, { refractiveIndex: 2.504, greyAbsorptionCm: 9000 }),
  magnetite: makeMineral('magnetite', 'magnetite', 0.4, { refractiveIndex: 2.42, greyAbsorptionCm: 9000 }),
  troilite: makeMineral('troilite', 'troilite', 0.5, { refractiveIndex: 2.0, greyAbsorptionCm: 8000, uvSlope: [9000, 0.15] }),
  pyrite: makeMineral('pyrite', 'sulphide', 0.5, { refractiveIndex: 2.3, greyAbsorptionCm: 7500, uvSlope: [6000, 0.14] }),
  kamacite: makeMineral('kamacite', 'metal', 1, { refractiveIndex: 0, greyAbsorptionCm: 0, metal: true }),
  apatite: makeMineral('apatite', 'phosphate', 0.8, { refractiveIndex: 1.63, greyAbsorptionCm: 4, uvSlope: [15, 0.07] }),
  graphite: makeMineral('graphite', 'graphite', 0.12, { refractiveIndex: 2.15, greyAbsorptionCm: 30000 }),
  diamond: makeMineral('diamond', 'diamond', 1, { refractiveIndex: 2.41, greyAbsorptionCm: 12, uvSlope: [60, 0.1] }),
  carbide: makeMineral('carbide', 'carbide', 1, { refractiveIndex: 2.63, greyAbsorptionCm: 180, uvSlope: [420, 0.1], bands: [[0.68, 0.12, 110]] }),
  oldhamite: makeMineral('oldhamite', 'sulphide', 0.7, { refractiveIndex: 2.1, greyAbsorptionCm: 60, uvSlope: [900, 0.11] }),
  niningerite: makeMineral('niningerite', 'sulphide', 0.7, { refractiveIndex: 2.1, greyAbsorptionCm: 90, uvSlope: [900, 0.11] }),
  haematite: makeMineral('haematite', 'haematite', 0.25, { refractiveIndex: 2.9, greyAbsorptionCm: 60, edges: [[0.565, 0.022, 26000]], bands: [[0.86, 0.07, 1500], [0.65, 0.05, 700]] }),
  goethite: makeMineral('goethite', 'goethite', 0.2, { refractiveIndex: 2.3, greyAbsorptionCm: 35, edges: [[0.515, 0.025, 14000]], bands: [[0.92, 0.09, 950], [0.64, 0.05, 420]] }),
  rust: makeMineral('rust', 'rust', 0.02, { refractiveIndex: 2.2, greyAbsorptionCm: 12, edges: [[0.545, 0.028, 2600]], uvSlope: [5200, 0.07], bands: [[0.86, 0.12, 150]] }),
  nontronite: makeMineral('nontronite', 'clay', 0.6, { refractiveIndex: 1.6, greyAbsorptionCm: 25, uvSlope: [1500, 0.06], bands: [[0.95, 0.12, 70], [0.65, 0.05, 25], [1.41, 0.03, 60], [1.91, 0.05, 160], [2.29, 0.03, 120]] }),
  saponite: makeMineral('saponite', 'clay', 0.6, { refractiveIndex: 1.54, greyAbsorptionCm: 14, uvSlope: [120, 0.08], bands: [[1.4, 0.03, 60], [1.91, 0.05, 160], [2.31, 0.03, 120]] }),
  serpentine: makeMineral('serpentine', 'phyllosilicate', 0.6, { refractiveIndex: 1.56, greyAbsorptionCm: 25, uvSlope: [160, 0.09], bands: [[1.4, 0.03, 60], [2.32, 0.04, 120]] }),
  cronstedtite: makeMineral('cronstedtite', 'phyllosilicate', 0.6, { refractiveIndex: 1.75, greyAbsorptionCm: 1400, uvSlope: [1500, 0.09], bands: [[0.72, 0.07, 420], [0.92, 0.1, 350], [1.13, 0.12, 300]] }),
  gypsum: makeMineral('gypsum', 'sulphate', 1, { refractiveIndex: 1.52, greyAbsorptionCm: 2, uvSlope: [6, 0.06], bands: [[1.45, 0.04, 35], [1.75, 0.04, 25], [1.94, 0.05, 90], [2.21, 0.05, 40]] }),
  kieserite: makeMineral('kieserite', 'sulphate', 1, { refractiveIndex: 1.55, greyAbsorptionCm: 3, uvSlope: [8, 0.06], bands: [[1.6, 0.12, 25], [2.1, 0.1, 80], [2.4, 0.05, 90]] }),
  epsomite: makeMineral('epsomite', 'sulphate', 1, { refractiveIndex: 1.45, greyAbsorptionCm: 1, uvSlope: [4, 0.06], bands: [[0.98, 0.04, 1.5], [1.21, 0.05, 6], [1.45, 0.08, 45], [1.95, 0.1, 130]] }),
  calcite: makeMineral('calcite', 'carbonate', 1, { refractiveIndex: 1.59, greyAbsorptionCm: 2, uvSlope: [10, 0.07], bands: [[2.34, 0.05, 30]] }),
  dolomite: makeMineral('dolomite', 'carbonate', 1, { refractiveIndex: 1.60, greyAbsorptionCm: 2.5, uvSlope: [11, 0.07], bands: [[2.32, 0.05, 30]] }),
  magnesite: makeMineral('magnesite', 'carbonate', 1, { refractiveIndex: 1.60, greyAbsorptionCm: 3, uvSlope: [12, 0.07], bands: [[2.3, 0.05, 30]] }),
  natrite: makeMineral('natrite', 'carbonate', 1, { refractiveIndex: 1.50, greyAbsorptionCm: 1.5, uvSlope: [8, 0.07] }),
  halite: makeMineral('salt', 'halite', 1, { refractiveIndex: 1.54, greyAbsorptionCm: 1, uvSlope: [6, 0.06], bands: [[0.45, 0.05, 6]] }),
  acidHydrate: makeMineral('acid hydrate', 'acid', 1, { refractiveIndex: 1.42, greyAbsorptionCm: 2, uvSlope: [20, 0.09], bands: [[1.02, 0.05, 2], [1.24, 0.06, 7], [1.5, 0.12, 50], [2.0, 0.14, 130]] }),
  waterIce: makeMineral('clear ice', 'waterIce', 1, { refractiveIndex: 1.31, greyAbsorptionCm: 0.04, uvSlope: [0.05, 0.05], bands: [[0.9, 0.03, 0.07], [1.03, 0.04, 0.35], [1.25, 0.05, 1.3], [1.5, 0.1, 45], [2.02, 0.12, 90]] }),
  co2Ice: makeMineral('dry ice', 'co2Ice', 1, { refractiveIndex: 1.41, greyAbsorptionCm: 0.05, uvSlope: [0.1, 0.05], bands: [[1.43, 0.01, 3], [2.01, 0.03, 12]] }),
  coIce: makeMineral('co ice', 'coIce', 1, { refractiveIndex: 1.28, greyAbsorptionCm: 0.03, uvSlope: [0.05, 0.05], bands: [[1.58, 0.02, 4], [2.35, 0.02, 22]] }),
  so2Ice: makeMineral('so2 ice', 'so2Ice', 1, { refractiveIndex: 1.43, greyAbsorptionCm: 0.3, uvSlope: [900, 0.022], bands: [[2.13, 0.02, 4]] }),
  ch4Ice: makeMineral('ch4 ice', 'ch4Ice', 1, { refractiveIndex: 1.33, greyAbsorptionCm: 0.08, uvSlope: [0.4, 0.06], bands: [[0.89, 0.01, 0.6], [1.17, 0.03, 4], [1.38, 0.05, 12], [1.7, 0.08, 25], [2.3, 0.15, 60]] }),
  nh3Ice: makeMineral('nh3 ice', 'nh3Ice', 1, { refractiveIndex: 1.41, greyAbsorptionCm: 0.06, uvSlope: [0.2, 0.05], bands: [[1.51, 0.03, 14], [2.00, 0.04, 48], [2.22, 0.04, 52]] }),
  n2Ice: makeMineral('n2 ice', 'n2Ice', 1, { refractiveIndex: 1.23, greyAbsorptionCm: 0.01 }),
  sulphur: makeMineral('sulphur', 'sulphur', 1, { refractiveIndex: 1.95, greyAbsorptionCm: 2.5, edges: [[0.427, 0.016, 9000]] }),
  redSulphur: makeMineral('red sulphur', 'redSulphur', 0.6, { refractiveIndex: 1.95, greyAbsorptionCm: 12, edges: [[0.518, 0.021, 9000]], uvSlope: [500, 0.09] }),
  tar: makeMineral('tar', 'tar', 0.1, { refractiveIndex: 1.75, greyAbsorptionCm: 1200, uvSlope: [36000, 0.13] }),
  tholin: makeMineral('tholin', 'tholin', 0.35, { refractiveIndex: 1.6, greyAbsorptionCm: 15, uvSlope: [9500, 0.066] }),
  humus: makeMineral('humus', 'organic', 0.4, { refractiveIndex: 1.55, greyAbsorptionCm: 450, uvSlope: [4200, 0.12] }),
  thoria: makeMineral('thoria', 'silica', 1, { refractiveIndex: 2.1, greyAbsorptionCm: 10 }),
  urania: makeMineral('urania', 'silica', 1, { refractiveIndex: 2.2, greyAbsorptionCm: 10 }),
} satisfies Record<string, MineralRecord>;

export type MineralName = keyof typeof MINERALS;
export const MINERAL_NAMES = Object.keys(MINERALS) as MineralName[];
export const stuffIdOfMineral = (name: MineralName): string => MINERALS[name].stuffId;
export type MineralMix = Partial<Record<MineralName, number>>;

export type FormulaError =
  | { readonly kind: 'empty-formula' }
  | { readonly kind: 'invalid-token'; readonly formula: string; readonly token: string }
  | { readonly kind: 'unknown-element'; readonly formula: string; readonly symbol: string }
  | { readonly kind: 'zero-count'; readonly formula: string; readonly token: string };

export function parseFormula(formula: string): Result<Partial<Record<MineralElement, number>>, FormulaError> {
  const trimmed = formula.trim();
  if (!trimmed) return failed({ kind: 'empty-formula' });
  const counts: Partial<Record<MineralElement, number>> = {};
  for (const token of trimmed.split(/\s+/)) {
    const match = /^([A-Z][a-z]?)(\d*)$/.exec(token);
    if (!match) return failed({ kind: 'invalid-token', formula, token });
    const symbol = match[1]!;
    if (!(symbol in MINERAL_ATOMIC_MASS_U)) return failed({ kind: 'unknown-element', formula, symbol });
    const count = match[2] ? Number(match[2]) : 1;
    if (!(count > 0)) return failed({ kind: 'zero-count', formula, token });
    const element = symbol as MineralElement;
    counts[element] = (counts[element] ?? 0) + count;
  }
  return succeeded(counts);
}

const ELEMENT_INDEX = new Map<MineralElement, number>(MINERAL_ELEMENTS.map((e, i) => [e, i]));
export const elementIndexOf = (element: MineralElement): number => ELEMENT_INDEX.get(element)!;

export const MINERAL_CONTENT = Object.fromEntries(
  MINERAL_NAMES.map(name => {
    const parsed = parseFormula(MINERALS[name].formula);
    if (!parsed.ok) return broken(`the formula of ${name} can be read`);
    const shares = new Float64Array(MINERAL_ELEMENTS.length);
    let total = 0;
    for (let i = 0; i < MINERAL_ELEMENTS.length; i++) {
      const element = MINERAL_ELEMENTS[i]!;
      const mass = (parsed.value[element] ?? 0) * MINERAL_ATOMIC_MASS_U[element];
      shares[i] = mass;
      total += mass;
    }
    for (let i = 0; i < shares.length; i++) shares[i] = shares[i]! / total;
    return [name, shares];
  }),
) as Record<MineralName, Float64Array>;

export const mixTotal = (mix: MineralMix): number => {
  let sum = 0;
  for (const key in mix) {
    const value = mix[key as MineralName]!;
    if (value > 0) sum += value;
  }
  return sum;
};

export function normalizeMix(mix: MineralMix): MineralMix {
  const sum = mixTotal(mix);
  if (!(sum > 0)) return {};
  const normalized: MineralMix = {};
  for (const key in mix) {
    const share = mix[key as MineralName]! / sum;
    if (share > 0) normalized[key as MineralName] = share;
  }
  return normalized;
}

export function blendMixes(...parts: readonly (readonly [MineralMix, number])[]): MineralMix {
  const combined: MineralMix = {};
  for (const [mix, weight] of parts) {
    if (!(weight > 0)) continue;
    const sum = mixTotal(mix);
    if (!(sum > 0)) continue;
    for (const key in mix) {
      const name = key as MineralName;
      const value = mix[name]!;
      if (value > 0) combined[name] = (combined[name] ?? 0) + weight * value / sum;
    }
  }
  return normalizeMix(combined);
}

export function elementsOfMix(mix: MineralMix, out = new Float64Array(MINERAL_ELEMENTS.length)): Float64Array {
  out.fill(0);
  const sum = mixTotal(mix);
  if (!(sum > 0)) return out;
  for (const key in mix) {
    const value = mix[key as MineralName]!;
    if (!(value > 0)) continue;
    const content = MINERAL_CONTENT[key as MineralName];
    const weight = value / sum;
    for (let i = 0; i < MINERAL_ELEMENTS.length; i++) out[i] = out[i]! + weight * content[i]!;
  }
  return out;
}

export const elementShareOfMix = (mix: MineralMix, element: MineralElement): number =>
  elementsOfMix(mix)[elementIndexOf(element)]!;

const ENGINE_ATOM_SET = new Set<string>(atoms);

export interface TraceElements {
  readonly K: number;
  readonly Ti: number;
  readonly P: number;
  readonly Th: number;
  readonly U: number;
}

export function inventoryOfMix(mix: MineralMix): Inventory {
  const raw = elementsOfMix(mix);
  const result = emptyInventory();
  for (let i = 0; i < MINERAL_ELEMENTS.length; i++) {
    const symbol = MINERAL_ELEMENTS[i]!;
    const share = raw[i]!;
    if (ENGINE_ATOM_SET.has(symbol)) result[symbol as Atom] += share;
    else result.rest += share;
  }
  return result;
}

export function traceElementsOfMix(mix: MineralMix): TraceElements {
  const raw = elementsOfMix(mix);
  return {
    K: raw[elementIndexOf('K')]!,
    Ti: raw[elementIndexOf('Ti')]!,
    P: raw[elementIndexOf('P')]!,
    Th: raw[elementIndexOf('Th')]!,
    U: raw[elementIndexOf('U')]!,
  };
}

function byVolume(mix: MineralMix, of: (mineral: MineralRecord) => number, counts: (mineral: MineralRecord) => boolean = () => true): number {
  let volume = 0, sum = 0;
  for (const key in mix) {
    const mineral = MINERALS[key as MineralName], share = mix[key as MineralName]!;
    if (!(share > 0) || !counts(mineral)) continue;
    volume += share / mineral.densityGCm3;
    sum += share / mineral.densityGCm3 * of(mineral);
  }
  return volume > 0 ? sum / volume : 0;
}

export const densityKgM3OfMix = (mix: MineralMix): number => 1000 * byVolume(mix, m => m.densityGCm3);
// source: planet-elements/minerals.ts (cloud/planet-elements 3ae538810), volume mean of Mohs^2.5, basalt being 97
export const strengthRelOfMix = (mix: MineralMix): number => byVolume(mix, m => m.mohs ** 2.5) / 97;
export const mohsOfMix = (mix: MineralMix): number => byVolume(mix, m => m.mohs);
// source: planet-elements/minerals.ts (cloud/planet-elements 3ae538810), volume mean of the silicates' Christiansen features, um
export const christiansenUmOfMix = (mix: MineralMix): number => byVolume(mix, m => m.christiansenUm, m => m.christiansenUm > 0);

// source: Looyenga (1965) cubic-root dielectric mixing law for solid rock and porous regolith
export function radarPermittivityOfMix(mix: MineralMix, porosity = 0): number {
  const empty = Math.min(0.95, Math.max(0, porosity)), root = byVolume(mix, m => Math.cbrt(m.permittivity));
  return root > 0 ? ((1 - empty) * root + empty) ** 3 : 1;
}
