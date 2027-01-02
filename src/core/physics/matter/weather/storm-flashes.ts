// source: whole-weather ground.rs, storms stand on a shifting lattice of 24 km, in two generations that overlap
export const CELL_SPACING_M = 24000, GENERATIONS = 2, LEAST_INTENSE = 0.6, MORE_INTENSE = 0.4, GROWN_AT = 0.25, FADES_AT = 0.72;
export const cellChance = (activity: number): number => 0.12 + 0.45 * activity;
export const ALIVE = GROWN_AT / 2 + (FADES_AT - GROWN_AT) + (1 - FADES_AT) / 2, MEAN_STRENGTH = LEAST_INTENSE + MORE_INTENSE / 2, STORM_RADIUS_M = 3200;
// source: Petersen and Rutledge 1998, J. Geophys. Res. 103, 14025, abstract: the rain that comes with one flash to the ground, 1e8 kg over the middle of a continent, 4e8 over tropical land, 1e10 over the tropical ocean
export const LAND_KG = 1e8, TROPICAL_LAND_KG = 4e8, SEA_KG = 1e10;
// source: whole-weather ground.rs, the share of flashes that reach the ground
export const TO_GROUND = 0.28;
export const MOST_STORM_RAIN_MMH = 180;
// source: the law above at its greatest: the strongest storm, the most rain, the middle of a continent outside the tropics; the depth of the air falls out of it, and the last factor is for rounding
export const MOST_FLASHES_PER_KM2_H = (1 + 1e-9) * MOST_STORM_RAIN_MMH * 1e6 / LAND_KG / TO_GROUND
  * GENERATIONS * cellChance(1) / (CELL_SPACING_M / 1000) ** 2 * ALIVE * Math.PI * (STORM_RADIUS_M / 1000) ** 2;
