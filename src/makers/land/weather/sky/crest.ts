import type { Vector3 } from '../../../../core/math/vec';
import type { WaveStratum } from './scorer';
import { dryLapseRateKM, scaleHeightM } from '../math';
import type { WeatherWorld } from '../records';
import { extinctionPerKm } from '../../../../core/physics/light/dust/extinction';

export interface CondensingGas {
  readonly refractiveIndex: number;
  readonly densityKgM3: number;
  readonly gasConstantJKgK: number;
  readonly moleFraction: number;
  readonly nucleiPerM3: number;
  readonly transported?: boolean;
}

// source: Lindzen (1981), wave amplitude proportional to inverse square root of density.
export const waveGain = (pressurePa: number, temperatureK: number, surfacePa: number, surfaceK: number) =>
  Math.sqrt(surfacePa * temperatureK / (pressurePa * surfaceK));

export interface Crest {
  readonly gain?: number;
  readonly gas: CondensingGas;
  readonly pressurePa: number;
  readonly temperatureK: number;
  readonly altitudeM: number;
  readonly liftM: number;
  readonly wavelengthM: number;
  readonly eastMS: number;
  readonly northMS: number;
  readonly shearMS: number;
}

export interface GrainSample {
  readonly ageS: number;
  readonly radiusUm: number;
  readonly spread: number;
  readonly massKgM3: number;
  readonly extinctionPerKm: number;
  readonly baseM: number;
  readonly topM: number;
}

export interface GrainField {
  readonly frame?: { readonly along: Vector3; readonly across: Vector3; readonly surfaceM: number };
  readonly crest: Crest;
  readonly path: readonly WaveStratum[];
  readonly gain: number;
  readonly wetM: number;
  readonly durationS: number;
  readonly scaleM: number;
  readonly lapseKM: number;
  readonly surplusPa: Float64Array;
  readonly width: number;
  readonly stepM: number;
  readonly cover: number;
  readonly samples: readonly GrainSample[];
}

// source: area weighting a gamma number distribution increases its shape by two at fixed scale.
export function projectedSizes(radiusUm: number, spread: number) {
  const factor = 1 + 2 * spread ** 2;
  return { radiusUm: radiusUm * factor, variance: spread ** 2 / factor };
}

// source: dry adiabatic ascent and ideal gas partial density. Lin & Pruppacher (1973) water diffusivity in air, m²/s.
// source: ESTIMATE for other gases without transport data, use the water diffusivity within a factor of two.
export function growCrest(world: WeatherWorld, crest: Crest, saturatedPa: (temperatureK: number) => number, path?: readonly WaveStratum[]): GrainField | undefined {
  const { temperatureK, pressurePa, gas, liftM, wavelengthM, eastMS, northMS } = crest;
  const speedMS = Math.hypot(eastMS, northMS);
  if (!(speedMS > 0 && liftM > 0 && gas.moleFraction > 0 && wavelengthM > 0)) return;
  const lapseKM = dryLapseRateKM(world);
  const scaleM = scaleHeightM(world, temperatureK);
  const pressureAt = (riseM: number) => pressurePa * Math.exp(-riseM / scaleM);
  const surplusPa = (riseM: number) => gas.moleFraction * pressureAt(riseM) - saturatedPa(temperatureK - lapseKM * riseM);
  if (lapseKM * liftM >= temperatureK || surplusPa(liftM) <= 0 || surplusPa(0) >= 0) return;
  let dryM = 0, wetM = liftM;
  for (let i = 0; i < 24; i++) {
    const midM = (dryM + wetM) / 2;
    if (surplusPa(midM) > 0) wetM = midM;
    else dryM = midM;
  }
  wetM = (wetM + dryM) / 2;
  const halfAngleRad = Math.acos(wetM / liftM);
  const durationS = wavelengthM * halfAngleRad / (Math.PI * speedMS);
  // source: hydrostatic stationary gravity wave, vertical wavenumber N/U, N² = g²/(cp T) in an isothermal layer.
  const stabilityPerS2 = world.gravityMS2 * lapseKM / temperatureK;
  const route = path ?? [{ depthM: crest.altitudeM, stabilityPerS2, eastMS, northMS, curvatureEastPerMS: 0, curvatureNorthPerMS: 0 }];
  const gain = crest.gain ?? waveGain(pressurePa, temperatureK, world.surfacePressurePa, world.meanTemperatureK);
  const samples: GrainSample[] = [];
  const steps = 32;
  const stepM = wavelengthM / steps;
  const field = { crest, path: route, wetM, durationS, gain, scaleM, lapseKM, cover: halfAngleRad / Math.PI, samples, width: steps + 1, stepM,
    surplusPa: Float64Array.from({ length: 129 }, (_, i) => surplusPa(liftM * (i / 64 - 1))) };
  for (let i = 0; i <= steps; i++) {
    const angleRad = Math.PI * (2 * i / steps - 1);
    const riseM = liftM * Math.cos(angleRad);
    samples.push(growGrain(field, samples.at(-1), riseM, stepM / speedMS, surplusPa(riseM)));
  }
  return samples.some(sample => sample.massKgM3 > 0) ? field : undefined;
}

export function growGrain(field: GrainField, previous: GrainSample | undefined, riseM: number, elapsedS: number,
  excessPa: number): GrainSample {
  const { crest, wetM, durationS, scaleM, lapseKM } = field;
  const { gas, pressurePa, temperatureK, eastMS, northMS } = crest;
  const speedMS = Math.hypot(eastMS, northMS);
  const coldK = temperatureK - lapseKM * riseM;
  const partialKgM3 = gas.moleFraction * pressurePa * Math.exp(-riseM / scaleM) / (gas.gasConstantJKgK * coldK);
  const surplusKgM3 = excessPa / (gas.gasConstantJKgK * coldK);
  const ageS = (previous?.ageS ?? 0) + elapsedS;
  const radiusM = (previous?.radiusUm ?? 0) * 1e-6;
  // source: ESTIMATE initial fractional standard deviation 0.05 (0.03–0.1 for a narrow nucleation pulse).
  // source: r² proportional to time, differential of travel time for uniform vertical wind shear.
  const spread = Math.hypot(0.05, crest.shearMS * ageS / (durationS * Math.sqrt(12) * 2 * speedMS));
  // source: third moment of a gamma radius distribution, mass per volume = (4π/3) ρ N E[r³].
  const massFactor = 4 * Math.PI / 3 * gas.densityKgM3 * gas.nucleiPerM3 * (1 + spread ** 2) * (1 + 2 * spread ** 2);
  const vapourKgM3 = surplusKgM3 - massFactor * radiusM ** 3;
  const diffusivityM2S = 2.11e-5 * (coldK / 273.15) ** 1.94 * 101325 / (pressurePa * Math.exp(-riseM / scaleM));
  // source: Maxwell diffusion to a sphere with a Hertz–Knudsen surface resistance, unit accommodation.
  const kineticM = diffusivityM2S * Math.sqrt(2 * Math.PI / (gas.gasConstantJKgK * coldK));
  const addedM2 = 2 * diffusivityM2S * vapourKgM3 * elapsedS / gas.densityKgM3;
  const grownM = Math.sqrt(Math.max(0, (radiusM + kineticM) ** 2 + addedM2)) - kineticM;
  const balanceM = Math.cbrt(Math.max(0, surplusKgM3) / massFactor);
  const limitedM = vapourKgM3 >= 0 ? Math.min(grownM, balanceM) : Math.max(balanceM, grownM);
  const finalM = Math.max(0, Math.min(limitedM, Math.cbrt(partialKgM3 / massFactor)));
  const massKgM3 = massFactor * finalM ** 3;
  const radiusUm = finalM * 1e6;
  const effectiveUm = projectedSizes(radiusUm, spread).radiusUm;
  // source: the wet part of the displacement starts at the frost crossing. Residual ice descends with the parcel.
  const baseM = crest.altitudeM + Math.min(wetM, riseM);
  const oldDepthM = previous ? previous.topM - previous.baseM : 0;
  const depthM = Math.max(0, riseM - wetM, radiusM > 0 && finalM < radiusM ? oldDepthM * finalM / radiusM : 0);
  return { ageS: radiusUm > 0 ? ageS : 0, radiusUm, spread, massKgM3, baseM, topM: baseM + depthM,
    extinctionPerKm: radiusUm > 0 ? extinctionPerKm(massKgM3, effectiveUm, gas.densityKgM3) : 0 };
}
