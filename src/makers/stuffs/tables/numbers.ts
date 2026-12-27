import type { Bed } from '../../../core/matter/types';
import { broken } from '../../../core/result';
import type { BondingRegime, ElementShares } from './elements';
import { EXPANSION_PER_K, EXPANSION_SOURCE } from '../expansion';

export interface KnownNumber<Unit extends string = string> {
  readonly known: true;
  readonly value: number;
  readonly unit: Unit;
  readonly range: readonly [min: number, max: number];
  readonly source: string;
  readonly measured: boolean;
}

export interface UnknownNumber<Unit extends string = string> {
  readonly known: false;
  readonly unit: Unit;
  readonly why: string;
  readonly source: string;
  readonly measured: false;
}

export type PhysicalNumber<Unit extends string = string> = KnownNumber<Unit> | UnknownNumber<Unit>;

export type StuffKind =
  | 'mineral'
  | 'rock'
  | 'soil'
  | 'ice'
  | 'metal'
  | 'ceramic'
  | 'wood'
  | 'plant'
  | 'animal'
  | 'polymer'
  | 'coat'
  | 'asteroid'
  | 'alien'
  | 'synthetic';

export interface StuffStiffness {
  readonly youngPa: KnownNumber<'Pa'>;
  readonly shearPa: KnownNumber<'Pa'>;
  readonly bulkPa: KnownNumber<'Pa'>;
  readonly poisson: KnownNumber<'1'>;
}

export interface StuffStrength {
  readonly pullPa: KnownNumber<'Pa'>;
  readonly pushPa: KnownNumber<'Pa'>;
  readonly cutPa: KnownNumber<'Pa'>;
}

export interface StuffThermal {
  readonly meltingK: PhysicalNumber<'K'>;
  readonly boilingK: PhysicalNumber<'K'>;
  readonly heatHeldJKgK: KnownNumber<'J/(kg K)'>;
  readonly heatLedWMK: KnownNumber<'W/(m K)'>;
  readonly inertiaJm2Ks05: KnownNumber<'J/(m2 K s1/2)'>;
  readonly expansionPerK: PhysicalNumber<'1/K'>;
}

export interface StuffOptics {
  readonly wavelengthUm: readonly number[];
  readonly sent: readonly number[];
  readonly index: KnownNumber<'1'>;
  readonly metal?: { readonly n: readonly number[]; readonly k: readonly number[] };
  readonly lossPerM?: readonly number[];
  readonly scatterPerM?: KnownNumber<'1/m'>;
  readonly christiansenUm: PhysicalNumber<'um'>;
  readonly source: string;
  readonly measured: boolean;
}

export interface StuffSound {
  readonly speedMps: KnownNumber<'m/s'>;
  readonly shearSpeedMps: KnownNumber<'m/s'>;
  readonly loss: KnownNumber<'1'>;
  readonly flowResistancePaSM2: PhysicalNumber<'Pa s/m2'>;
}

export interface StuffStructure {
  readonly pores: KnownNumber<'1'>;
  readonly looseHeap: boolean;
  readonly grainM: PhysicalNumber<'m'>;
  readonly hardnessMohs: PhysicalNumber<'Mohs'>;
}

export interface StuffBed {
  readonly bearingPa: PhysicalNumber<'Pa'>;
  readonly pieceM: PhysicalNumber<'m'>;
  readonly rattleShare: PhysicalNumber<'1'>;
  readonly softensAtK: PhysicalNumber<'K'>;
}

export interface StuffRadio {
  readonly permittivity: KnownNumber<'1'>;
  readonly lossTangent: KnownNumber<'1'>;
  readonly conductivitySM: PhysicalNumber<'S/m'>;
}

export interface Stuff {
  readonly id: string;
  readonly row: number;
  readonly kind: StuffKind;
  readonly bonding: BondingRegime;
  readonly formula?: string;
  readonly elements: ElementShares;
  readonly elementsMeta: {
    readonly unit: 'kg/kg';
    readonly source: string;
    readonly measured: boolean;
  };
  readonly density: KnownNumber<'kg/m3'>;
  readonly grainDensity: KnownNumber<'kg/m3'>;
  readonly stiffness: StuffStiffness;
  readonly strength: StuffStrength;
  readonly thermal: StuffThermal;
  readonly optics: StuffOptics;
  readonly sound: StuffSound;
  readonly structure: StuffStructure;
  readonly bed: StuffBed;
  readonly radio: StuffRadio;
}

export interface NamedPhysicalNumber {
  readonly name: string;
  readonly entry: PhysicalNumber;
}

export function known<Unit extends string>(
  value: number,
  unit: Unit,
  range: readonly [number, number],
  source: string,
  measured = false,
): KnownNumber<Unit> {
  if (!Number.isFinite(value) || !Number.isFinite(range[0]) || !Number.isFinite(range[1])) {
    return broken(`non-finite number ${value} [${range[0]}, ${range[1]}] in ${unit}`);
  }
  const lo = Math.min(range[0], value);
  const hi = Math.max(range[1], value);
  return { known: true, value, unit, range: [lo, hi], source, measured };
}

export function span<Unit extends string>(
  value: number,
  unit: Unit,
  lowFactor: number,
  highFactor: number,
  source: string,
  measured = false,
): KnownNumber<Unit> {
  const a = value * lowFactor;
  const b = value * highFactor;
  return known(value, unit, [Math.min(a, b), Math.max(a, b)], source, measured);
}

export function unknown<Unit extends string>(
  unit: Unit,
  why: string,
  source: string,
): UnknownNumber<Unit> {
  return { known: false, unit, why, source, measured: false };
}

export interface BedSeed { readonly bearingPa: number; readonly pieceM: number; readonly frozenTogether?: true; readonly tears?: true }

export interface StuffSeed {
  readonly id: string;
  readonly kind: StuffKind;
  readonly bonding: BondingRegime;
  readonly formula?: string;
  readonly elements: ElementShares;
  readonly elementsSource: string;
  readonly densityKgM3: number;
  readonly grainDensityKgM3?: number;
  readonly looseHeap?: boolean;
  readonly bodySource: string;
  readonly youngPa: number;
  readonly poisson: number;
  readonly lossFactor: number;
  readonly flowResistancePaSM2?: number;
  readonly bed?: BedSeed;
  readonly pullPa: number;
  readonly pushPa: number;
  readonly cutPa?: number;
  readonly strengthSource: string;
  readonly meltingK?: number;
  readonly meltingWhy?: string;
  readonly boilingK?: number;
  readonly boilingWhy?: string;
  readonly heatHeldJKgK: number;
  readonly heatLedWMK?: number;
  readonly inertiaJm2Ks05?: number;
  readonly thermalSource: string;
  readonly wavelengthUm: readonly number[];
  readonly sent: readonly number[];
  readonly index: number;
  readonly metal?: { readonly n: readonly number[]; readonly k: readonly number[] };
  readonly lossPerM?: readonly number[];
  readonly scatterPerM?: number;
  readonly christiansenUm?: number;
  readonly opticsSource: string;
  readonly grainM?: number;
  readonly grainWhy?: string;
  readonly hardnessMohs?: number;
  readonly hardnessWhy?: string;
  readonly permittivity: number;
  readonly lossTangent: number;
  readonly conductivitySM?: number;
  readonly radioSource: string;
}

// source: thermal inertia is sqrt(k rho c), so of a stuff's inertia and its conductivity k one is given and the other follows.
export function heatOf({ id, densityKgM3, heatHeldJKgK, heatLedWMK: given, inertiaJm2Ks05 }: StuffSeed): { inertia: number; heatLedWMK: number } {
  const held = densityKgM3 * heatHeldJKgK;
  if (given !== undefined) return { inertia: Math.sqrt(given * held), heatLedWMK: given };
  if (inertiaJm2Ks05 === undefined) return broken(`'${id}' has neither conductivity nor thermal inertia`);
  return { inertia: inertiaJm2Ks05, heatLedWMK: inertiaJm2Ks05 ** 2 / held };
}

export const expansionOf = (id: string): number | undefined => Object.hasOwn(EXPANSION_PER_K, id) ? EXPANSION_PER_K[id] : undefined;

export function poresOf({ densityKgM3, grainDensityKgM3 = densityKgM3 }: StuffSeed): { grainKgM3: number; poresFraction: number } {
  const grainKgM3 = Math.max(densityKgM3, grainDensityKgM3);
  return { grainKgM3, poresFraction: Math.min(0.995, Math.max(0, 1 - densityKgM3 / grainKgM3)) };
}

// source: PRIOR: the pressure a bed gives way under, the size of what breaks free of it, and the share of a break's work that sets that swinging, less where the work breaks bonds, in grains frozen together and in leaves and straw that tear. From memory of penetrometer readings of snow (Mellor 1975) and of soil tables; the shares nobody has measured.
const BED_SOURCE = 'PRIOR: from memory of Mellor 1975 for snow and of soil tables; the share that rattles is a guess of ours', BONDED_RATTLE = 0.001;
export const LOOSE_RATTLE = 0.01;
export function bedOf({ id, bed, looseHeap, meltingK }: Pick<StuffSeed, 'id' | 'bed' | 'looseHeap' | 'meltingK'>): Bed | null {
  if (!bed) return looseHeap ? broken(`'${id}' lies loose and does not say what it bears`) : null;
  const { bearingPa, pieceM, frozenTogether, tears } = bed;
  if (!frozenTogether) return { bearingPa, pieceM, rattleShare: tears ? BONDED_RATTLE : LOOSE_RATTLE };
  return { bearingPa, pieceM, rattleShare: BONDED_RATTLE, softensAtK: meltingK ?? broken(`'${id}' is frozen together and does not say where it melts`) };
}
function bedNumbers(bed: Bed | null): StuffBed {
  const firm = 'does not yield under a foot';
  if (!bed) return { bearingPa: unknown('Pa', firm, BED_SOURCE), pieceM: unknown('m', firm, BED_SOURCE), rattleShare: unknown('1', firm, BED_SOURCE), softensAtK: unknown('K', firm, BED_SOURCE) };
  return { bearingPa: span(bed.bearingPa, 'Pa', 0.3, 3, BED_SOURCE), pieceM: span(bed.pieceM, 'm', 0.3, 3, BED_SOURCE), rattleShare: span(bed.rattleShare, '1', 0.1, 10, BED_SOURCE),
    softensAtK: bed.softensAtK === undefined ? unknown('K', 'its pieces are not frozen together', BED_SOURCE) : span(bed.softensAtK, 'K', 1, 1, BED_SOURCE) };
}

// source: PRIOR, ours: the ranges are the same shares of the value for every stuff, a guess at how far one of its kind differs from another.
export function buildStuff(row: number, seed: StuffSeed): Stuff {
  const densityKgM3 = seed.densityKgM3;
  const { grainKgM3, poresFraction } = poresOf(seed);
  const nu = seed.poisson;
  const youngPa = seed.youngPa;
  // source: isotropic linear elasticity G = E / (2 (1 + nu)), K = E / (3 (1 - 2 nu))
  const shearPa = youngPa / (2 * (1 + nu));
  const bulkPa = youngPa / (3 * Math.max(0.01, 1 - 2 * nu));
  // source: longitudinal P-wave speed sqrt(E (1 - nu) / ((1 + nu) (1 - 2 nu) rho)) and shear S-wave speed sqrt(G / rho) (Kinsler et al., Fundamentals of Acoustics)
  const pSpeedMps = Math.sqrt(youngPa * (1 - nu) / ((1 + nu) * Math.max(0.01, 1 - 2 * nu) * densityKgM3));
  const sSpeedMps = Math.sqrt(shearPa / densityKgM3);
  const cutPa = seed.cutPa ?? 0.6 * Math.sqrt(seed.pullPa * seed.pushPa);
  const { inertia, heatLedWMK } = heatOf(seed), expansion = expansionOf(seed.id);

  return {
    id: seed.id,
    row,
    kind: seed.kind,
    bonding: seed.bonding,
    ...(seed.formula !== undefined && { formula: seed.formula }),
    elements: seed.elements,
    elementsMeta: {
      unit: 'kg/kg',
      source: seed.elementsSource,
      measured: false,
    },
    density: span(densityKgM3, 'kg/m3', 0.88, 1.12, seed.bodySource),
    grainDensity: span(grainKgM3, 'kg/m3', 0.94, 1.06, seed.bodySource),
    stiffness: {
      youngPa: span(youngPa, 'Pa', 0.65, 1.45, seed.bodySource),
      shearPa: span(shearPa, 'Pa', 0.65, 1.45, seed.bodySource),
      bulkPa: span(bulkPa, 'Pa', 0.70, 1.35, seed.bodySource),
      poisson: known(nu, '1', [Math.max(0.02, nu - 0.08), Math.min(0.495, nu + 0.08)], seed.bodySource),
    },
    strength: {
      pullPa: span(seed.pullPa, 'Pa', 0.55, 1.65, seed.strengthSource, false),
      pushPa: span(seed.pushPa, 'Pa', 0.60, 1.55, seed.strengthSource, false),
      cutPa: span(cutPa, 'Pa', 0.55, 1.60, seed.strengthSource, false),
    },
    thermal: {
      meltingK: seed.meltingK !== undefined
        ? known(seed.meltingK, 'K', [seed.meltingK * 0.93, seed.meltingK * 1.07], seed.thermalSource, false)
        : unknown('K', seed.meltingWhy ?? 'decomposes or chars before a sharp melting point', seed.thermalSource),
      boilingK: seed.boilingK !== undefined
        ? known(seed.boilingK, 'K', [seed.boilingK * 0.93, seed.boilingK * 1.07], seed.thermalSource, false)
        : unknown('K', seed.boilingWhy ?? 'decomposes or dissociates before boiling at 1 atm', seed.thermalSource),
      heatHeldJKgK: span(seed.heatHeldJKgK, 'J/(kg K)', 0.85, 1.18, seed.thermalSource, false),
      heatLedWMK: span(heatLedWMK, 'W/(m K)', 0.65, 1.50, seed.thermalSource, false),
      inertiaJm2Ks05: span(inertia, 'J/(m2 K s1/2)', 0.80, 1.25, seed.thermalSource),
      expansionPerK: expansion !== undefined ? span(expansion, '1/K', 0.8, 1.25, EXPANSION_SOURCE) : unknown('1/K', 'not looked up yet', EXPANSION_SOURCE),
    },
    optics: {
      wavelengthUm: seed.wavelengthUm,
      sent: seed.sent,
      index: known(seed.index, '1', [Math.max(1, seed.index * 0.95), Math.max(1, seed.index * 1.06)], seed.opticsSource),
      ...(seed.metal !== undefined && { metal: seed.metal }),
      ...(seed.lossPerM !== undefined && { lossPerM: seed.lossPerM }),
      ...(seed.scatterPerM !== undefined && {
        scatterPerM: span(seed.scatterPerM, '1/m', 0.5, 2.0, seed.opticsSource),
      }),
      christiansenUm: seed.christiansenUm !== undefined
        ? known(seed.christiansenUm, 'um', [seed.christiansenUm - 0.35, seed.christiansenUm + 0.35], seed.opticsSource, false)
        : unknown('um', 'no sharp silicate/oxyanion Christiansen emission peak', seed.opticsSource),
      source: seed.opticsSource,
      measured: false,
    },
    sound: {
      speedMps: span(pSpeedMps, 'm/s', 0.80, 1.25, seed.bodySource),
      shearSpeedMps: span(sSpeedMps, 'm/s', 0.80, 1.25, seed.bodySource),
      loss: span(seed.lossFactor, '1', 0.5, 2.0, seed.bodySource),
      flowResistancePaSM2: seed.flowResistancePaSM2 !== undefined
        ? span(seed.flowResistancePaSM2, 'Pa s/m2', 0.4, 2.5, seed.bodySource, false)
        : unknown('Pa s/m2', 'impermeable or closed-pore solid conducts no Darcy air flow', seed.bodySource),
    },
    structure: {
      pores: known(poresFraction, '1', [Math.max(0, poresFraction - 0.08), Math.min(0.995, poresFraction + 0.08)], seed.bodySource, false),
      looseHeap: seed.looseHeap ?? false,
      grainM: seed.grainM !== undefined
        ? span(seed.grainM, 'm', 0.25, 4.0, seed.bodySource, false)
        : unknown('m', seed.grainWhy ?? 'amorphous, glassy or continuous film without discrete crystal grains', seed.bodySource),
      hardnessMohs: seed.hardnessMohs !== undefined
        ? known(seed.hardnessMohs, 'Mohs', [Math.max(0.2, seed.hardnessMohs - 0.6), Math.min(10, seed.hardnessMohs + 0.6)], seed.strengthSource, false)
        : unknown('Mohs', seed.hardnessWhy ?? 'fibrous, cellular or unconsolidated stuff not rated on Mohs mineral scale', seed.strengthSource),
    },
    bed: bedNumbers(bedOf(seed)),
    radio: {
      permittivity: known(seed.permittivity, '1', [Math.max(1, seed.permittivity * 0.82), seed.permittivity * 1.22], seed.radioSource, false),
      lossTangent: span(seed.lossTangent, '1', 0.35, 3.0, seed.radioSource, false),
      conductivitySM: seed.conductivitySM !== undefined
        ? span(seed.conductivitySM, 'S/m', 0.3, 3.0, seed.radioSource, false)
        : unknown('S/m', 'dry dielectric insulator with negligible DC conductivity', seed.radioSource),
    },
  };
}
