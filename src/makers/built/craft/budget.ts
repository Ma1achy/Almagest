// source: cloud/space-stations 1352827d9 space-builders/src/budget.rs
const SIGMA = 5.670374419e-8;
type SquareMetres = number;
type WattsPerM2 = number;

export const cells = (powerW: number, sunWm2: number, shade: number, share: number): SquareMetres =>
  powerW * (1 + shade / (1 - shade) / 0.85) / (sunWm2 * share * 0.88);
export const sentOut = (kelvin: number, sinkK: number): WattsPerM2 =>
  0.9 * SIGMA * (kelvin ** 4 - sinkK ** 4);
export const plate = (heatW: number, kelvin: number, sinkK: number): SquareMetres =>
  heatW / (2 * sentOut(kelvin, sinkK));
