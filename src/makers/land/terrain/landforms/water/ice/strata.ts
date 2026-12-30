import { gasConstantJMolK } from '../../../../../../core/physics/constants';
import { iceDensityKgM3 } from './strain';

export interface Burial {
  readonly temperatureK: number;
  readonly ageYears: number;
  readonly accumulationWaterMPerYear: number;
  readonly snowDensityKgM3: number;
}

// source: Herron & Langway (1980), Firn densification, two stages in Mg/m³ and metres water equivalent/year.
export function firnDensityKgM3(load: Burial, depthM: number) {
  const { temperatureK, accumulationWaterMPerYear: accumulation } = load;
  const first = 11 * Math.exp(-10160 / (gasConstantJMolK * temperatureK));
  const second = 575 * Math.exp(-21400 / (gasConstantJMolK * temperatureK));
  const deficit = iceDensityKgM3 - load.snowDensityKgM3;
  const transition = iceDensityKgM3 - 550;
  const firstM = Math.max(0, Math.log(deficit / transition) / first);
  const massM = accumulation * load.ageYears;
  if (accumulation === 0) return load.snowDensityKgM3;
  const deepRate = second / Math.sqrt(accumulation);
  const surfaceDensity = iceDensityKgM3 - deficit * Math.exp(-first * Math.min(massM, firstM) - deepRate * Math.max(0, massM - firstM));
  const surfaceOdds = surfaceDensity / (iceDensityKgM3 - surfaceDensity);
  const firstDepthM = Math.max(0, Math.log(550 / transition / surfaceOdds) * 1000 / (iceDensityKgM3 * first));
  const depth = Math.max(0, depthM);
  const exponent = iceDensityKgM3 / 1000 * (first * Math.min(depth, firstDepthM) + deepRate * Math.max(0, depth - firstDepthM));
  return iceDensityKgM3 / (1 + Math.exp(-exponent) / surfaceOdds);
}
