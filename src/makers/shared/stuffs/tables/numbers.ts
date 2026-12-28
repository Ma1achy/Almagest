import type { Bed } from '../../../../core/physics/matter/types';
import { broken } from '../../../../core/result';
import type { BondingRegime, ElementShares } from './elements';
import { EXPANSION_PER_K } from '../expansion';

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

// source: PRIOR: the pressure a bed gives way under, the size of what breaks free of it,
// source: PRIOR, the share of a break's work that sets that swinging, less where the work breaks bonds, in grains frozen together and in leaves and straw that tear.
// source: From memory of penetrometer readings of snow (Mellor 1975) and of soil tables; the shares nobody has measured.
export const BED_SOURCE = 'PRIOR: from memory of Mellor 1975 for snow and of soil tables; the share that rattles is a guess of ours', BONDED_RATTLE = 0.001;
export const LOOSE_RATTLE = 0.01;
export function bedOf({ id, bed, looseHeap, meltingK }: Pick<StuffSeed, 'id' | 'bed' | 'looseHeap' | 'meltingK'>): Bed | null {
  if (!bed) return looseHeap ? broken(`'${id}' lies loose and does not say what it bears`) : null;
  const { bearingPa, pieceM, frozenTogether, tears } = bed;
  if (!frozenTogether) return { bearingPa, pieceM, rattleShare: tears ? BONDED_RATTLE : LOOSE_RATTLE };
  return { bearingPa, pieceM, rattleShare: BONDED_RATTLE, softensAtK: meltingK ?? broken(`'${id}' is frozen together and does not say where it melts`) };
}
