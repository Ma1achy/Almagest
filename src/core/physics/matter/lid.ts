import { cbrt, log, pow } from '../../math/det';

// source: Fe-Ni alloy, peridotite and water reference densities at zero pressure, kg/m³.
export function interiorVolumes(ironShare: number, waterShare: number) {
  const iron = ironShare / 7850;
  const rock = (1 - ironShare - waterShare) / 3340;
  const water = waterShare / 1040;
  const total = iron + rock + water;
  return { core: cbrt(iron / total), rockTop: cbrt((iron + rock) / total), water, total };
}

// source: Petrenko & Whitworth 1999, k(T) = 567/T. Hussmann et al. 2002 conduction to the surface.
export function conductiveIceM(surfaceK: number, fluxWm2: number): number {
  if (surfaceK >= 273.15) return 0;
  return fluxWm2 > 0 ? 567 * log(273.15 / surfaceK) / fluxWm2 : Infinity;
}

// source: Almagest rockyLayers crust estimate, Earth reference 35 km at 0.09 W/m².
export function crustDepthM(waterShare: number, mantleM: number, gravityMS2: number, fluxWm2: number) {
  if (waterShare >= 0.15) return 0;
  const earthScale = 35000 * (9.81 / Math.max(0.5, gravityMS2));
  return Math.min(0.18 * mantleM, Math.max(4000, earthScale * pow(0.09 / Math.max(0.015, fluxWm2), 0.35)));
}
