import { expm1, log, log1p, whole } from '../../math/det.ts';
import { boltzmannJK, lightSpeedMS, lightSpeedUmS, planckJs } from '../constants.ts';

// source: AB magnitude zero is 3631 Jy, one nanomaggy is 1e-9 of that flux density.
export const W_M2_HZ_PER_NMGY = 3.631e-32;
export const planckKelvinS = planckJs / boltzmannJK;
export const radiationUmK = planckKelvinS * lightSpeedUmS;
export const perHz = 2 * planckJs / (lightSpeedMS * lightSpeedMS);
export const perUm = perHz * whole(lightSpeedUmS, 4);

type NanomaggiesPerSteradian = number;
type NanomaggiesPerWattPerMicron = number;
export const perMicron = (um: number): NanomaggiesPerWattPerMicron => um * um / lightSpeedUmS / W_M2_HZ_PER_NMGY;

// source: Planck spectral radiance and photon occupation number, SI. B_lambda = B_nu nu / lambda.
export function occupation(x: number): number {
  return 1.0 / expm1(x);
}

export function planckHz(nuHz: number, temperatureK: number): number {
  if (nuHz <= 0.0 || temperatureK <= 0.0) { return 0.0; }
  return perHz * nuHz * nuHz * nuHz * occupation(planckKelvinS * nuHz / temperatureK);
}

export function planckCgs(nuHz: number, temperatureK: number): number {
  return 1e3 * planckHz(nuHz, temperatureK);
}

export function planckUm(um: number, temperatureK: number): number {
  if (um <= 0.0) { return 0.0; }
  return planckHz(lightSpeedUmS / um, temperatureK) * lightSpeedUmS / (um * um);
}

export function perMetreAtUm(um: number, temperatureK: number): number {
  return 1e6 * planckUm(um, temperatureK);
}

export function planckWeight(um: number, temperatureK: number): number {
  return planckUm(um, temperatureK) / perUm;
}

export const planckPerM = (wavelengthM: number, temperatureK: number) => perMetreAtUm(wavelengthM * 1e6, temperatureK);
export const frequencyWeight = (um: number, temperatureK: number) => planckWeight(um, temperatureK) * um * um;

export function brightnessTemperatureK(um: number, wattsPerM2SrUm: number): number {
  return radiationUmK / um / log1p(perUm / whole(um, 5) / wattsPerM2SrUm);
}

// source: Logarithmic form of B_nu. Above x=40 the omitted exp(-x) correction is below double precision.
export function logPlanckHz(nuHz: number, temperatureK: number): number {
  const x = planckKelvinS * nuHz / temperatureK;
  return log(perHz * nuHz * nuHz * nuHz) - (x > 40 ? x : log(expm1(x)));
}

// source: Invariance of I_nu / nu³ along a ray.
export function radiance(temperatureK: number, um: number, z = 0): NanomaggiesPerSteradian {
  return planckHz(lightSpeedUmS / um, temperatureK / (1 + z)) / W_M2_HZ_PER_NMGY;
}

export const relativeFrequencyWeight = (um: number, temperatureK: number) =>
  frequencyWeight(um, temperatureK) / frequencyWeight(.555, temperatureK);
