import { formulaElements, mixElementShares } from './elements';
import { SRC_EARTHS, SRC_GRAINS, SRC_LIVING, SRC_RADIO, SRC_ROCKS, SRC_SNOW } from './ingredients';
import { MINERAL_UM, intimateSent, type Mineral, type MineralShares } from './minerals/light';
import type { StuffSeed } from './numbers';

// source: mineral formulas of tables/minerals.ts; living stuff as humus, cellulose and water
const FORMULA: Record<Mineral, string> = {
  quartz: 'Si O2', orthoclase: 'K Al Si3 O8', albite: 'Na Al Si3 O8', biotite: 'K Mg2 Fe Al Si3 O12 H2', muscovite: 'K Al3 Si3 O12 H2',
  augite: 'Ca Mg Si2 O6', forsterite: 'Mg2 Si O4', magnetite: 'Fe3 O4', volcanicGlass: 'Na Al Si3 O8',
  haematite: 'Fe2 O3', goethite: 'Fe O2 H', clay: 'Al2 Si2 O9 H4', illite: 'K Al3 Si3 O12 H2', chlorite: 'Mg3 Fe2 Al2 Si3 O18 H8',
  calcite: 'Ca C O3', dolomite: 'Ca Mg C2 O6', chalk: 'Ca C O3', halite: 'Na Cl', gypsum: 'Ca S O6 H4', graphite: 'C',
  opal: 'Si O2', sulphur: 'S', pyrite: 'Fe S2', humus: 'C50 H55 N4 O22', manganese: 'Fe O2',
  snow: 'H2 O', ice: 'H2 O', tholin: 'C H N', redSulphur: 'S', so2Ice: 'S O2', n2Ice: 'N2',
  matYellow: 'C50 H55 N4 O22', matOrange: 'C50 H55 N4 O22', matRust: 'C50 H55 N4 O22', matBrown: 'C50 H55 N4 O22', matGreen: 'C50 H55 N4 O22',
  moss: 'C6 H10 O5', sphagnumRed: 'C6 H10 O5', dryGrass: 'C6 H10 O5', grass: 'C6 H10 O5',
  lichenGrey: 'C6 H10 O5', lichenOrange: 'C6 H10 O5', lichenBlack: 'C6 H10 O5', lichenGreen: 'C6 H10 O5', wood: 'C6 H10 O5',
};

export type Lies = 'rock' | 'crust' | 'earth' | 'mat' | 'growth' | 'ice';
type Body = Pick<StuffSeed, 'kind' | 'bonding' | 'densityKgM3' | 'grainDensityKgM3' | 'looseHeap' | 'bed' | 'youngPa' | 'poisson' | 'lossFactor' | 'pullPa' | 'pushPa'
  | 'heatHeldJKgK' | 'heatLedWMK' | 'index' | 'grainM' | 'permittivity' | 'lossTangent' | 'bodySource'>;
// source: ESTIMATE, round numbers of the nearest stuff in tables/base.ts for each way of lying; the grain sizes are those the old land patterns were drawn with
const BODIES: Record<Lies, Body> = {
  rock: {
    kind: 'rock', bonding: 'oxide-silicate', densityKgM3: 2500, youngPa: 3e10, poisson: 0.22,
    lossFactor: 0.02, pullPa: 6e6, pushPa: 7e7, heatHeldJKgK: 800, heatLedWMK: 2.2, index: 1.55,
    grainM: 4e-4, permittivity: 5, lossTangent: 0.01, bodySource: SRC_ROCKS
  },
  crust: {
    kind: 'mineral', bonding: 'oxide-silicate', densityKgM3: 1700, grainDensityKgM3: 2150, youngPa: 5e9,
    poisson: 0.2, lossFactor: 0.03, pullPa: 1e6, pushPa: 1e7, heatHeldJKgK: 850, heatLedWMK: 0.8,
    index: 1.46, grainM: 2e-4, permittivity: 3.6, lossTangent: 0.01, bodySource: SRC_GRAINS
  },
  earth: {
    kind: 'soil', bonding: 'oxide-silicate', densityKgM3: 1450, grainDensityKgM3: 2650, looseHeap: true,
    bed: { bearingPa: 1.5e5, pieceM: 4e-3 }, youngPa: 6e7, poisson: 0.3, lossFactor: 0.08, pullPa: 1e4,
    pushPa: 1e5, heatHeldJKgK: 900, heatLedWMK: 0.3, index: 1.53, grainM: 5e-4, permittivity: 3,
    lossTangent: 0.02, bodySource: SRC_EARTHS
  },
  mat: {
    kind: 'plant', bonding: 'organic', densityKgM3: 1080, grainDensityKgM3: 1300, youngPa: 1e5,
    poisson: 0.45, lossFactor: 0.3, pullPa: 2e3, pushPa: 5e3, heatHeldJKgK: 3700, heatLedWMK: 0.55,
    index: 1.36, grainM: 1e-5, permittivity: 45, lossTangent: 0.2, bodySource: SRC_LIVING
  },
  growth: {
    kind: 'plant', bonding: 'organic', densityKgM3: 300, grainDensityKgM3: 1400, youngPa: 1e7,
    poisson: 0.35, lossFactor: 0.15, pullPa: 1e6, pushPa: 1e6, heatHeldJKgK: 1700, heatLedWMK: 0.1,
    index: 1.42, grainM: 2e-3, permittivity: 2.5, lossTangent: 0.05, bodySource: SRC_LIVING
  },
  ice: {
    kind: 'ice', bonding: 'volatile-ice', densityKgM3: 850, grainDensityKgM3: 920, youngPa: 5e9,
    poisson: 0.32, lossFactor: 0.02, pullPa: 8e5, pushPa: 5e6, heatHeldJKgK: 1900, heatLedWMK: 1.8,
    index: 1.31, grainM: 1e-3, permittivity: 3, lossTangent: 0.001, bodySource: SRC_SNOW
  },
};

// source: cloud/land-kinds lands and matter.ts, mass shares of minerals and pigments ground together
export const MIXTURES = {
  'white sinter': { lies: 'crust', of: { opal: 0.9, clay: 0.06, illite: 0.05, goethite: 0.003 } },
  'old sinter': { lies: 'crust', of: { opal: 0.72, illite: 0.25, humus: 0.012 } },
  'yellow mat': { lies: 'mat', of: { matYellow: 1 } },
  'orange mat': { lies: 'mat', of: { matOrange: 1 } },
  'rust mat': { lies: 'mat', of: { matRust: 1 } },
  'brown mat': { lies: 'mat', of: { matBrown: 1 } },
  'green mat': { lies: 'mat', of: { matGreen: 1 } },
  'pale soil': { lies: 'earth', of: { quartz: 0.7, calcite: 0.25, goethite: 0.03 } },
  'firn': { lies: 'ice', of: { snow: 0.85, ice: 0.25, tholin: 0.004 } },
  'packed ice': { lies: 'ice', of: { ice: 0.6, snow: 0.4 } },
  'salt-stained ice': { lies: 'ice', of: { snow: 0.3, tholin: 0.12, haematite: 0.05, goethite: 0.05 } },
  'bleached wood': { lies: 'growth', of: { wood: 0.93, humus: 0.05 } },
  'checked wood': { lies: 'growth', of: { wood: 0.6, humus: 0.4 } },
  'meadow grass': { lies: 'growth', of: { dryGrass: 0.86, grass: 0.14 } },
  'snow of vents': { lies: 'ice', of: { snow: 1 } },
  'bare ice': { lies: 'ice', of: { ice: 1 } },
  'sulphur dioxide frost': { lies: 'ice', of: { so2Ice: 1, sulphur: 0.03 } },
  'fresh sulphur dioxide frost': { lies: 'ice', of: { so2Ice: 1 } },
  'yellow sulphur': { lies: 'crust', of: { sulphur: 0.9, so2Ice: 0.2, goethite: 0.004 } },
  'orange sulphur': { lies: 'crust', of: { sulphur: 0.35, redSulphur: 0.7 } },
  'olive sulphur': { lies: 'crust', of: { sulphur: 0.5, augite: 0.12, illite: 0.3 } },
  'red plume fallout': { lies: 'crust', of: { redSulphur: 0.8, haematite: 0.08, sulphur: 0.2 } },
  'fresh plume fallout': { lies: 'crust', of: { redSulphur: 0.5, haematite: 0.5 } },
  'black lava crust': { lies: 'rock', of: { augite: 0.5, volcanicGlass: 0.4 } },
  'tar sand': { lies: 'earth', of: { tholin: 0.7, humus: 0.12, ice: 0.1 } },
  'tar-stained soil': { lies: 'earth', of: { tholin: 0.42, ice: 0.3, illite: 0.3 } },
  'tar-stained ice': { lies: 'ice', of: { ice: 0.35, snow: 0.25, tholin: 0.18, illite: 0.2 } },
  'ice cobble': { lies: 'ice', of: { snow: 0.4, ice: 0.3, tholin: 0.16 } },
  'pink nitrogen frost': { lies: 'ice', of: { n2Ice: 0.7, tholin: 0.012, haematite: 0.004, snow: 0.3 } },
  'stained nitrogen frost': { lies: 'ice', of: { n2Ice: 0.5, tholin: 0.10, snow: 0.3 } },
  'nitrogen ice': { lies: 'ice', of: { n2Ice: 1, tholin: 0.005 } },
  'methane frost': { lies: 'ice', of: { n2Ice: 0.6, tholin: 0.05, snow: 0.3 } },
  'red mountain ice': { lies: 'ice', of: { ice: 0.3, tholin: 0.2, haematite: 0.04, snow: 0.3 } },
  'hot basalt': { lies: 'rock', of: { augite: 0.45, albite: 0.35, magnetite: 0.06, illite: 0.12 } },
  'hot basalt dust': { lies: 'earth', of: { augite: 0.35, albite: 0.5, goethite: 0.03 } },
  'rusty dust': { lies: 'earth', of: { haematite: 0.10, goethite: 0.10, clay: 0.3, augite: 0.25, albite: 0.3 } },
  'basalt sand': { lies: 'earth', of: { augite: 0.6, forsterite: 0.15, albite: 0.2, haematite: 0.03 } },
  'rusty basalt': { lies: 'rock', of: { augite: 0.45, albite: 0.35, haematite: 0.05, goethite: 0.05, magnetite: 0.05 } },
  'dusty polar ice': { lies: 'ice', of: { snow: 0.96, haematite: 0.002, goethite: 0.02 } },
  'dusty dry ice': { lies: 'ice', of: { snow: 0.55, haematite: 0.03, goethite: 0.05, clay: 0.25 } },
} as const satisfies Record<string, { lies: Lies; of: MineralShares }>;
export type Mixture = keyof typeof MIXTURES;
export const isMixture = (name: string): name is Mixture => Object.hasOwn(MIXTURES, name);

// source: PRIOR of LAND_LIGHT, beyond the visible a stuff of the ground sends back about what it does at 0.7 um and little in the heat
const BEYOND_UM = [2.2, 5];
export function mixtureSeed(name: Mixture): StuffSeed {
  const { lies, of }: { lies: Lies; of: MineralShares } = MIXTURES[name];
  const parts = Object.entries(of) as [Mineral, number][], sent = MINERAL_UM.map(um => intimateSent(of, um));
  return {
    ...BODIES[lies], id: name,
    elements: mixElementShares(parts.map(([mineral, massShare]) => ({ elements: formulaElements(FORMULA[mineral]), massShare }))),
    elementsSource: SRC_GRAINS, strengthSource: BODIES[lies].bodySource, thermalSource: BODIES[lies].bodySource, radioSource: SRC_RADIO,
    wavelengthUm: [...MINERAL_UM, ...BEYOND_UM], sent: [...sent, sent.at(-1)!, 0.05],
    opticsSource: 'ESTIMATE, cloud/land-kinds mineral spectra from memory, mixed by Kubelka and Munk 1931',
  };
}
