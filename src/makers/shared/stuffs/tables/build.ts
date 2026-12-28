import type { Bed } from '../../../../core/physics/matter/types';
import { EXPANSION_SOURCE } from '../expansion';
import { type StuffBed, type Stuff, known, span, unknown, type StuffSeed, heatOf, expansionOf, poresOf, BED_SOURCE, bedOf } from './numbers';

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
