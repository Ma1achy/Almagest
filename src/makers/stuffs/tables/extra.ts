import { formulaElements, mixElementShares, type BondingRegime, type ElementShares } from './elements';
import type { StuffKind, StuffSeed } from './numbers';
import { METAL_7_GRID_UM, ROCK_GRID_UM } from './grids';

const SRC_MINERALS = 'PRIOR: planet-elements/minerals.ts (cloud/planet-elements 3ae538810); what is not there from memory of handbook tables';
const SRC_ROCKS = 'PRIOR: Jaeger, Cook & Zimmerman Rock Mechanics & Mavko et al. Rock Physics Handbook';
const SRC_SMALL = 'PRIOR: Carry (2012) asteroid densities & DeMeo et al. (2009) Bus-DeMeo asteroid taxonomy';
const SRC_WORKS = 'PRIOR: Ashby Materials Selection in Mechanical Design & CRC Handbook aerospace tables';
const SRC_BUILT = 'PRIOR: architecture/matter.ts (cloud/architecture 3b760193d) & traditional building material handbooks';
const SRC_ALIEN = 'PRIOR: other-life/matter.ts & kinds.ts (cloud/other-life 6fc4f4dc8): physical wavelength laws';
const SRC_ORGANISM = 'PRIOR: Wainwright et al. (1976) Mechanical Design in Organisms, Niklas (1992) Plant Biomechanics & Ashby (2011)';
const SRC_HARD = 'PRIOR, ours: pulled apart at 2.2 MPa x hardness^1.7 and crushed at 11 times that; nobody has measured it';
const SRC_RADIO = 'PRIOR: Olhoeft & Strangway (1975) & Looyenga (1965) mineral/porous dielectric tables';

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

function mineralSeed(m: MineralDef): StuffSeed {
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

const EXTRA_MINERALS: readonly MineralDef[] = [
  { id: 'anorthite', formula: 'Ca Al2 Si2 O8', bonding: 'oxide-silicate', rho: 2750, youngGPa: 88, nu: 0.29, mohs: 6.2, meltK: 1830, cp: 750, eps: 6.9, spec: { index: 1.58, greyCm: 3.5, uv: [55, 0.075], bands: [[1.25, 0.14, 2.5]], cfUm: 8.05 } },
  { id: 'enstatite', formula: 'Mg Si O3', bonding: 'oxide-silicate', rho: 3200, youngGPa: 140, nu: 0.24, mohs: 5.5, meltK: 1830, cp: 780, eps: 7.2, spec: { index: 1.66, greyCm: 4, uv: [35, 0.07], cfUm: 8.30 } },
  { id: 'ferrosilite', formula: 'Fe Si O3', bonding: 'oxide-silicate', rho: 3950, youngGPa: 115, nu: 0.26, mohs: 5.5, meltK: 1410, cp: 720, eps: 8.0, spec: { index: 1.77, greyCm: 45, uv: [900, 0.085], bands: [[0.925, 0.075, 330], [1.88, 0.23, 300], [1.2, 0.12, 25]], cfUm: 8.50 } },
  { id: 'diopside', formula: 'Ca Mg Si2 O6', bonding: 'oxide-silicate', rho: 3250, youngGPa: 160, nu: 0.26, mohs: 6.0, meltK: 1665, cp: 770, eps: 7.4, spec: { index: 1.68, greyCm: 5, uv: [50, 0.07], cfUm: 8.35 } },
  { id: 'hedenbergite', formula: 'Ca Fe Si2 O6', bonding: 'oxide-silicate', rho: 3600, youngGPa: 135, nu: 0.27, mohs: 6.0, meltK: 1240, cp: 730, eps: 8.1, spec: { index: 1.74, greyCm: 55, uv: [1000, 0.09], bands: [[1.01, 0.095, 260], [2.22, 0.26, 200], [1.2, 0.13, 50]], cfUm: 8.45 } },
  { id: 'forsterite', formula: 'Mg2 Si O4', bonding: 'oxide-silicate', rho: 3270, youngGPa: 195, nu: 0.24, mohs: 7.0, meltK: 2160, cp: 810, eps: 6.8, spec: { index: 1.65, greyCm: 4, uv: [25, 0.06], cfUm: 8.85 } },
  { id: 'fayalite', formula: 'Fe2 Si O4', bonding: 'oxide-silicate', rho: 4390, youngGPa: 140, nu: 0.27, mohs: 6.7, meltK: 1490, cp: 700, eps: 7.8, spec: { index: 1.85, greyCm: 35, uv: [650, 0.075], bands: [[1.06, 0.16, 190], [0.86, 0.09, 60], [1.26, 0.13, 100]], cfUm: 9.20 } },
  { id: 'spinel', formula: 'Mg Al2 O4', bonding: 'oxide-silicate', rho: 3600, youngGPa: 260, nu: 0.26, mohs: 8.0, meltK: 2400, cp: 810, eps: 8.3, spec: { index: 1.72, greyCm: 6, uv: [60, 0.08], bands: [[2.0, 0.35, 160]], cfUm: 9.50 } },
  { id: 'kaolinite', formula: 'Al2 Si2 O9 H4', bonding: 'oxide-silicate', rho: 2600, youngGPa: 22, nu: 0.33, mohs: 2.2, meltK: 1650, cp: 940, eps: 5.2, spec: { index: 1.56, greyCm: 4, uv: [20, 0.07], bands: [[1.40, 0.03, 75], [2.20, 0.03, 140]], cfUm: 7.70 } },
  { id: 'chlorite', formula: 'Mg3 Fe2 Al2 Si3 O18 H8', bonding: 'oxide-silicate', rho: 2800, youngGPa: 45, nu: 0.31, mohs: 2.5, meltK: 1150, cp: 890, eps: 6.8, spec: { index: 1.60, greyCm: 95, uv: [350, 0.09], bands: [[0.90, 0.12, 130], [2.33, 0.04, 120]], cfUm: 8.40 } },
  { id: 'ilmenite', formula: 'Fe Ti O3', bonding: 'oxide-silicate', rho: 4720, youngGPa: 185, nu: 0.25, mohs: 5.5, meltK: 1640, cp: 680, eps: 25.0, spec: { index: 2.504, greyCm: 9000 } },
  { id: 'magnetite', formula: 'Fe3 O4', bonding: 'oxide-silicate', rho: 5180, youngGPa: 230, nu: 0.26, mohs: 6.0, meltK: 1870, cp: 670, eps: 35.0, spec: { index: 2.42, greyCm: 9000 } },
  { id: 'troilite', formula: 'Fe S', bonding: 'sulphide-halide', rho: 4700, youngGPa: 82, nu: 0.28, mohs: 4.0, meltK: 1460, cp: 610, eps: 20.0, spec: { index: 2.0, greyCm: 8000, uv: [9000, 0.15] } },
  { id: 'pyrite', formula: 'Fe S2', bonding: 'sulphide-halide', rho: 5010, youngGPa: 290, nu: 0.16, mohs: 6.5, meltK: 1016, cp: 520, eps: 30.0, spec: { index: 2.3, greyCm: 7500, uv: [6000, 0.14] } },
  { id: 'apatite', formula: 'Ca5 P3 O13 H', bonding: 'oxide-silicate', rho: 3190, youngGPa: 118, nu: 0.28, mohs: 5.0, meltK: 1920, cp: 760, eps: 7.6, spec: { index: 1.63, greyCm: 4, uv: [15, 0.07], cfUm: 9.10 } },
  { id: 'graphite', formula: 'C', bonding: 'metal', rho: 2200, youngGPa: 18, nu: 0.22, mohs: 1.5, meltK: 3900, boilK: 4300, cp: 710, eps: 15.0, spec: { index: 2.15, greyCm: 30000 } },
  { id: 'diamond', formula: 'C', bonding: 'covalent-dense', rho: 3510, youngGPa: 1050, nu: 0.10, mohs: 10.0, meltK: 3900, cp: 510, eps: 5.7, spec: { index: 2.41, greyCm: 12, uv: [60, 0.1] } },
  { id: 'carbide', formula: 'Si C', bonding: 'covalent-dense', rho: 3210, youngGPa: 410, nu: 0.18, mohs: 9.3, meltK: 3000, cp: 670, eps: 9.7, spec: { index: 2.63, greyCm: 180, uv: [420, 0.1], bands: [[0.68, 0.12, 110]], cfUm: 10.2 } },
  { id: 'oldhamite', formula: 'Ca S', bonding: 'sulphide-halide', rho: 2590, youngGPa: 85, nu: 0.24, mohs: 4.0, meltK: 2700, cp: 660, eps: 9.0, spec: { index: 2.1, greyCm: 60, uv: [900, 0.11] } },
  { id: 'niningerite', formula: 'Mg S', bonding: 'sulphide-halide', rho: 2680, youngGPa: 92, nu: 0.23, mohs: 4.0, meltK: 2300, cp: 730, eps: 8.8, spec: { index: 2.1, greyCm: 90, uv: [900, 0.11] } },
  { id: 'nontronite', formula: 'Fe2 Si4 O12 H2', bonding: 'oxide-silicate', rho: 2300, youngGPa: 20, nu: 0.34, mohs: 1.8, meltK: 1300, cp: 840, eps: 5.6, spec: { index: 1.6, greyCm: 25, uv: [1500, 0.06], bands: [[0.95, 0.12, 70], [0.65, 0.05, 25], [1.41, 0.03, 60], [1.91, 0.05, 160], [2.29, 0.03, 120]], cfUm: 8.0 } },
  { id: 'saponite', formula: 'Mg3 Si4 O12 H2', bonding: 'oxide-silicate', rho: 2300, youngGPa: 20, nu: 0.34, mohs: 1.5, meltK: 1600, cp: 880, eps: 5.4, spec: { index: 1.54, greyCm: 14, uv: [120, 0.08], bands: [[1.4, 0.03, 60], [1.91, 0.05, 160], [2.31, 0.03, 120]], cfUm: 8.1 } },
  { id: 'serpentine', formula: 'Mg3 Si2 O9 H4', bonding: 'oxide-silicate', rho: 2550, youngGPa: 58, nu: 0.29, mohs: 3.0, meltK: 1100, cp: 920, eps: 6.2, spec: { index: 1.56, greyCm: 25, uv: [160, 0.09], bands: [[1.4, 0.03, 60], [2.32, 0.04, 120]], cfUm: 8.6 } },
  { id: 'cronstedtite', formula: 'Fe4 Si O9 H4', bonding: 'oxide-silicate', rho: 3500, youngGPa: 52, nu: 0.30, mohs: 3.5, meltK: 1000, cp: 790, eps: 7.5, spec: { index: 1.75, greyCm: 1400, uv: [1500, 0.09], bands: [[0.72, 0.07, 420], [0.92, 0.1, 350], [1.13, 0.12, 300]], cfUm: 9.0 } },
  { id: 'gypsum', formula: 'Ca S O6 H4', bonding: 'oxide-silicate', rho: 2310, youngGPa: 45, nu: 0.30, mohs: 2.0, meltK: 1730, cp: 1090, eps: 5.1, spec: { index: 1.52, greyCm: 2, uv: [6, 0.06], bands: [[1.45, 0.04, 35], [1.75, 0.04, 25], [1.94, 0.05, 90], [2.21, 0.05, 40]], cfUm: 8.6 } },
  { id: 'kieserite', formula: 'Mg S O5 H2', bonding: 'oxide-silicate', rho: 2570, youngGPa: 52, nu: 0.28, mohs: 3.5, meltK: 1400, cp: 960, eps: 5.6, spec: { index: 1.55, greyCm: 3, uv: [8, 0.06], bands: [[1.6, 0.12, 25], [2.1, 0.1, 80], [2.4, 0.05, 90]], cfUm: 8.5 } },
  { id: 'epsomite', formula: 'Mg S O11 H14', bonding: 'volatile-ice', rho: 1680, youngGPa: 22, nu: 0.31, mohs: 2.2, meltK: 1400, cp: 1510, eps: 5.3, spec: { index: 1.45, greyCm: 1, uv: [4, 0.06], bands: [[0.98, 0.04, 1.5], [1.21, 0.05, 6], [1.45, 0.08, 45], [1.95, 0.1, 130]], cfUm: 8.7 } },
  { id: 'dolomite', formula: 'Ca Mg C2 O6', bonding: 'oxide-silicate', rho: 2840, youngGPa: 112, nu: 0.29, mohs: 3.7, meltK: 1500, cp: 860, eps: 7.5, spec: { index: 1.60, greyCm: 2.5, uv: [11, 0.07], bands: [[2.32, 0.05, 30]], cfUm: 6.35 } },
  { id: 'magnesite', formula: 'Mg C O3', bonding: 'oxide-silicate', rho: 3000, youngGPa: 130, nu: 0.28, mohs: 4.0, meltK: 1300, cp: 910, eps: 7.0, spec: { index: 1.60, greyCm: 3, uv: [12, 0.07], bands: [[2.3, 0.05, 30]], cfUm: 6.3 } },
  { id: 'natrite', formula: 'Na2 C O3', bonding: 'oxide-silicate', rho: 2540, youngGPa: 48, nu: 0.27, mohs: 1.5, meltK: 1124, cp: 1040, eps: 6.4, spec: { index: 1.50, greyCm: 1.5, uv: [8, 0.07], cfUm: 6.5 } },
  { id: 'acid hydrate', formula: 'H18 S O12', bonding: 'volatile-ice', kind: 'ice', rho: 1400, youngGPa: 8, nu: 0.34, mohs: 1.5, meltK: 220, cp: 1700, eps: 4.2, spec: { index: 1.42, greyCm: 2, uv: [20, 0.09], bands: [[1.02, 0.05, 2], [1.24, 0.06, 7], [1.5, 0.12, 50], [2.0, 0.14, 130]] } },
  { id: 'co ice', formula: 'C O', bonding: 'volatile-ice', kind: 'ice', rho: 1030, youngGPa: 2.2, nu: 0.32, mohs: 1.2, meltK: 68.1, boilK: 81.6, cp: 1200, eps: 1.8, spec: { index: 1.28, greyCm: 0.03, uv: [0.05, 0.05], bands: [[1.58, 0.02, 4], [2.35, 0.02, 22]] } },
  { id: 'so2 ice', formula: 'S O2', bonding: 'volatile-ice', kind: 'ice', rho: 1900, youngGPa: 6.5, nu: 0.31, mohs: 2.0, meltK: 198, boilK: 263.1, cp: 1050, eps: 2.6, spec: { index: 1.43, greyCm: 0.3, uv: [900, 0.022], bands: [[2.13, 0.02, 4]] } },
  { id: 'ch4 ice', formula: 'C H4', bonding: 'volatile-ice', kind: 'ice', rho: 500, youngGPa: 1.5, nu: 0.33, mohs: 1.0, meltK: 90.7, boilK: 111.7, cp: 2100, eps: 1.7, spec: { index: 1.33, greyCm: 0.08, uv: [0.4, 0.06], bands: [[0.89, 0.01, 0.6], [1.17, 0.03, 4], [1.38, 0.05, 12], [1.7, 0.08, 25], [2.3, 0.15, 60]] } },
  { id: 'nh3 ice', formula: 'N H3', bonding: 'volatile-ice', kind: 'ice', rho: 820, youngGPa: 4.5, nu: 0.33, mohs: 1.5, meltK: 195.4, boilK: 239.8, cp: 2150, eps: 3.5, spec: { index: 1.41, greyCm: 0.06, uv: [0.2, 0.05], bands: [[1.51, 0.03, 14], [2.00, 0.04, 48], [2.22, 0.04, 52]] } },
  { id: 'n2 ice', formula: 'N2', bonding: 'volatile-ice', kind: 'ice', rho: 1000, youngGPa: 1.8, nu: 0.33, mohs: 1.0, meltK: 63.15, boilK: 77.36, cp: 1350, eps: 1.45, spec: { index: 1.23, greyCm: 0.01 } },
  { id: 'sulphur', formula: 'S', bonding: 'sulphide-halide', rho: 2070, youngGPa: 16, nu: 0.28, mohs: 2.0, meltK: 388, boilK: 717.8, cp: 710, eps: 3.8, spec: { index: 1.95, greyCm: 2.5, edges: [[0.427, 0.016, 9000]] } },
  { id: 'red sulphur', formula: 'S', bonding: 'sulphide-halide', rho: 2050, youngGPa: 14, nu: 0.29, mohs: 2.0, meltK: 388, boilK: 717.8, cp: 710, eps: 3.8, spec: { index: 1.95, greyCm: 12, edges: [[0.518, 0.021, 9000]], uv: [500, 0.09] } },
  { id: 'tar', formula: 'C100 H75 N3 O20 S3', bonding: 'organic', kind: 'polymer', rho: 1350, youngGPa: 1.2, nu: 0.38, mohs: 1.5, meltK: 700, cp: 1600, eps: 2.5, spec: { index: 1.75, greyCm: 1200, uv: [36000, 0.13] } },
  { id: 'tholin', formula: 'C10 H14 N4 O', bonding: 'organic', kind: 'polymer', rho: 1350, youngGPa: 2.4, nu: 0.35, mohs: 1.5, meltK: 700, cp: 1500, eps: 2.4, spec: { index: 1.6, greyCm: 15, uv: [9500, 0.066] } },
  { id: 'thoria', formula: 'Th O2', bonding: 'oxide-silicate', rho: 10000, youngGPa: 240, nu: 0.28, mohs: 6.0, meltK: 3600, boilK: 4670, cp: 260, eps: 16.0, spec: { index: 2.1, greyCm: 10 } },
  { id: 'urania', formula: 'U O2', bonding: 'oxide-silicate', rho: 10900, youngGPa: 210, nu: 0.30, mohs: 6.0, meltK: 3100, boilK: 4100, cp: 250, eps: 21.0, spec: { index: 2.2, greyCm: 10 } },
];

const EL_GRANITE: ElementShares = mixElementShares([
  { elements: formulaElements('Si O2'), massShare: 0.32 },
  { elements: formulaElements('K Al Si3 O8'), massShare: 0.34 },
  { elements: formulaElements('Na Al Si3 O8'), massShare: 0.24 },
  { elements: formulaElements('K Mg2 Fe Al Si3 O12 H2'), massShare: 0.10 },
]);
const EL_LIMESTONE: ElementShares = mixElementShares([
  { elements: formulaElements('Ca C O3'), massShare: 0.85 },
  { elements: formulaElements('Ca Mg C2 O6'), massShare: 0.10 },
  { elements: formulaElements('K Al3 Si3 O12 H2'), massShare: 0.05 },
]);
const EL_CHONDRITE_C: ElementShares = mixElementShares([
  { elements: formulaElements('Mg3 Si2 O9 H4'), massShare: 0.42 },
  { elements: formulaElements('Fe4 Si O9 H4'), massShare: 0.28 },
  { elements: formulaElements('Fe3 O4'), massShare: 0.12 },
  { elements: formulaElements('Fe S'), massShare: 0.08 },
  { elements: formulaElements('C100 H75 N3 O20 S3'), massShare: 0.10 },
]);
const EL_CHONDRITE_S: ElementShares = mixElementShares([
  { elements: formulaElements('Mg2 Si O4'), massShare: 0.38 },
  { elements: formulaElements('Fe2 Si O4'), massShare: 0.14 },
  { elements: formulaElements('Mg Si O3'), massShare: 0.28 },
  { elements: formulaElements('Fe13 Ni'), massShare: 0.14 },
  { elements: formulaElements('Fe S'), massShare: 0.06 },
]);
const EL_COMET: ElementShares = mixElementShares([
  { elements: formulaElements('H2 O'), massShare: 0.48 },
  { elements: formulaElements('C O2'), massShare: 0.10 },
  { elements: formulaElements('C O'), massShare: 0.05 },
  { elements: EL_CHONDRITE_C, massShare: 0.37 },
]);
const EL_CARBON_FIBRE: ElementShares = mixElementShares([
  { elements: formulaElements('C'), massShare: 0.68 },
  { elements: formulaElements('C21 H25 Cl O5'), massShare: 0.32 },
]);

export const EXTRA_STUFF_SEEDS: readonly StuffSeed[] = [
  ...EXTRA_MINERALS.map(mineralSeed),
  {
    id: 'kamacite', kind: 'metal', bonding: 'metal', formula: 'Fe13 Ni', elements: formulaElements('Fe13 Ni'), elementsSource: SRC_MINERALS,
    densityKgM3: 7870, grainDensityKgM3: 7920, bodySource: SRC_MINERALS, youngPa: 2.02e11, poisson: 0.29, lossFactor: 0.002,
    pullPa: 380e6, pushPa: 410e6, cutPa: 230e6, strengthSource: SRC_MINERALS, meltingK: 1800, boilingK: 3130, heatHeldJKgK: 450, heatLedWMK: 58, thermalSource: SRC_MINERALS,
    wavelengthUm: METAL_7_GRID_UM, sent: [0], metal: { n: [2.4, 2.85, 2.9, 3.05, 3.2, 3.9, 6.5], k: [2.8, 3.05, 3.25, 3.95, 4.9, 7.6, 32] }, index: 1, opticsSource: SRC_MINERALS,
    grainM: 2e-3, hardnessMohs: 4.0, permittivity: 1, lossTangent: 80, conductivitySM: 7.5e6, radioSource: SRC_RADIO,
  },
  {
    id: 'granite', kind: 'rock', bonding: 'oxide-silicate', elements: EL_GRANITE, elementsSource: SRC_ROCKS,
    densityKgM3: 2656.2, grainDensityKgM3: 2680, bodySource: SRC_ROCKS, youngPa: 59.265403e9, poisson: 0.2544, lossFactor: 0.005,
    pullPa: 9e6, pushPa: 200e6, cutPa: 28e6, strengthSource: SRC_ROCKS, meltingK: 1510, boilingK: 3150, heatHeldJKgK: 790, heatLedWMK: 2.7, thermalSource: SRC_ROCKS,
    wavelengthUm: ROCK_GRID_UM, sent: [0.32, 0.39, 0.43, 0.47, 0.49, 0.51, 0.52, 0.49, 0.11], index: 1.54, christiansenUm: 7.65, opticsSource: SRC_ROCKS,
    grainM: 5.5e-3, hardnessMohs: 6.5, permittivity: 5.7, lossTangent: 0.005, radioSource: SRC_RADIO,
  },
  {
    id: 'limestone', kind: 'rock', bonding: 'oxide-silicate', elements: EL_LIMESTONE, elementsSource: SRC_ROCKS,
    densityKgM3: 2650, grainDensityKgM3: 2710, bodySource: SRC_ROCKS, youngPa: 45e9, poisson: 0.28, lossFactor: 0.009,
    pullPa: 6e6, pushPa: 110e6, cutPa: 18e6, strengthSource: SRC_ROCKS, meltingK: 1610, heatHeldJKgK: 830, heatLedWMK: 2.1, thermalSource: SRC_ROCKS,
    wavelengthUm: ROCK_GRID_UM, sent: [0.42, 0.52, 0.59, 0.63, 0.66, 0.67, 0.67, 0.58, 0.06], index: 1.59, christiansenUm: 6.35, opticsSource: SRC_ROCKS,
    grainM: 4e-4, hardnessMohs: 3.2, permittivity: 7.6, lossTangent: 0.004, radioSource: SRC_RADIO,
  },
  {
    id: 'marble', kind: 'rock', bonding: 'oxide-silicate', formula: 'Ca C O3', elements: formulaElements('Ca C O3'), elementsSource: SRC_ROCKS,
    densityKgM3: 2700, grainDensityKgM3: 2710, bodySource: SRC_ROCKS, youngPa: 60e9, poisson: 0.28, lossFactor: 0.004,
    pullPa: 10e6, pushPa: 130e6, cutPa: 22e6, strengthSource: SRC_ROCKS, meltingK: 1610, heatHeldJKgK: 830, heatLedWMK: 2.6, thermalSource: SRC_ROCKS,
    wavelengthUm: ROCK_GRID_UM, sent: [0.60, 0.72, 0.78, 0.81, 0.83, 0.83, 0.82, 0.72, 0.05], index: 1.59, scatterPerM: 2500, christiansenUm: 6.3, opticsSource: SRC_ROCKS,
    grainM: 1.8e-3, hardnessMohs: 3.2, permittivity: 8.1, lossTangent: 0.002, radioSource: SRC_RADIO,
  },
  {
    id: 'obsidian', kind: 'rock', bonding: 'oxide-silicate', elements: EL_GRANITE, elementsSource: SRC_ROCKS,
    densityKgM3: 2400, grainDensityKgM3: 2400, bodySource: SRC_ROCKS, youngPa: 68e9, poisson: 0.21, lossFactor: 0.002,
    pullPa: 18e6, pushPa: 350e6, cutPa: 45e6, strengthSource: SRC_ROCKS, meltingK: 1350, boilingK: 2950, heatHeldJKgK: 800, heatLedWMK: 1.4, thermalSource: SRC_ROCKS,
    wavelengthUm: ROCK_GRID_UM, sent: [0.032, 0.034, 0.036, 0.038, 0.042, 0.048, 0.054, 0.055, 0.08], index: 1.49, christiansenUm: 7.5, opticsSource: SRC_ROCKS,
    hardnessMohs: 5.5, permittivity: 5.8, lossTangent: 0.006, radioSource: SRC_RADIO,
  },
  {
    id: 'pumice', kind: 'rock', bonding: 'oxide-silicate', elements: EL_GRANITE, elementsSource: SRC_ROCKS,
    densityKgM3: 650, grainDensityKgM3: 2400, bodySource: SRC_ROCKS, youngPa: 2.5e9, poisson: 0.20, lossFactor: 0.03, flowResistancePaSM2: 8e5,
    pullPa: 0.8e6, pushPa: 6e6, strengthSource: SRC_ROCKS, meltingK: 1380, heatHeldJKgK: 800, heatLedWMK: 0.18, thermalSource: SRC_ROCKS,
    wavelengthUm: ROCK_GRID_UM, sent: [0.42, 0.50, 0.55, 0.58, 0.61, 0.63, 0.64, 0.58, 0.09], index: 1.49, christiansenUm: 7.5, opticsSource: SRC_ROCKS,
    grainM: 3.5e-3, hardnessMohs: 5.5, permittivity: 2.0, lossTangent: 0.004, radioSource: SRC_RADIO,
  },
  {
    id: 'scoria', kind: 'rock', bonding: 'oxide-silicate', elements: EL_GRANITE, elementsSource: SRC_ROCKS,
    densityKgM3: 1450, grainDensityKgM3: 2950, bodySource: SRC_ROCKS, youngPa: 12e9, poisson: 0.23, lossFactor: 0.02, flowResistancePaSM2: 2e6,
    pullPa: 2.5e6, pushPa: 22e6, strengthSource: SRC_ROCKS, meltingK: 1450, heatHeldJKgK: 830, heatLedWMK: 0.55, thermalSource: SRC_ROCKS,
    wavelengthUm: ROCK_GRID_UM, sent: [0.04, 0.045, 0.055, 0.085, 0.11, 0.13, 0.14, 0.13, 0.06], index: 1.58, christiansenUm: 8.4, opticsSource: SRC_ROCKS,
    grainM: 4e-3, hardnessMohs: 5.8, permittivity: 3.6, lossTangent: 0.012, radioSource: SRC_RADIO,
  },
  {
    id: 'chalk', kind: 'rock', bonding: 'oxide-silicate', formula: 'Ca C O3', elements: formulaElements('Ca C O3'), elementsSource: SRC_ROCKS,
    densityKgM3: 2100, grainDensityKgM3: 2710, bodySource: SRC_ROCKS, youngPa: 9e9, poisson: 0.26, lossFactor: 0.02, flowResistancePaSM2: 4e7,
    pullPa: 1.2e6, pushPa: 15e6, strengthSource: SRC_ROCKS, meltingK: 1610, heatHeldJKgK: 820, heatLedWMK: 1.1, thermalSource: SRC_ROCKS,
    wavelengthUm: ROCK_GRID_UM, sent: [0.72, 0.81, 0.85, 0.87, 0.88, 0.88, 0.87, 0.76, 0.05], index: 1.58, christiansenUm: 6.3, opticsSource: SRC_ROCKS,
    grainM: 5e-6, hardnessMohs: 2.0, permittivity: 5.4, lossTangent: 0.005, radioSource: SRC_RADIO,
  },
  {
    id: 'silt', kind: 'soil', bonding: 'oxide-silicate', elements: EL_GRANITE, elementsSource: SRC_ROCKS,
    densityKgM3: 1900, grainDensityKgM3: 2680, bodySource: SRC_ROCKS, youngPa: 4e9, poisson: 0.27, lossFactor: 0.03, flowResistancePaSM2: 8e6,
    pullPa: 0.6e6, pushPa: 8e6, strengthSource: SRC_ROCKS, meltingK: 1500, heatHeldJKgK: 860, heatLedWMK: 1.2, thermalSource: SRC_ROCKS,
    wavelengthUm: ROCK_GRID_UM, sent: [0.14, 0.22, 0.30, 0.36, 0.41, 0.45, 0.46, 0.38, 0.06], index: 1.55, christiansenUm: 7.8, opticsSource: SRC_ROCKS,
    grainM: 2e-5, hardnessMohs: 3.5, permittivity: 4.8, lossTangent: 0.018, radioSource: SRC_RADIO,
  },
  {
    id: 'carbonaceous chondrite', kind: 'asteroid', bonding: 'oxide-silicate', elements: EL_CHONDRITE_C, elementsSource: SRC_SMALL,
    densityKgM3: 1380, grainDensityKgM3: 2420, looseHeap: true, bodySource: SRC_SMALL, youngPa: 4e8, poisson: 0.28, lossFactor: 0.08, flowResistancePaSM2: 3e5,
    bed: { bearingPa: 2e4, pieceM: 7.5e-5 }, pullPa: 5e4, pushPa: 1.2e6, strengthSource: SRC_SMALL, meltingK: 1350, heatHeldJKgK: 880, heatLedWMK: 0.22, thermalSource: SRC_SMALL,
    wavelengthUm: ROCK_GRID_UM, sent: [0.035, 0.044, 0.050, 0.053, 0.055, 0.058, 0.062, 0.065, 0.04], index: 1.62, christiansenUm: 8.8, opticsSource: SRC_SMALL,
    grainM: 7.5e-5, hardnessMohs: 3.2, permittivity: 3.1, lossTangent: 0.025, radioSource: SRC_RADIO,
  },
  {
    id: 'ordinary chondrite', kind: 'asteroid', bonding: 'oxide-silicate', elements: EL_CHONDRITE_S, elementsSource: SRC_SMALL,
    densityKgM3: 2720, grainDensityKgM3: 3450, looseHeap: true, bodySource: SRC_SMALL, youngPa: 1.8e9, poisson: 0.25, lossFactor: 0.04, flowResistancePaSM2: 2e5,
    bed: { bearingPa: 2e4, pieceM: 1e-4 }, pullPa: 2.5e5, pushPa: 8e6, strengthSource: SRC_SMALL, meltingK: 1580, heatHeldJKgK: 760, heatLedWMK: 0.65, thermalSource: SRC_SMALL,
    wavelengthUm: ROCK_GRID_UM, sent: [0.09, 0.14, 0.19, 0.22, 0.18, 0.23, 0.25, 0.23, 0.05], index: 1.68, christiansenUm: 8.6, opticsSource: SRC_SMALL,
    grainM: 1e-4, hardnessMohs: 6.0, permittivity: 5.4, lossTangent: 0.015, radioSource: SRC_RADIO,
  },
  {
    id: 'enstatite achondrite', kind: 'asteroid', bonding: 'oxide-silicate', formula: 'Mg Si O3', elements: formulaElements('Mg Si O3'), elementsSource: SRC_SMALL,
    densityKgM3: 2850, grainDensityKgM3: 3200, bodySource: SRC_SMALL, youngPa: 35e9, poisson: 0.24, lossFactor: 0.012,
    pullPa: 6e6, pushPa: 85e6, strengthSource: SRC_SMALL, meltingK: 1830, heatHeldJKgK: 780, heatLedWMK: 1.9, thermalSource: SRC_SMALL,
    wavelengthUm: ROCK_GRID_UM, sent: [0.34, 0.41, 0.45, 0.47, 0.48, 0.49, 0.50, 0.49, 0.07], index: 1.66, christiansenUm: 8.3, opticsSource: SRC_SMALL,
    grainM: 3e-4, hardnessMohs: 5.5, permittivity: 6.2, lossTangent: 0.004, radioSource: SRC_RADIO,
  },
  {
    id: 'vestoid basalt', kind: 'asteroid', bonding: 'oxide-silicate', elements: mixElementShares([{ elements: formulaElements('Ca Al2 Si2 O8'), massShare: 0.42 }, { elements: formulaElements('Fe Si O3'), massShare: 0.28 }, { elements: formulaElements('Mg Si O3'), massShare: 0.30 }]), elementsSource: SRC_SMALL,
    densityKgM3: 2900, grainDensityKgM3: 3150, bodySource: SRC_SMALL, youngPa: 42e9, poisson: 0.25, lossFactor: 0.01,
    pullPa: 8e6, pushPa: 120e6, strengthSource: SRC_SMALL, meltingK: 1460, heatHeldJKgK: 780, heatLedWMK: 1.7, thermalSource: SRC_SMALL,
    wavelengthUm: ROCK_GRID_UM, sent: [0.16, 0.24, 0.31, 0.34, 0.19, 0.33, 0.36, 0.28, 0.06], index: 1.65, christiansenUm: 8.35, opticsSource: SRC_SMALL,
    grainM: 2e-4, hardnessMohs: 6.0, permittivity: 6.8, lossTangent: 0.009, radioSource: SRC_RADIO,
  },
  {
    id: 'metallic regolith', kind: 'asteroid', bonding: 'metal', formula: 'Fe13 Ni', elements: formulaElements('Fe13 Ni'), elementsSource: SRC_SMALL,
    densityKgM3: 5300, grainDensityKgM3: 7870, looseHeap: true, bodySource: SRC_SMALL, youngPa: 8e9, poisson: 0.28, lossFactor: 0.03, flowResistancePaSM2: 1.5e5,
    bed: { bearingPa: 2e4, pieceM: 1.2e-4 }, pullPa: 2e6, pushPa: 28e6, strengthSource: SRC_SMALL, meltingK: 1800, heatHeldJKgK: 450, heatLedWMK: 8.0, thermalSource: SRC_SMALL,
    wavelengthUm: ROCK_GRID_UM, sent: [0.11, 0.14, 0.17, 0.20, 0.24, 0.28, 0.32, 0.36, 0.55], index: 2.4, opticsSource: SRC_SMALL,
    grainM: 1.2e-4, hardnessMohs: 4.0, permittivity: 18.0, lossTangent: 0.3, conductivitySM: 2e4, radioSource: SRC_RADIO,
  },
  {
    id: 'primitive organic rubble', kind: 'asteroid', bonding: 'organic', elements: mixElementShares([{ elements: EL_CHONDRITE_C, massShare: 0.65 }, { elements: formulaElements('C10 H14 N4 O'), massShare: 0.25 }, { elements: formulaElements('H2 O'), massShare: 0.10 }]), elementsSource: SRC_SMALL,
    densityKgM3: 1100, grainDensityKgM3: 1950, looseHeap: true, bodySource: SRC_SMALL, youngPa: 1.5e8, poisson: 0.30, lossFactor: 0.12, flowResistancePaSM2: 3e5,
    bed: { bearingPa: 2e4, pieceM: 5e-5 }, pullPa: 2e4, pushPa: 4e5, strengthSource: SRC_SMALL, meltingK: 650, heatHeldJKgK: 1150, heatLedWMK: 0.12, thermalSource: SRC_SMALL,
    wavelengthUm: ROCK_GRID_UM, sent: [0.025, 0.031, 0.038, 0.048, 0.064, 0.082, 0.098, 0.11, 0.04], index: 1.58, opticsSource: SRC_SMALL,
    grainM: 5e-5, hardnessMohs: 1.8, permittivity: 2.4, lossTangent: 0.02, radioSource: SRC_RADIO,
  },
  {
    id: 'comet ice-dust', kind: 'asteroid', bonding: 'volatile-ice', elements: EL_COMET, elementsSource: SRC_SMALL,
    densityKgM3: 530, grainDensityKgM3: 1520, looseHeap: true, bodySource: SRC_SMALL, youngPa: 2e7, poisson: 0.25, lossFactor: 0.18, flowResistancePaSM2: 6e4,
    bed: { bearingPa: 5e3, pieceM: 3e-5, frozenTogether: true }, pullPa: 1.5e3, pushPa: 1.2e4, strengthSource: SRC_SMALL, meltingK: 195, heatHeldJKgK: 1550, heatLedWMK: 0.05, thermalSource: SRC_SMALL,
    wavelengthUm: ROCK_GRID_UM, sent: [0.030, 0.036, 0.042, 0.048, 0.055, 0.062, 0.058, 0.045, 0.03], index: 1.42, opticsSource: SRC_SMALL,
    grainM: 3e-5, hardnessMohs: 1.2, permittivity: 1.65, lossTangent: 0.008, radioSource: SRC_RADIO,
  },
  {
    id: 'niobium', kind: 'metal', bonding: 'metal', formula: 'Nb', elements: formulaElements('Nb'), elementsSource: SRC_WORKS,
    densityKgM3: 8570, grainDensityKgM3: 8570, bodySource: SRC_WORKS, youngPa: 1.05e11, poisson: 0.40, lossFactor: 0.0015,
    pullPa: 400e6, pushPa: 420e6, cutPa: 240e6, strengthSource: SRC_WORKS, meltingK: 2750, boilingK: 5017, heatHeldJKgK: 265, heatLedWMK: 53.7, thermalSource: SRC_WORKS,
    wavelengthUm: METAL_7_GRID_UM, sent: [0], metal: { n: [2.2, 2.7, 2.8, 2.7, 2.3, 2.9, 9.5], k: [2.8, 2.9, 3.0, 3.4, 4.6, 8.8, 36] }, index: 1, opticsSource: SRC_WORKS,
    grainM: 4e-5, hardnessMohs: 6.0, permittivity: 1, lossTangent: 100, conductivitySM: 6.93e6, radioSource: SRC_WORKS,
  },
  {
    id: 'titanium', kind: 'metal', bonding: 'metal', formula: 'Ti', elements: formulaElements('Ti'), elementsSource: SRC_WORKS,
    densityKgM3: 4506, grainDensityKgM3: 4506, bodySource: SRC_WORKS, youngPa: 1.16e11, poisson: 0.32, lossFactor: 0.001,
    pullPa: 900e6, pushPa: 950e6, cutPa: 550e6, strengthSource: SRC_WORKS, meltingK: 1941, boilingK: 3560, heatHeldJKgK: 523, heatLedWMK: 21.9, thermalSource: SRC_WORKS,
    wavelengthUm: METAL_7_GRID_UM, sent: [0], metal: { n: [1.7, 2.5, 2.7, 3.1, 3.4, 4.0, 9.0], k: [2.3, 3.3, 3.5, 3.9, 4.3, 6.2, 24] }, index: 1, opticsSource: SRC_WORKS,
    grainM: 3e-5, hardnessMohs: 6.0, permittivity: 1, lossTangent: 100, conductivitySM: 2.38e6, radioSource: SRC_WORKS,
  },
  {
    id: 'carbon fibre', kind: 'polymer', bonding: 'organic', elements: EL_CARBON_FIBRE, elementsSource: SRC_WORKS,
    densityKgM3: 1580, grainDensityKgM3: 1620, bodySource: SRC_WORKS, youngPa: 1.45e11, poisson: 0.28, lossFactor: 0.004,
    pullPa: 1.8e9, pushPa: 1.1e9, cutPa: 95e6, strengthSource: SRC_WORKS, meltingK: 620, heatHeldJKgK: 920, heatLedWMK: 12, thermalSource: SRC_WORKS,
    wavelengthUm: ROCK_GRID_UM, sent: [0.035, 0.038, 0.040, 0.042, 0.046, 0.052, 0.058, 0.062, 0.07], index: 1.58, opticsSource: SRC_WORKS,
    grainM: 7e-6, hardnessMohs: 4.5, permittivity: 14, lossTangent: 0.35, conductivitySM: 2.5e4, radioSource: SRC_RADIO,
  },
  {
    id: 'aramid', kind: 'polymer', bonding: 'organic', formula: 'C14 H10 N2 O2', elements: formulaElements('C14 H10 N2 O2'), elementsSource: SRC_WORKS,
    densityKgM3: 1440, grainDensityKgM3: 1450, bodySource: SRC_WORKS, youngPa: 7e10, poisson: 0.36, lossFactor: 0.018, flowResistancePaSM2: 8e4,
    pullPa: 2.8e9, pushPa: 420e6, cutPa: 65e6, strengthSource: SRC_WORKS, meltingK: 773, heatHeldJKgK: 1420, heatLedWMK: 0.04, thermalSource: SRC_WORKS,
    wavelengthUm: ROCK_GRID_UM, sent: [0.08, 0.22, 0.58, 0.68, 0.72, 0.74, 0.66, 0.52, 0.08], index: 1.54, opticsSource: SRC_WORKS,
    grainM: 1.2e-5, permittivity: 3.5, lossTangent: 0.015, radioSource: SRC_RADIO,
  },
  {
    id: 'lead', kind: 'metal', bonding: 'metal', formula: 'Pb', elements: formulaElements('Pb'), elementsSource: SRC_BUILT,
    densityKgM3: 11340, grainDensityKgM3: 11340, bodySource: SRC_BUILT, youngPa: 1.6e10, poisson: 0.44, lossFactor: 0.025,
    pullPa: 18e6, pushPa: 22e6, cutPa: 12e6, strengthSource: SRC_BUILT, meltingK: 600.6, boilingK: 2022, heatHeldJKgK: 129, heatLedWMK: 35.3, thermalSource: SRC_BUILT,
    wavelengthUm: METAL_7_GRID_UM, sent: [0], metal: { n: [1.8, 2.0, 2.1, 2.3, 2.6, 3.8, 12], k: [3.4, 3.5, 3.7, 4.3, 5.5, 10, 42] }, index: 1, opticsSource: SRC_BUILT,
    grainM: 1e-4, hardnessMohs: 1.5, permittivity: 1, lossTangent: 100, conductivitySM: 4.81e6, radioSource: SRC_BUILT,
  },
  {
    id: 'concrete', kind: 'ceramic', bonding: 'oxide-silicate', elements: mixElementShares([{ elements: formulaElements('Ca3 Si2 O9 H4'), massShare: 0.24 }, { elements: formulaElements('Si O2'), massShare: 0.76 }]), elementsSource: SRC_BUILT,
    densityKgM3: 2300, grainDensityKgM3: 2680, bodySource: SRC_BUILT, youngPa: 30e9, poisson: 0.20, lossFactor: 0.01, flowResistancePaSM2: 3e7,
    pullPa: 3.5e6, pushPa: 35e6, cutPa: 6e6, strengthSource: SRC_BUILT, meltingK: 1720, heatHeldJKgK: 880, heatLedWMK: 1.4, thermalSource: SRC_BUILT,
    wavelengthUm: ROCK_GRID_UM, sent: [0.22, 0.29, 0.32, 0.34, 0.36, 0.37, 0.36, 0.31, 0.06], index: 1.55, christiansenUm: 7.5, opticsSource: SRC_BUILT,
    grainM: 4e-3, hardnessMohs: 4.8, permittivity: 6.2, lossTangent: 0.03, radioSource: SRC_RADIO,
  },
  {
    id: 'mudbrick', kind: 'ceramic', bonding: 'oxide-silicate', elements: mixElementShares([{ elements: formulaElements('K Al3 Si3 O12 H2'), massShare: 0.45 }, { elements: formulaElements('Si O2'), massShare: 0.48 }, { elements: formulaElements('C6 H10 O5'), massShare: 0.07 }]), elementsSource: SRC_BUILT,
    densityKgM3: 1700, grainDensityKgM3: 2550, bodySource: SRC_BUILT, youngPa: 1.8e9, poisson: 0.25, lossFactor: 0.05, flowResistancePaSM2: 4e6,
    pullPa: 0.35e6, pushPa: 2.5e6, strengthSource: SRC_BUILT, meltingK: 1550, heatHeldJKgK: 920, heatLedWMK: 0.65, thermalSource: SRC_BUILT,
    wavelengthUm: ROCK_GRID_UM, sent: [0.10, 0.14, 0.22, 0.33, 0.39, 0.44, 0.45, 0.38, 0.05], index: 1.55, christiansenUm: 7.8, opticsSource: SRC_BUILT,
    grainM: 2e-4, hardnessMohs: 2.2, permittivity: 4.3, lossTangent: 0.025, radioSource: SRC_RADIO,
  },
  {
    id: 'oak timber', kind: 'wood', bonding: 'organic', formula: 'C6 H10 O5', elements: formulaElements('C6 H10 O5'), elementsSource: SRC_BUILT,
    densityKgM3: 750, grainDensityKgM3: 1500, bodySource: SRC_BUILT, youngPa: 12e9, poisson: 0.35, lossFactor: 0.012, flowResistancePaSM2: 8e7,
    pullPa: 95e6, pushPa: 48e6, cutPa: 11e6, strengthSource: SRC_BUILT, heatHeldJKgK: 1700, heatLedWMK: 0.17, thermalSource: SRC_BUILT,
    wavelengthUm: ROCK_GRID_UM, sent: [0.06, 0.09, 0.125, 0.155, 0.32, 0.44, 0.36, 0.24, 0.06], index: 1.53, opticsSource: SRC_BUILT,
    grainM: 3e-4, permittivity: 2.7, lossTangent: 0.03, radioSource: SRC_RADIO,
  },
  {
    id: 'bamboo', kind: 'wood', bonding: 'organic', formula: 'C6 H10 O5', elements: formulaElements('C6 H10 O5'), elementsSource: SRC_BUILT,
    densityKgM3: 620, grainDensityKgM3: 1500, bodySource: SRC_BUILT, youngPa: 15e9, poisson: 0.32, lossFactor: 0.012, flowResistancePaSM2: 6e7,
    pullPa: 140e6, pushPa: 55e6, cutPa: 14e6, strengthSource: SRC_BUILT, heatHeldJKgK: 1680, heatLedWMK: 0.18, thermalSource: SRC_BUILT,
    wavelengthUm: ROCK_GRID_UM, sent: [0.10, 0.16, 0.26, 0.33, 0.48, 0.54, 0.42, 0.28, 0.06], index: 1.53, opticsSource: SRC_BUILT,
    grainM: 2e-4, permittivity: 2.5, lossTangent: 0.03, radioSource: SRC_RADIO,
  },
  {
    id: 'thatch', kind: 'plant', bonding: 'organic', formula: 'C6 H10 O5', elements: formulaElements('C6 H10 O5'), elementsSource: SRC_BUILT,
    densityKgM3: 240, grainDensityKgM3: 1450, looseHeap: true, bodySource: SRC_BUILT, youngPa: 2e8, poisson: 0.25, lossFactor: 0.18, flowResistancePaSM2: 2e4,
    bed: { bearingPa: 2e4, pieceM: 4e-2, tears: true }, pullPa: 1.5e6, pushPa: 4e5, strengthSource: SRC_BUILT, heatHeldJKgK: 1600, heatLedWMK: 0.07, thermalSource: SRC_BUILT,
    wavelengthUm: ROCK_GRID_UM, sent: [0.06, 0.09, 0.14, 0.185, 0.32, 0.42, 0.38, 0.26, 0.05], index: 1.50, opticsSource: SRC_BUILT,
    grainM: 4e-3, permittivity: 1.45, lossTangent: 0.02, radioSource: SRC_RADIO,
  },
  {
    id: 'canvas', kind: 'plant', bonding: 'organic', formula: 'C6 H10 O5', elements: formulaElements('C6 H10 O5'), elementsSource: SRC_BUILT,
    densityKgM3: 650, grainDensityKgM3: 1520, bodySource: SRC_BUILT, youngPa: 4e8, poisson: 0.30, lossFactor: 0.12, flowResistancePaSM2: 6e4,
    pullPa: 65e6, pushPa: 4e6, strengthSource: SRC_BUILT, heatHeldJKgK: 1550, heatLedWMK: 0.09, thermalSource: SRC_BUILT,
    wavelengthUm: ROCK_GRID_UM, sent: [0.32, 0.42, 0.485, 0.52, 0.58, 0.62, 0.54, 0.40, 0.06], index: 1.53, scatterPerM: 3500, opticsSource: SRC_BUILT,
    grainM: 3e-4, permittivity: 2.3, lossTangent: 0.025, radioSource: SRC_RADIO,
  },
  {
    id: 'silicone gel', kind: 'alien', bonding: 'organic', formula: 'C2 H6 Si O', elements: formulaElements('C2 H6 Si O'), elementsSource: SRC_ALIEN,
    densityKgM3: 1180, grainDensityKgM3: 1220, bodySource: SRC_ALIEN, youngPa: 1.5e7, poisson: 0.47, lossFactor: 0.14,
    pullPa: 4.5e6, pushPa: 8e6, strengthSource: SRC_ALIEN, meltingK: 220, heatHeldJKgK: 1460, heatLedWMK: 0.22, thermalSource: SRC_ALIEN,
    wavelengthUm: ROCK_GRID_UM, sent: [0.10, 0.13, 0.16, 0.19, 0.24, 0.27, 0.25, 0.20, 0.07], index: 1.41, scatterPerM: 55, opticsSource: SRC_ALIEN,
    grainM: 1.2e-2, permittivity: 2.9, lossTangent: 0.01, radioSource: SRC_RADIO,
  },
  {
    id: 'biogenic silica glass', kind: 'alien', bonding: 'oxide-silicate', elements: mixElementShares([{ elements: formulaElements('Si O2'), massShare: 0.96 }, { elements: formulaElements('Fe2 O3'), massShare: 0.04 }]), elementsSource: SRC_ALIEN,
    densityKgM3: 2250, grainDensityKgM3: 2280, bodySource: SRC_ALIEN, youngPa: 68e9, poisson: 0.19, lossFactor: 0.002,
    pullPa: 55e6, pushPa: 850e6, strengthSource: SRC_ALIEN, meltingK: 1920, boilingK: 3200, heatHeldJKgK: 740, heatLedWMK: 1.38, thermalSource: SRC_ALIEN,
    wavelengthUm: ROCK_GRID_UM, sent: [0.18, 0.28, 0.34, 0.38, 0.36, 0.42, 0.44, 0.41, 0.08], index: 1.50, scatterPerM: 12, christiansenUm: 7.38, opticsSource: SRC_ALIEN,
    hardnessMohs: 6.2, permittivity: 4.1, lossTangent: 0.002, radioSource: SRC_RADIO,
  },
  {
    id: 'molten sulphur', kind: 'alien', bonding: 'sulphide-halide', formula: 'S', elements: formulaElements('S'), elementsSource: SRC_ALIEN,
    densityKgM3: 1810, grainDensityKgM3: 1920, bodySource: SRC_ALIEN, youngPa: 4e8, poisson: 0.42, lossFactor: 0.22,
    pullPa: 0.8e6, pushPa: 4e6, strengthSource: SRC_ALIEN, meltingK: 388, boilingK: 717.8, heatHeldJKgK: 980, heatLedWMK: 0.16, thermalSource: SRC_ALIEN,
    wavelengthUm: ROCK_GRID_UM, sent: [0.04, 0.14, 0.62, 0.78, 0.84, 0.85, 0.84, 0.80, 0.12], index: 1.95, scatterPerM: 18, opticsSource: SRC_ALIEN,
    grainM: 1e-3, hardnessMohs: 1.5, permittivity: 3.6, lossTangent: 0.004, radioSource: SRC_RADIO,
  },
  {
    id: 'electride bronze', kind: 'alien', bonding: 'metal', elements: mixElementShares([{ elements: formulaElements('Fe'), massShare: 0.82 }, { elements: formulaElements('Ti'), massShare: 0.12 }, { elements: formulaElements('Na'), massShare: 0.06 }]), elementsSource: SRC_ALIEN,
    densityKgM3: 7100, grainDensityKgM3: 7100, bodySource: SRC_ALIEN, youngPa: 1.7e11, poisson: 0.30, lossFactor: 0.003,
    pullPa: 520e6, pushPa: 560e6, cutPa: 310e6, strengthSource: SRC_ALIEN, meltingK: 1680, boilingK: 3000, heatHeldJKgK: 490, heatLedWMK: 38, thermalSource: SRC_ALIEN,
    wavelengthUm: METAL_7_GRID_UM, sent: [0], metal: { n: [2.45, 2.9, 2.9, 3.05, 3.2, 3.9, 6.5], k: [2.9, 3.0, 3.1, 3.8, 4.3, 7.6, 30] }, index: 1, opticsSource: SRC_ALIEN,
    grainM: 4e-5, hardnessMohs: 5.5, permittivity: 1, lossTangent: 90, conductivitySM: 4.5e6, radioSource: SRC_RADIO,
  },
  {
    id: 'solvated ammonia', kind: 'alien', bonding: 'volatile-ice', elements: mixElementShares([{ elements: formulaElements('N H3'), massShare: 0.98 }, { elements: formulaElements('Na'), massShare: 0.02 }]), elementsSource: SRC_ALIEN,
    densityKgM3: 730, grainDensityKgM3: 780, bodySource: SRC_ALIEN, youngPa: 2e7, poisson: 0.46, lossFactor: 0.18,
    pullPa: 1.2e6, pushPa: 3.5e6, strengthSource: SRC_ALIEN, meltingK: 195.4, boilingK: 239.8, heatHeldJKgK: 4700, heatLedWMK: 0.52, thermalSource: SRC_ALIEN,
    wavelengthUm: ROCK_GRID_UM, sent: [0.22, 0.34, 0.14, 0.05, 0.02, 0.01, 0.01, 0.03, 0.05], index: 1.34, scatterPerM: 25, opticsSource: SRC_ALIEN,
    permittivity: 22, lossTangent: 0.35, conductivitySM: 120, radioSource: SRC_RADIO,
  },
  {
    id: 'hydrocarbon wax', kind: 'alien', bonding: 'organic', formula: 'C24 H50', elements: formulaElements('C24 H50'), elementsSource: SRC_ALIEN,
    densityKgM3: 910, grainDensityKgM3: 930, bodySource: SRC_ALIEN, youngPa: 9e8, poisson: 0.40, lossFactor: 0.09,
    pullPa: 8e6, pushPa: 18e6, strengthSource: SRC_ALIEN, meltingK: 330, boilingK: 640, heatHeldJKgK: 2150, heatLedWMK: 0.25, thermalSource: SRC_ALIEN,
    wavelengthUm: ROCK_GRID_UM, sent: [0.28, 0.42, 0.54, 0.62, 0.66, 0.64, 0.42, 0.32, 0.05], index: 1.44, scatterPerM: 180, opticsSource: SRC_ALIEN,
    grainM: 2e-4, hardnessMohs: 1.0, permittivity: 2.25, lossTangent: 0.001, radioSource: SRC_RADIO,
  },
  {
    id: 'brine spar', kind: 'alien', bonding: 'sulphide-halide', elements: mixElementShares([{ elements: formulaElements('Na Cl'), massShare: 0.72 }, { elements: formulaElements('Ca S O6 H4'), massShare: 0.22 }, { elements: formulaElements('Fe2 O3'), massShare: 0.06 }]), elementsSource: SRC_ALIEN,
    densityKgM3: 2240, grainDensityKgM3: 2260, bodySource: SRC_ALIEN, youngPa: 42e9, poisson: 0.26, lossFactor: 0.004,
    pullPa: 5e6, pushPa: 55e6, strengthSource: SRC_ALIEN, meltingK: 1120, heatHeldJKgK: 920, heatLedWMK: 3.4, thermalSource: SRC_ALIEN,
    wavelengthUm: ROCK_GRID_UM, sent: [0.18, 0.26, 0.34, 0.42, 0.48, 0.50, 0.46, 0.38, 0.08], index: 1.54, scatterPerM: 95, opticsSource: SRC_ALIEN,
    grainM: 4e-3, hardnessMohs: 2.6, permittivity: 5.7, lossTangent: 0.008, radioSource: SRC_RADIO,
  },
  {
    id: 'alien shell', kind: 'alien', bonding: 'oxide-silicate', elements: mixElementShares([{ elements: formulaElements('Ca C O3'), massShare: 0.88 }, { elements: formulaElements('C8 H13 N O5'), massShare: 0.12 }]), elementsSource: SRC_ALIEN,
    densityKgM3: 2520, grainDensityKgM3: 2580, bodySource: SRC_ALIEN, youngPa: 55e9, poisson: 0.29, lossFactor: 0.008,
    pullPa: 85e6, pushPa: 320e6, cutPa: 65e6, strengthSource: SRC_ALIEN, meltingK: 1550, heatHeldJKgK: 890, heatLedWMK: 1.8, thermalSource: SRC_ALIEN,
    wavelengthUm: ROCK_GRID_UM, sent: [0.35, 0.46, 0.54, 0.60, 0.64, 0.65, 0.62, 0.52, 0.07], index: 1.52, scatterPerM: 420, christiansenUm: 6.4, opticsSource: SRC_ALIEN,
    grainM: 1e-5, hardnessMohs: 3.8, permittivity: 7.4, lossTangent: 0.009, radioSource: SRC_RADIO,
  },
  {
    id: 'olivine achondrite', kind: 'asteroid', bonding: 'oxide-silicate', elements: mixElementShares([{ elements: formulaElements('Mg2 Si O4'), massShare: 0.78 }, { elements: formulaElements('Fe2 Si O4'), massShare: 0.10 }, { elements: formulaElements('Mg Si O3'), massShare: 0.08 }, { elements: formulaElements('Fe13 Ni'), massShare: 0.04 }]), elementsSource: SRC_SMALL,
    densityKgM3: 3350, grainDensityKgM3: 3420, bodySource: SRC_SMALL, youngPa: 120e9, poisson: 0.25, lossFactor: 0.008,
    pullPa: 12e6, pushPa: 180e6, strengthSource: SRC_SMALL, meltingK: 2050, heatHeldJKgK: 800, heatLedWMK: 2.8, thermalSource: SRC_SMALL,
    wavelengthUm: ROCK_GRID_UM, sent: [0.12, 0.18, 0.24, 0.31, 0.18, 0.22, 0.30, 0.31, 0.05], index: 1.67, christiansenUm: 8.9, opticsSource: SRC_SMALL,
    grainM: 4e-4, hardnessMohs: 6.8, permittivity: 7.0, lossTangent: 0.005, radioSource: SRC_RADIO,
  },
  {
    id: 'animal tissue', kind: 'animal', bonding: 'organic', elements: mixElementShares([{ elements: formulaElements('H2 O'), massShare: 0.70 }, { elements: formulaElements('C44 H70 N12 O14 S'), massShare: 0.22 }, { elements: formulaElements('Ca5 P3 O13 H'), massShare: 0.08 }]), elementsSource: SRC_ORGANISM,
    densityKgM3: 1050, grainDensityKgM3: 1080, bodySource: SRC_ORGANISM, youngPa: 1.2e10, poisson: 0.42, lossFactor: 0.22,
    pullPa: 18e6, pushPa: 35e6, strengthSource: SRC_ORGANISM, heatHeldJKgK: 3420, heatLedWMK: 0.50, thermalSource: SRC_ORGANISM,
    wavelengthUm: ROCK_GRID_UM, sent: [0.08, 0.12, 0.14, 0.26, 0.34, 0.30, 0.14, 0.08, 0.03], index: 1.40, opticsSource: SRC_ORGANISM,
    permittivity: 50, lossTangent: 0.35, radioSource: SRC_RADIO,
  },
  {
    id: 'arthropod cuticle', kind: 'animal', bonding: 'organic', elements: mixElementShares([{ elements: formulaElements('C8 H13 N O5'), massShare: 0.55 }, { elements: formulaElements('H2 O'), massShare: 0.30 }, { elements: formulaElements('C44 H70 N12 O14 S'), massShare: 0.15 }]), elementsSource: SRC_ORGANISM,
    densityKgM3: 1150, grainDensityKgM3: 1250, bodySource: SRC_ORGANISM, youngPa: 6e9, poisson: 0.36, lossFactor: 0.28,
    pullPa: 60e6, pushPa: 90e6, strengthSource: SRC_ORGANISM, heatHeldJKgK: 2100, heatLedWMK: 0.25, thermalSource: SRC_ORGANISM,
    wavelengthUm: ROCK_GRID_UM, sent: [0.05, 0.08, 0.11, 0.15, 0.20, 0.24, 0.18, 0.12, 0.04], index: 1.54, opticsSource: SRC_ORGANISM,
    permittivity: 6.5, lossTangent: 0.08, radioSource: SRC_RADIO,
  },
  {
    id: 'green wood', kind: 'wood', bonding: 'organic', elements: mixElementShares([{ elements: formulaElements('C6 H10 O5'), massShare: 0.55 }, { elements: formulaElements('H2 O'), massShare: 0.45 }]), elementsSource: SRC_ORGANISM,
    densityKgM3: 780, grainDensityKgM3: 1500, bodySource: SRC_ORGANISM, youngPa: 9.5e9, poisson: 0.36, lossFactor: 0.09,
    pullPa: 70e6, pushPa: 34e6, cutPa: 8e6, strengthSource: SRC_ORGANISM, heatHeldJKgK: 2400, heatLedWMK: 0.35, thermalSource: SRC_ORGANISM,
    wavelengthUm: ROCK_GRID_UM, sent: [0.08, 0.14, 0.22, 0.30, 0.44, 0.50, 0.34, 0.22, 0.05], index: 1.50, opticsSource: SRC_ORGANISM,
    grainM: 3e-4, permittivity: 6.0, lossTangent: 0.08, radioSource: SRC_RADIO,
  },
  {
    id: 'hemp fibre', kind: 'plant', bonding: 'organic', formula: 'C6 H10 O5', elements: formulaElements('C6 H10 O5'), elementsSource: SRC_ORGANISM,
    densityKgM3: 1350, grainDensityKgM3: 1500, bodySource: SRC_ORGANISM, youngPa: 1.5e9, poisson: 0.32, lossFactor: 0.14,
    pullPa: 320e6, pushPa: 25e6, strengthSource: SRC_ORGANISM, heatHeldJKgK: 1550, heatLedWMK: 0.14, thermalSource: SRC_ORGANISM,
    wavelengthUm: ROCK_GRID_UM, sent: [0.16, 0.24, 0.33, 0.42, 0.52, 0.56, 0.46, 0.32, 0.06], index: 1.53, opticsSource: SRC_ORGANISM,
    grainM: 2e-4, permittivity: 3.2, lossTangent: 0.03, radioSource: SRC_RADIO,
  },
  {
    id: 'basalt glass', kind: 'ceramic', bonding: 'oxide-silicate', elements: mixElementShares([{ elements: formulaElements('Ca Al2 Si2 O8'), massShare: 0.28 }, { elements: formulaElements('Na Al Si3 O8'), massShare: 0.22 }, { elements: formulaElements('Ca Mg Si2 O6'), massShare: 0.26 }, { elements: formulaElements('Fe Si O3'), massShare: 0.14 }, { elements: formulaElements('Fe3 O4'), massShare: 0.10 }]), elementsSource: SRC_WORKS,
    densityKgM3: 2800, grainDensityKgM3: 2800, bodySource: 'PRIOR: Fiore et al. (2015) Composites B 74, 74 & Ashby (2011) basalt fibre tables', youngPa: 85e9, poisson: 0.24, lossFactor: 0.002,
    pullPa: 180e6, pushPa: 800e6, strengthSource: SRC_WORKS, meltingK: 1450, heatHeldJKgK: 840, heatLedWMK: 1.2, thermalSource: SRC_WORKS,
    wavelengthUm: ROCK_GRID_UM, sent: [0.06, 0.08, 0.10, 0.12, 0.15, 0.18, 0.19, 0.17, 0.08], index: 1.58, christiansenUm: 8.4, opticsSource: SRC_WORKS,
    hardnessMohs: 6.0, permittivity: 6.5, lossTangent: 0.008, radioSource: SRC_RADIO,
  },
  {
    id: 'chitin', kind: 'animal', bonding: 'organic', formula: 'C8 H13 N O5', elements: formulaElements('C8 H13 N O5'), elementsSource: SRC_ORGANISM,
    densityKgM3: 1350, grainDensityKgM3: 1425, bodySource: 'PRIOR: Carlström (1957) & Vincent & Wegst (2004) dry sclerotized chitin shell tables', youngPa: 12e9, poisson: 0.34, lossFactor: 0.04,
    pullPa: 250e6, pushPa: 200e6, strengthSource: SRC_ORGANISM, heatHeldJKgK: 1500, heatLedWMK: 0.22, thermalSource: SRC_ORGANISM,
    wavelengthUm: ROCK_GRID_UM, sent: [0.09, 0.14, 0.19, 0.26, 0.33, 0.36, 0.28, 0.18, 0.05], index: 1.56, opticsSource: SRC_ORGANISM,
    permittivity: 4.5, lossTangent: 0.04, radioSource: SRC_RADIO,
  },
  {
    id: 'carbon nanotube', kind: 'synthetic', bonding: 'covalent-dense', formula: 'C', elements: formulaElements('C'), elementsSource: SRC_WORKS,
    densityKgM3: 1500, grainDensityKgM3: 1600, bodySource: 'PRIOR: Edwards (2000) Acta Astronautica 47, 735 & Yakobson carbon nanotube bundle tables', youngPa: 6e11, poisson: 0.20, lossFactor: 0.002,
    pullPa: 5e10, pushPa: 4e9, strengthSource: SRC_WORKS, meltingK: 3900, heatHeldJKgK: 710, heatLedWMK: 600, thermalSource: SRC_WORKS,
    wavelengthUm: ROCK_GRID_UM, sent: [0.015, 0.015, 0.015, 0.015, 0.02, 0.025, 0.03, 0.035, 0.04], index: 1.5, opticsSource: SRC_WORKS,
    permittivity: 12, lossTangent: 0.3, conductivitySM: 1e6, radioSource: SRC_RADIO,
  },
];
