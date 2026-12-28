import { formulaElements, type BondingRegime } from './elements';
import type { StuffKind, StuffSeed } from './numbers';
import { ROCK_GRID_UM } from './grids';

export const SRC_MINERALS = 'PRIOR: planet-elements/minerals.ts (cloud/planet-elements 3ae538810); what is not there from memory of handbook tables';
const SRC_HARD = 'PRIOR, ours: pulled apart at 2.2 MPa x hardness^1.7 and crushed at 11 times that; nobody has measured it';
export const SRC_RADIO = 'PRIOR: Olhoeft & Strangway (1975) & Looyenga (1965) mineral/porous dielectric tables';

interface BandSpec {
  readonly index: number;
  readonly greyCm: number;
  readonly uv?: readonly [number, number];
  readonly bands?: readonly (readonly [number, number, number])[];
  readonly edges?: readonly (readonly [number, number, number])[];
  readonly cfUm?: number;
}

// source: Hapke (1981) slab single-scattering and isotropic multiple-scattering reflectance at 30 deg incidence
function hapkeSpectrumFromBands(spec: BandSpec, grainUm = 60): readonly number[] {
  return ROCK_GRID_UM.map(um => {
    if (um > 6) return 0.06;
    let alpha = spec.greyCm;
    for (const [c, w, s] of spec.bands ?? []) alpha += s * Math.exp(-(((um - c) / w) ** 2));
    for (const [c, soft, s] of spec.edges ?? []) alpha += s / (1 + Math.exp((um - c) / soft));
    if (spec.uv) alpha += (spec.cfUm ? 0.352 : 1) * spec.uv[0] * Math.exp((0.35 - um) / spec.uv[1]);
    const k = alpha * um * 1e-4 / (4 * Math.PI);
    const n = spec.index;
    const r0 = ((n - 1) ** 2 + k * k) / ((n + 1) ** 2 + k * k);
    const se = Math.min(0.95, r0 + 0.05);
    const si = 1 - 4 / (n * (n + 1) ** 2);
    const theta = Math.exp(-alpha * grainUm * 1e-4);
    const w = Math.min(0.999, Math.max(0.005, se + (1 - se) * (1 - si) * theta / Math.max(1e-6, 1 - si * theta)));
    const gamma = Math.sqrt(1 - w);
    const mu0 = 0.8660254;
    const h0 = (1 + 2 * mu0) / (1 + 2 * gamma * mu0);
    const h1 = 3 / (1 + 2 * gamma);
    return Math.min(0.98, Math.max(0.005, (w / (4 * (mu0 + 1))) * h0 * h1));
  });
}

interface MineralDef {
  readonly id: string;
  readonly formula: string;
  readonly bonding: BondingRegime;
  readonly kind?: StuffKind;
  readonly rho: number;
  readonly youngGPa: number;
  readonly nu: number;
  readonly mohs: number;
  readonly meltK: number;
  readonly boilK?: number;
  readonly cp: number;
  readonly eps: number;
  readonly spec: BandSpec;
}

export function mineralSeed(m: MineralDef): StuffSeed {
  const pullPa = Math.max(1e6, 2.2e6 * m.mohs ** 1.7);
  const pushPa = 11 * pullPa;
  const kThermal = m.bonding === 'volatile-ice' ? 2.0 : m.mohs > 7 ? 8.5 : 2.8;
  return {
    id: m.id,
    kind: m.kind ?? 'mineral',
    bonding: m.bonding,
    formula: m.formula,
    elements: formulaElements(m.formula),
    elementsSource: SRC_MINERALS,
    densityKgM3: m.rho,
    grainDensityKgM3: m.rho,
    bodySource: SRC_MINERALS,
    youngPa: m.youngGPa * 1e9,
    poisson: m.nu,
    lossFactor: m.bonding === 'volatile-ice' ? 0.012 : 0.003,
    pullPa,
    pushPa,
    strengthSource: SRC_HARD,
    meltingK: m.meltK,
    ...(m.boilK !== undefined && { boilingK: m.boilK }),
    heatHeldJKgK: m.cp,
    heatLedWMK: kThermal,
    thermalSource: SRC_MINERALS,
    wavelengthUm: ROCK_GRID_UM,
    sent: hapkeSpectrumFromBands(m.spec),
    index: m.spec.index,
    ...(m.spec.cfUm !== undefined && { christiansenUm: m.spec.cfUm }),
    opticsSource: SRC_MINERALS,
    grainM: 5e-4,
    hardnessMohs: m.mohs,
    permittivity: m.eps,
    lossTangent: m.eps > 15 ? 0.05 : 0.003,
    radioSource: SRC_RADIO,
  };
}

export const EXTRA_MINERALS: readonly MineralDef[] = [
  {
    id: 'anorthite', formula: 'Ca Al2 Si2 O8', bonding: 'oxide-silicate', rho: 2750, youngGPa: 88, nu: 0.29,
    mohs: 6.2, meltK: 1830, cp: 750, eps: 6.9,
    spec: { index: 1.58, greyCm: 3.5, uv: [55, 0.075], bands: [[1.25, 0.14, 2.5]], cfUm: 8.05 }
  },
  {
    id: 'enstatite', formula: 'Mg Si O3', bonding: 'oxide-silicate', rho: 3200, youngGPa: 140, nu: 0.24, mohs: 5.5,
    meltK: 1830, cp: 780, eps: 7.2, spec: { index: 1.66, greyCm: 4, uv: [35, 0.07], cfUm: 8.30 }
  },
  {
    id: 'ferrosilite', formula: 'Fe Si O3', bonding: 'oxide-silicate', rho: 3950, youngGPa: 115, nu: 0.26, mohs: 5.5,
    meltK: 1410, cp: 720, eps: 8.0,
    spec: { index: 1.77, greyCm: 45, uv: [900, 0.085], bands: [[0.925, 0.075, 330], [1.88, 0.23, 300], [1.2, 0.12, 25]], cfUm: 8.50 }
  },
  {
    id: 'diopside', formula: 'Ca Mg Si2 O6', bonding: 'oxide-silicate', rho: 3250, youngGPa: 160, nu: 0.26, mohs: 6.0,
    meltK: 1665, cp: 770, eps: 7.4, spec: { index: 1.68, greyCm: 5, uv: [50, 0.07], cfUm: 8.35 }
  },
  {
    id: 'hedenbergite', formula: 'Ca Fe Si2 O6', bonding: 'oxide-silicate', rho: 3600, youngGPa: 135, nu: 0.27,
    mohs: 6.0, meltK: 1240, cp: 730, eps: 8.1,
    spec: { index: 1.74, greyCm: 55, uv: [1000, 0.09], bands: [[1.01, 0.095, 260], [2.22, 0.26, 200], [1.2, 0.13, 50]], cfUm: 8.45 }
  },
  {
    id: 'forsterite', formula: 'Mg2 Si O4', bonding: 'oxide-silicate', rho: 3270, youngGPa: 195, nu: 0.24, mohs: 7.0,
    meltK: 2160, cp: 810, eps: 6.8, spec: { index: 1.65, greyCm: 4, uv: [25, 0.06], cfUm: 8.85 }
  },
  {
    id: 'fayalite', formula: 'Fe2 Si O4', bonding: 'oxide-silicate', rho: 4390, youngGPa: 140, nu: 0.27, mohs: 6.7,
    meltK: 1490, cp: 700, eps: 7.8,
    spec: { index: 1.85, greyCm: 35, uv: [650, 0.075], bands: [[1.06, 0.16, 190], [0.86, 0.09, 60], [1.26, 0.13, 100]], cfUm: 9.20 }
  },
  {
    id: 'spinel', formula: 'Mg Al2 O4', bonding: 'oxide-silicate', rho: 3600, youngGPa: 260, nu: 0.26, mohs: 8.0,
    meltK: 2400, cp: 810, eps: 8.3,
    spec: { index: 1.72, greyCm: 6, uv: [60, 0.08], bands: [[2.0, 0.35, 160]], cfUm: 9.50 }
  },
  {
    id: 'kaolinite', formula: 'Al2 Si2 O9 H4', bonding: 'oxide-silicate', rho: 2600, youngGPa: 22, nu: 0.33,
    mohs: 2.2, meltK: 1650, cp: 940, eps: 5.2,
    spec: { index: 1.56, greyCm: 4, uv: [20, 0.07], bands: [[1.40, 0.03, 75], [2.20, 0.03, 140]], cfUm: 7.70 }
  },
  {
    id: 'chlorite', formula: 'Mg3 Fe2 Al2 Si3 O18 H8', bonding: 'oxide-silicate', rho: 2800, youngGPa: 45, nu: 0.31,
    mohs: 2.5, meltK: 1150, cp: 890, eps: 6.8,
    spec: { index: 1.60, greyCm: 95, uv: [350, 0.09], bands: [[0.90, 0.12, 130], [2.33, 0.04, 120]], cfUm: 8.40 }
  },
  { id: 'ilmenite', formula: 'Fe Ti O3', bonding: 'oxide-silicate', rho: 4720, youngGPa: 185, nu: 0.25, mohs: 5.5, meltK: 1640, cp: 680, eps: 25.0, spec: { index: 2.504, greyCm: 9000 } },
  { id: 'magnetite', formula: 'Fe3 O4', bonding: 'oxide-silicate', rho: 5180, youngGPa: 230, nu: 0.26, mohs: 6.0, meltK: 1870, cp: 670, eps: 35.0, spec: { index: 2.42, greyCm: 9000 } },
  { id: 'troilite', formula: 'Fe S', bonding: 'sulphide-halide', rho: 4700, youngGPa: 82, nu: 0.28, mohs: 4.0, meltK: 1460, cp: 610, eps: 20.0, spec: { index: 2.0, greyCm: 8000, uv: [9000, 0.15] } },
  { id: 'pyrite', formula: 'Fe S2', bonding: 'sulphide-halide', rho: 5010, youngGPa: 290, nu: 0.16, mohs: 6.5, meltK: 1016, cp: 520, eps: 30.0, spec: { index: 2.3, greyCm: 7500, uv: [6000, 0.14] } },
  {
    id: 'apatite', formula: 'Ca5 P3 O13 H', bonding: 'oxide-silicate', rho: 3190, youngGPa: 118, nu: 0.28, mohs: 5.0,
    meltK: 1920, cp: 760, eps: 7.6, spec: { index: 1.63, greyCm: 4, uv: [15, 0.07], cfUm: 9.10 }
  },
  { id: 'graphite', formula: 'C', bonding: 'metal', rho: 2200, youngGPa: 18, nu: 0.22, mohs: 1.5, meltK: 3900, boilK: 4300, cp: 710, eps: 15.0, spec: { index: 2.15, greyCm: 30000 } },
  { id: 'diamond', formula: 'C', bonding: 'covalent-dense', rho: 3510, youngGPa: 1050, nu: 0.10, mohs: 10.0, meltK: 3900, cp: 510, eps: 5.7, spec: { index: 2.41, greyCm: 12, uv: [60, 0.1] } },
  {
    id: 'carbide', formula: 'Si C', bonding: 'covalent-dense', rho: 3210, youngGPa: 410, nu: 0.18, mohs: 9.3,
    meltK: 3000, cp: 670, eps: 9.7,
    spec: { index: 2.63, greyCm: 180, uv: [420, 0.1], bands: [[0.68, 0.12, 110]], cfUm: 10.2 }
  },
  { id: 'oldhamite', formula: 'Ca S', bonding: 'sulphide-halide', rho: 2590, youngGPa: 85, nu: 0.24, mohs: 4.0, meltK: 2700, cp: 660, eps: 9.0, spec: { index: 2.1, greyCm: 60, uv: [900, 0.11] } },
  { id: 'niningerite', formula: 'Mg S', bonding: 'sulphide-halide', rho: 2680, youngGPa: 92, nu: 0.23, mohs: 4.0, meltK: 2300, cp: 730, eps: 8.8, spec: { index: 2.1, greyCm: 90, uv: [900, 0.11] } },
  {
    id: 'nontronite', formula: 'Fe2 Si4 O12 H2', bonding: 'oxide-silicate', rho: 2300, youngGPa: 20, nu: 0.34,
    mohs: 1.8, meltK: 1300, cp: 840, eps: 5.6,
    spec: { index: 1.6, greyCm: 25, uv: [1500, 0.06], bands: [[0.95, 0.12, 70], [0.65, 0.05, 25], [1.41, 0.03, 60], [1.91, 0.05, 160], [2.29, 0.03, 120]], cfUm: 8.0 }
  },
  {
    id: 'saponite', formula: 'Mg3 Si4 O12 H2', bonding: 'oxide-silicate', rho: 2300, youngGPa: 20, nu: 0.34,
    mohs: 1.5, meltK: 1600, cp: 880, eps: 5.4,
    spec: { index: 1.54, greyCm: 14, uv: [120, 0.08], bands: [[1.4, 0.03, 60], [1.91, 0.05, 160], [2.31, 0.03, 120]], cfUm: 8.1 }
  },
  {
    id: 'serpentine', formula: 'Mg3 Si2 O9 H4', bonding: 'oxide-silicate', rho: 2550, youngGPa: 58, nu: 0.29,
    mohs: 3.0, meltK: 1100, cp: 920, eps: 6.2,
    spec: { index: 1.56, greyCm: 25, uv: [160, 0.09], bands: [[1.4, 0.03, 60], [2.32, 0.04, 120]], cfUm: 8.6 }
  },
  {
    id: 'cronstedtite', formula: 'Fe4 Si O9 H4', bonding: 'oxide-silicate', rho: 3500, youngGPa: 52, nu: 0.30,
    mohs: 3.5, meltK: 1000, cp: 790, eps: 7.5,
    spec: { index: 1.75, greyCm: 1400, uv: [1500, 0.09], bands: [[0.72, 0.07, 420], [0.92, 0.1, 350], [1.13, 0.12, 300]], cfUm: 9.0 }
  },
  {
    id: 'gypsum', formula: 'Ca S O6 H4', bonding: 'oxide-silicate', rho: 2310, youngGPa: 45, nu: 0.30, mohs: 2.0,
    meltK: 1730, cp: 1090, eps: 5.1,
    spec: { index: 1.52, greyCm: 2, uv: [6, 0.06], bands: [[1.45, 0.04, 35], [1.75, 0.04, 25], [1.94, 0.05, 90], [2.21, 0.05, 40]], cfUm: 8.6 }
  },
  {
    id: 'kieserite', formula: 'Mg S O5 H2', bonding: 'oxide-silicate', rho: 2570, youngGPa: 52, nu: 0.28, mohs: 3.5,
    meltK: 1400, cp: 960, eps: 5.6,
    spec: { index: 1.55, greyCm: 3, uv: [8, 0.06], bands: [[1.6, 0.12, 25], [2.1, 0.1, 80], [2.4, 0.05, 90]], cfUm: 8.5 }
  },
  {
    id: 'epsomite', formula: 'Mg S O11 H14', bonding: 'volatile-ice', rho: 1680, youngGPa: 22, nu: 0.31, mohs: 2.2,
    meltK: 1400, cp: 1510, eps: 5.3,
    spec: { index: 1.45, greyCm: 1, uv: [4, 0.06], bands: [[0.98, 0.04, 1.5], [1.21, 0.05, 6], [1.45, 0.08, 45], [1.95, 0.1, 130]], cfUm: 8.7 }
  },
  {
    id: 'dolomite', formula: 'Ca Mg C2 O6', bonding: 'oxide-silicate', rho: 2840, youngGPa: 112, nu: 0.29, mohs: 3.7,
    meltK: 1500, cp: 860, eps: 7.5,
    spec: { index: 1.60, greyCm: 2.5, uv: [11, 0.07], bands: [[2.32, 0.05, 30]], cfUm: 6.35 }
  },
  {
    id: 'magnesite', formula: 'Mg C O3', bonding: 'oxide-silicate', rho: 3000, youngGPa: 130, nu: 0.28, mohs: 4.0,
    meltK: 1300, cp: 910, eps: 7.0, spec: { index: 1.60, greyCm: 3, uv: [12, 0.07], bands: [[2.3, 0.05, 30]], cfUm: 6.3 }
  },
  {
    id: 'natrite', formula: 'Na2 C O3', bonding: 'oxide-silicate', rho: 2540, youngGPa: 48, nu: 0.27, mohs: 1.5,
    meltK: 1124, cp: 1040, eps: 6.4, spec: { index: 1.50, greyCm: 1.5, uv: [8, 0.07], cfUm: 6.5 }
  },
  {
    id: 'acid hydrate', formula: 'H18 S O12', bonding: 'volatile-ice', kind: 'ice', rho: 1400, youngGPa: 8, nu: 0.34,
    mohs: 1.5, meltK: 220, cp: 1700, eps: 4.2,
    spec: { index: 1.42, greyCm: 2, uv: [20, 0.09], bands: [[1.02, 0.05, 2], [1.24, 0.06, 7], [1.5, 0.12, 50], [2.0, 0.14, 130]] }
  },
  {
    id: 'co ice', formula: 'C O', bonding: 'volatile-ice', kind: 'ice', rho: 1030, youngGPa: 2.2, nu: 0.32, mohs: 1.2,
    meltK: 68.1, boilK: 81.6, cp: 1200, eps: 1.8,
    spec: { index: 1.28, greyCm: 0.03, uv: [0.05, 0.05], bands: [[1.58, 0.02, 4], [2.35, 0.02, 22]] }
  },
  {
    id: 'so2 ice', formula: 'S O2', bonding: 'volatile-ice', kind: 'ice', rho: 1900, youngGPa: 6.5, nu: 0.31,
    mohs: 2.0, meltK: 198, boilK: 263.1, cp: 1050, eps: 2.6,
    spec: { index: 1.43, greyCm: 0.3, uv: [900, 0.022], bands: [[2.13, 0.02, 4]] }
  },
  {
    id: 'ch4 ice', formula: 'C H4', bonding: 'volatile-ice', kind: 'ice', rho: 500, youngGPa: 1.5, nu: 0.33,
    mohs: 1.0, meltK: 90.7, boilK: 111.7, cp: 2100, eps: 1.7,
    spec: { index: 1.33, greyCm: 0.08, uv: [0.4, 0.06], bands: [[0.89, 0.01, 0.6], [1.17, 0.03, 4], [1.38, 0.05, 12], [1.7, 0.08, 25], [2.3, 0.15, 60]] }
  },
  {
    id: 'nh3 ice', formula: 'N H3', bonding: 'volatile-ice', kind: 'ice', rho: 820, youngGPa: 4.5, nu: 0.33,
    mohs: 1.5, meltK: 195.4, boilK: 239.8, cp: 2150, eps: 3.5,
    spec: { index: 1.41, greyCm: 0.06, uv: [0.2, 0.05], bands: [[1.51, 0.03, 14], [2.00, 0.04, 48], [2.22, 0.04, 52]] }
  },
  {
    id: 'n2 ice', formula: 'N2', bonding: 'volatile-ice', kind: 'ice', rho: 1000, youngGPa: 1.8, nu: 0.33, mohs: 1.0,
    meltK: 63.15, boilK: 77.36, cp: 1350, eps: 1.45, spec: { index: 1.23, greyCm: 0.01 }
  },
  {
    id: 'sulphur', formula: 'S', bonding: 'sulphide-halide', rho: 2070, youngGPa: 16, nu: 0.28, mohs: 2.0, meltK: 388,
    boilK: 717.8, cp: 710, eps: 3.8, spec: { index: 1.95, greyCm: 2.5, edges: [[0.427, 0.016, 9000]] }
  },
  {
    id: 'red sulphur', formula: 'S', bonding: 'sulphide-halide', rho: 2050, youngGPa: 14, nu: 0.29, mohs: 2.0,
    meltK: 388, boilK: 717.8, cp: 710, eps: 3.8,
    spec: { index: 1.95, greyCm: 12, edges: [[0.518, 0.021, 9000]], uv: [500, 0.09] }
  },
  {
    id: 'tar', formula: 'C100 H75 N3 O20 S3', bonding: 'organic', kind: 'polymer', rho: 1350, youngGPa: 1.2, nu: 0.38,
    mohs: 1.5, meltK: 700, cp: 1600, eps: 2.5, spec: { index: 1.75, greyCm: 1200, uv: [36000, 0.13] }
  },
  {
    id: 'tholin', formula: 'C10 H14 N4 O', bonding: 'organic', kind: 'polymer', rho: 1350, youngGPa: 2.4, nu: 0.35,
    mohs: 1.5, meltK: 700, cp: 1500, eps: 2.4, spec: { index: 1.6, greyCm: 15, uv: [9500, 0.066] }
  },
  { id: 'thoria', formula: 'Th O2', bonding: 'oxide-silicate', rho: 10000, youngGPa: 240, nu: 0.28, mohs: 6.0, meltK: 3600, boilK: 4670, cp: 260, eps: 16.0, spec: { index: 2.1, greyCm: 10 } },
  { id: 'urania', formula: 'U O2', bonding: 'oxide-silicate', rho: 10900, youngGPa: 210, nu: 0.30, mohs: 6.0, meltK: 3100, boilK: 4100, cp: 250, eps: 21.0, spec: { index: 2.2, greyCm: 10 } },
];
