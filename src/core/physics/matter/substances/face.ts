import type { SolidBody, Substance } from '../types';
import { broken, failed, succeeded, type Result } from '../../../result';
import { BASE_STUFF_SEEDS, SAMPLE_STUFF_SEEDS } from './tables/base';
import { EXTRA_STUFF_SEEDS } from './tables/extra';
import { mineralSeed } from './tables/minerals/rows';
import { buildStuff } from './tables/build';
import { bedOf, expansionOf, heatOf, poresOf, type NamedPhysicalNumber, type Stuff, type StuffSeed } from './tables/numbers';
import { PLANT_STUFF_SEEDS } from './tables/plant';
import { MIXTURES, mixtureSeed, type Mixture } from './tables/mixtures';

export interface StuffFault { readonly kind: 'unknown-stuff'; readonly id: string }

const bulkIce = BASE_STUFF_SEEDS.find(seed => seed.id === 'clear ice') ?? broken('Give the ice crystal its bulk ice record');
// source: Beer limit for the crystal between explicitly modelled inclusions in the ice family
const crystalIce = { ...bulkIce, id: 'bubble-free ice', scatterPerM: 0,
  opticsSource: bulkIce.opticsSource + ' Crystal between inclusions, no volume scattering.' };
// source: Handbook of Mineralogy, galena PbS, density kg/m³ and Mohs hardness. ESTIMATE, bulk elastic and thermal properties of PbS grains.
const galena = {
  ...mineralSeed({
    id: 'galena', formula: 'Pb S', bonding: 'sulphide-halide', rho: 7580, youngGPa: 70, nu: 0.28,
    mohs: 2.5, meltK: 1387, cp: 210, eps: 17, spec: { index: 4, greyCm: 100000 },
  }),
  opticsSource: 'ESTIMATE, opaque PbS frost without a measured grain spectrum, visible index 3–5 and absorption 50000–200000 per cm.',
};
const SEEDS: readonly StuffSeed[] = [...BASE_STUFF_SEEDS, ...PLANT_STUFF_SEEDS, ...EXTRA_STUFF_SEEDS, crystalIce, galena,
  ...(Object.keys(MIXTURES) as Mixture[]).map(mixtureSeed), ...SAMPLE_STUFF_SEEDS];

const ROWS: ReadonlyMap<string, number> = new Map(SEEDS.map(({ id }, row) => [id, row]));
if (ROWS.size !== SEEDS.length) broken('two stuffs of one name');

export const stuffRow = (id: string): number | undefined => ROWS.get(id);

export const allStuffs = (): readonly Stuff[] => SEEDS.map((seed, row) => buildStuff(row, seed));

export function stuffById(id: string): Result<Stuff, StuffFault> {
  const row = stuffRow(id);
  return row === undefined ? failed({ kind: 'unknown-stuff', id }) : succeeded(buildStuff(row, SEEDS[row]!));
}
export function densityOf(id: string): number {
  const found = stuffById(id);
  return found.ok ? found.value.density.value : broken(`missing stuff '${id}'`);
}

export function stuffNumbers(stuff: Stuff): readonly NamedPhysicalNumber[] {
  const list: NamedPhysicalNumber[] = [
    { name: 'density', entry: stuff.density },
    { name: 'grainDensity', entry: stuff.grainDensity },
    { name: 'stiffness.youngPa', entry: stuff.stiffness.youngPa },
    { name: 'stiffness.shearPa', entry: stuff.stiffness.shearPa },
    { name: 'stiffness.bulkPa', entry: stuff.stiffness.bulkPa },
    { name: 'stiffness.poisson', entry: stuff.stiffness.poisson },
    { name: 'strength.pullPa', entry: stuff.strength.pullPa },
    { name: 'strength.pushPa', entry: stuff.strength.pushPa },
    { name: 'strength.cutPa', entry: stuff.strength.cutPa },
    { name: 'thermal.meltingK', entry: stuff.thermal.meltingK },
    { name: 'thermal.boilingK', entry: stuff.thermal.boilingK },
    { name: 'thermal.heatHeldJKgK', entry: stuff.thermal.heatHeldJKgK },
    { name: 'thermal.heatLedWMK', entry: stuff.thermal.heatLedWMK },
    { name: 'thermal.inertiaJm2Ks05', entry: stuff.thermal.inertiaJm2Ks05 },
    { name: 'thermal.expansionPerK', entry: stuff.thermal.expansionPerK },
    { name: 'optics.index', entry: stuff.optics.index },
    { name: 'optics.christiansenUm', entry: stuff.optics.christiansenUm },
    { name: 'sound.speedMps', entry: stuff.sound.speedMps },
    { name: 'sound.shearSpeedMps', entry: stuff.sound.shearSpeedMps },
    { name: 'sound.loss', entry: stuff.sound.loss },
    { name: 'sound.flowResistancePaSM2', entry: stuff.sound.flowResistancePaSM2 },
    { name: 'structure.pores', entry: stuff.structure.pores },
    { name: 'structure.grainM', entry: stuff.structure.grainM },
    { name: 'structure.hardnessMohs', entry: stuff.structure.hardnessMohs },
    { name: 'bed.bearingPa', entry: stuff.bed.bearingPa },
    { name: 'bed.pieceM', entry: stuff.bed.pieceM },
    { name: 'bed.rattleShare', entry: stuff.bed.rattleShare },
    { name: 'bed.softensAtK', entry: stuff.bed.softensAtK },
    { name: 'radio.permittivity', entry: stuff.radio.permittivity },
    { name: 'radio.lossTangent', entry: stuff.radio.lossTangent },
    { name: 'radio.conductivitySM', entry: stuff.radio.conductivitySM },
  ];
  if (stuff.optics.scatterPerM) {
    list.push({ name: 'optics.scatterPerM', entry: stuff.optics.scatterPerM });
  }
  return list;
}

function bodyOf(seed: StuffSeed): SolidBody {
  const { id, densityKgM3, youngPa, poisson, lossFactor, looseHeap = false, flowResistancePaSM2, heatHeldJKgK, bodySource } = seed,
    { grainKgM3, poresFraction } = poresOf(seed),
    expansionPerK = expansionOf(id);
  return {
    densityKgM3, youngPa, poisson, lossFactor, looseHeap,
    ...((looseHeap || poresFraction > 1e-4) && { grainDensityKgM3: grainKgM3 }),
    ...(flowResistancePaSM2 !== undefined && { flowResistivityPaSM2: flowResistancePaSM2 }),
    heat: { heldJKgK: heatHeldJKgK, ledWMK: heatOf(seed).heatLedWMK, ...(expansionPerK !== undefined && { expansionPerK }) }, bed: bedOf(seed), source: bodySource
  };
}

function substanceOf(seed: StuffSeed): Substance {
  const { id, wavelengthUm, sent, metal, lossPerM, scatterPerM, sheetM, index, opticsSource } = seed;
  return {
    id, um: wavelengthUm, sent, index, inertia: heatOf(seed).inertia, body: bodyOf(seed), source: opticsSource, measured: false,
    ...(metal !== undefined && { metal }), ...(lossPerM !== undefined && { lossPerM }), ...(scatterPerM !== undefined && { scatterPerM }), ...(sheetM !== undefined && { sheetM }),
  };
}
export const STUFF_SUBSTANCES: readonly Substance[] = SEEDS.map(substanceOf);

export function structureOf(name: string) {
  const found = stuffById(name);
  if (!found.ok) return broken('Include the parent substance ' + name);
  return found.value.structure;
}

export function grainSize(name: string) {
  const size = structureOf(name).grainM;
  return size.known ? size.value : undefined;
}

export function grainM(name: string) {
  return grainSize(name) ?? broken('Give the grain size of ' + name + ' in metres');
}
