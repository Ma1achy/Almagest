import type { HeatBudget } from '../records';

export const BOLTZMANN = 1.380649e-23;

export function coolingHeatBudget(lumW: number, meanRadiusM: number, coreOutflowW = lumW): HeatBudget {
  return {
    radiogenicW: 0,
    primordialCoolingW: lumW,
    tidalW: 0,
    nuclearW: 0,
    coreOutflowW,
    coreAdiabaticW: 0,
    coreBuoyancyFluxWm2: 0,
    surfaceOutflowW: lumW,
    surfaceFluxWm2: lumW / (4 * Math.PI * meanRadiusM * meanRadiusM),
    tectonicRegime: 'none',
    plateSpeedMmYr: 0,
    volcanicFluxKm3Yr: 0,
  };
}
