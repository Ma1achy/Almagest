import { each } from '../../../../math/geometry/components';
import { scale, type Vector3 } from '../../../../math/vec';
import { failed, succeeded, type Result } from '../../../../result';
import { interpolateAt } from '../../../light/emission/bands';
import type { BandMedium } from '../../../light/within/profile';
import { PAINT_UM } from '../paint';
import { pile } from '../pile';
import { poresOf, type Stuff, type StuffSeed } from './numbers';

// source: geometric optics estimate for opaque grains larger than the wavelength. Projected area per unit solid volume is 3 / (2 diameter).
function projectedAreaPerM(solids: number, grainM: number): number {
  return 1.5 * solids / grainM;
}

export function scatteringBed(seed: StuffSeed & { grainM: number; scatterPerM?: never }): StuffSeed {
  const solids = 1 - poresOf(seed).poresFraction;
  return { ...seed, scatterPerM: projectedAreaPerM(solids, seed.grainM), opticsSource: seed.opticsSource + ', scattering estimated from projected grain area and packing' };
}

export interface ScatteringRecord extends BandMedium {
  readonly estimated: boolean;
  readonly source: string;
}

type Missing = { readonly kind: 'missing-optics'; readonly id: string; readonly what: string };

// source: Jensen, Marschner, Levoy & Hanrahan (2001), A Practical Model for Subsurface Light Transport, optical coefficients, doi:10.1145/383259.383319.
// source: ESTIMATE from memory. RGB reduced coefficients in inverse mm, isotropic similarity approximation and assignment to paint bands.
function reduced(sample: string, index: number, scatterPerMm: Vector3, lossPerMm: Vector3): ScatteringRecord {
  return {
    index, asymmetryG: 0, scatterPerM: scale(scatterPerMm, 1000), lossPerM: scale(lossPerMm, 1000),
    estimated: true, source: 'Jensen et al. (2001), ' + sample + ', estimated RGB transport from reduced coefficients',
  };
}

const coefficients = new Map<string, ScatteringRecord>([
  ['light skin', reduced('Skin2', 1.3, [1.09, 1.59, 1.79], [0.013, 0.070, 0.145])],
  ['dark skin', reduced('Skin1', 1.3, [0.74, 0.88, 1.01], [0.032, 0.17, 0.48])],
  ['flesh', reduced('Chicken1', 1.3, [0.15, 0.21, 0.38], [0.015, 0.077, 0.19])],
  ['apple', reduced('Apple', 1.3, [2.29, 2.39, 1.97], [0.003, 0.0034, 0.046])],
  ['marble', reduced('Marble', 1.5, [2.19, 2.62, 3], [0.0021, 0.0041, 0.0071])],
  ['whole milk', reduced('Wholemilk', 1.3, [2.55, 3.21, 3.77], [0.0011, 0.0024, 0.014])],
]);

export function visibleCoefficients(id: string): Result<ScatteringRecord, Missing> {
  const record = coefficients.get(id);
  return record ? succeeded(record) : failed({ kind: 'missing-optics', id, what: 'visible transport measurements' });
}

// source: Kubelka & Munk (1931). Invert the existing infinite pile using bisection to binary64 precision.
function lossRatio(sent: number): number {
  let low = 0, high = 1 / sent;
  for (let step = 0; step < 53; step++) {
    const middle = (low + high) / 2;
    if (pile(1 + middle) > sent) low = middle;
    else high = middle;
  }
  return low;
}

export function scatteringOf(stuff: Stuff): Result<ScatteringRecord, Missing> {
  const { id, optics, structure } = stuff;
  const supplied = coefficients.get(id);
  if (supplied && !optics.lossPerM) return succeeded(supplied);
  const missing = (what: string): Result<never, Missing> => failed({ kind: 'missing-optics', id, what });
  if (optics.metal) return missing('dielectric scattering');
  let scatter = optics.scatterPerM?.value;
  let source = optics.source;
  if (scatter === undefined && (structure.looseHeap || structure.pores.value > 0) && structure.grainM.known) {
    scatter = projectedAreaPerM(1 - structure.pores.value, structure.grainM.value);
    source += ', estimated scattering from projected grain area';
  }
  if (scatter === undefined) return missing('scattering per metre');
  const bands = (values: readonly number[]) => each(c => interpolateAt(optics.wavelengthUm, values, PAINT_UM[c]!));
  let lossPerM: Vector3;
  if (optics.lossPerM) lossPerM = bands(optics.lossPerM);
  else {
    const sent = bands(optics.sent);
    if (scatter === 0 || sent.some(value => !(value > 0 && value <= 1))) return missing('absorption per metre');
    lossPerM = scale(each(c => lossRatio(sent[c]!)), scatter);
    source += ', loss estimated from infinite-pile reflectance';
  }
  return succeeded({
    index: optics.index.value, scatterPerM: [scatter, scatter, scatter], lossPerM,
    asymmetryG: 0, estimated: true, source: source + ', isotropic transport estimate',
  });
}
