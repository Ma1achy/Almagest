import { stefanWm2K4 } from '../constants';

// source: space-builders budget, battery round trip 85%, aged output 88%, grey radiator emissivity 0.9.
export const radiatorEmissivity = 0.9;

export function collectorAreaM2(powerW: number, sunWm2: number, shade: number, efficiency: number): number {
  const sunlit = 1.0 - shade;
  return powerW * (1.0 + shade / sunlit / 0.85) / (sunWm2 * efficiency * 0.88);
}

export function faceFluxWm2(temperatureK: number, sinkK: number): number {
  return radiatorEmissivity * stefanWm2K4 * (temperatureK ** 4 - sinkK ** 4);
}

export function radiatorAreaM2(heatW: number, temperatureK: number, sinkK: number): number {
  return heatW / (2.0 * faceFluxWm2(temperatureK, sinkK));
}
