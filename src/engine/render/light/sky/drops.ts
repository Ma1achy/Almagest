import { WATER_VAPOUR } from '../../../../core/physics/matter/vapour';
import { mie } from '../../../../makers/land/planet-sites/air';
import { atOnce } from '../../../../makers/cosmos/galaxy/slices';
import type { DropSizes } from '../../../../universe/systems/air/gives';
import { phaseAnglesRad, skyBandsUm } from './bands';


// source: planet-air/phases.py, visible water dispersion fit at 400, 590 and 700 nm.
function indexAt(um: number, index: number): number {
  return index === WATER_VAPOUR.refractiveIndex ? 1.3199 + 0.00653 / um ** 2 - 0.0001 / um ** 4 : index;
}

// source: planet-air/phases.py, projected stellar chord quadrature.
function overDisc(phase: Float64Array, angle: number, radiusRad: number): number {
  let sum = 0, weight = 0;
  for (let j = 0; j < 9; j++) {
    const x = (j + 0.5) / 4.5 - 1, chord = Math.sqrt(1 - x * x);
    const theta = Math.PI - Math.abs(Math.PI - Math.abs(angle + x * radiusRad));
    const at = Math.sqrt(theta / Math.PI) * (phase.length - 1), i = Math.floor(at);
    const a = phaseAnglesRad[i]!, b = phaseAnglesRad[Math.ceil(at)]!;
    const ratio = b === a ? 0 : (theta - a) / (b - a);
    sum += chord * (phase[i]! + ratio * (phase[Math.ceil(at)]! - phase[i]!));
    weight += chord;
  }
  return sum / weight;
}

export const dropPhase = (sizes: DropSizes, radiusRad: number): Float32Array => atOnce(dropPhaseSteps(sizes, radiusRad));

export function* dropPhaseSteps(sizes: DropSizes, radiusRad: number): Generator<void, Float32Array> {
  const cosines = phaseAnglesRad.map(Math.cos);
  const data = new Float32Array(4 * (1 + cosines.length));
  const { samples, variance, radiusUm, refractiveIndex } = sizes;
  // source: planet-air/phases.py, gamma distribution of spherical radii. BHMIE returns intensity per geometrical cross section.
  const low = Math.max(0.3, 1 - 2.2 * Math.sqrt(variance)), high = 1 + 2.8 * Math.sqrt(variance);
  for (const [band, um] of skyBandsUm.entries()) {
    const phase = new Float64Array(cosines.length);
    for (let i = 0; i < samples; i++) {
      const r = low + (high - low) * i / (samples - 1);
      const weight = Math.exp((Math.log(r) + 1 - r) / variance - Math.log(r));
      const { to } = mie(2 * Math.PI * r * radiusUm / um, indexAt(um, refractiveIndex), 0, cosines);
      for (let j = 0; j < phase.length; j++) phase[j]! += weight * to[j]!;
      yield;
    }
    if (radiusRad > 0) {
      const disc = phase.slice();
      phaseAnglesRad.forEach((angle, j) => { phase[j] = overDisc(disc, angle, radiusRad); });
    }
    let mean = 0;
    for (let j = 1; j < phase.length; j++) mean += (phase[j]! + phase[j - 1]!) * (cosines[j - 1]! - cosines[j]!) / 4;
    data[band] = 1;
    phase.forEach((value, j) => { data[4 * (j + 1) + band] = value / mean; });
  }
  return data;
}
