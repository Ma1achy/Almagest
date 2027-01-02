import { MILKY_WAY, MILKY_WAY_KPC_PER_UNIT, SUN_POSITION } from '../../cosmos/galaxy/catalogue/milky-way';
import { NEAR_REACH_KPC } from '../../cosmos/galaxy/scene/stellar/near-light';
import { CATALOGUE_V, catalogueShare, catalogueStars, proceduralShare } from '../../cosmos/galaxy/scene/stellar/solar-neighbourhood';
import type { LaidStar, SkyBlend } from './gives';

// source: ESA SP-1200 Hipparcos catalogue (tools/build/tables/hipparcos.py)
const HIPPARCOS_SOURCE = 'Hipparcos (ESA SP-1200, J2000)';
// source: default_sed_v2.json M_r,sun = 4.65 (AB) and CATALOGUE_V = 6.5
const SUN_POWER_KPC2 = 1e6 * 10 ** (0.4 * (CATALOGUE_V - 4.65 - 10));

let cachedStars: readonly LaidStar[] | undefined;

export function realNearStars(): readonly LaidStar[] {
  if (cachedStars) return cachedStars;
  const raw = catalogueStars(MILKY_WAY_KPC_PER_UNIT);
  cachedStars = raw.map((star, index): LaidStar => {
    const dxKpc = (star.x - SUN_POSITION[0]) * MILKY_WAY_KPC_PER_UNIT;
    const dyKpc = (star.y - SUN_POSITION[1]) * MILKY_WAY_KPC_PER_UNIT;
    const dzKpc = (star.z - SUN_POSITION[2]) * MILKY_WAY_KPC_PER_UNIT;
    const distanceKpc = Math.max(Math.hypot(dxKpc, dyKpc, dzKpc), 1e-6);
    const distancePc = distanceKpc * 1000;
    const absR = 4.65 - 2.5 * Math.log10(Math.max(star.lum1e6LsunR * 1e6, 1e-12));
    const visualMag = absR + 5 * Math.log10(distancePc / 10) + 0.41 * star.gr - 0.01 + star.av;
    return {
      index,
      distancePc,
      x: star.x,
      y: star.y,
      z: star.z,
      visualMag,
      colourGR: star.gr,
      extinctionV: star.av,
      lum1e6LsunR: star.lum1e6LsunR,
      catalogueShare: catalogueShare(distanceKpc, dzKpc, star.lum1e6LsunR * SUN_POWER_KPC2),
      source: HIPPARCOS_SOURCE,
    };
  });
  return cachedStars;
}

export function homeSkyBlend(): SkyBlend {
  const count = realNearStars().length;
  return {
    reachKpc: NEAR_REACH_KPC,
    completeVMag: CATALOGUE_V,
    catalogueCount: count,
    kpcPerUnit: MILKY_WAY_KPC_PER_UNIT,
    proceduralShareAt: (distanceKpc, heightKpc, lum1e6LsunR) => proceduralShare(distanceKpc, heightKpc, lum1e6LsunR),
    catalogueShareAt: (distanceKpc, heightKpc, lum1e6LsunR) => catalogueShare(distanceKpc, heightKpc, lum1e6LsunR * SUN_POWER_KPC2),
  };
}

export function homeGalaxyNumbers(): Readonly<Record<string, number>> {
  return {
    r0Kpc: MILKY_WAY.r0Kpc,
    zSunKpc: MILKY_WAY.zSunKpc,
    stellarMassMsun: MILKY_WAY.stellarMassMsun,
    sfrMsunPerYr: MILKY_WAY.sfrMsunPerYr,
    arms: MILKY_WAY.arms,
    pitchDeg: MILKY_WAY.pitchDeg,
    hipparcosCount: realNearStars().length,
    completeVMag: CATALOGUE_V,
    reachKpc: NEAR_REACH_KPC,
    solarNeighbourhood: 1,
  };
}
