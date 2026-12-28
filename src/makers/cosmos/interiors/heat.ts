import { solid } from '../../../universe/systems/bodies';
import { EARTH_KG, EARTH_M } from '../../../universe/systems/record';
import { gravityM3KgS2 as G } from '../../../core/physics/orbits/period';
import type { BodyClass, InsideBodyInput, TectonicRegime } from './records';

// source: Turcotte & Schubert 2002 Geodynamics Table 4.2 bulk silicate Earth radiogenic power at 4.5 Gyr (~5.0e-12 W/kg)
const SILICATE_RADIOGENIC_W_KG = 5.0e-12;
// source: Petrenko & Whitworth 1999 Physics of Ice thermal conductivity constant k(T) = 567 / T W/(m K)
export const ICE_CONDUCTIVITY_WK = 567;

// source: Turcotte & Schubert 2002 radiogenic decay (U-238 4.468 Gyr, U-235 0.704 Gyr, Th-232 14.05 Gyr, K-40 1.248 Gyr)
export function radiogenicDecayFactor(ageGyr: number): number {
  const delta = 4.5 - Math.max(0, ageGyr);
  return (
    0.39 * 2 ** (delta / 4.468)
    + 0.017 * 2 ** (delta / 0.704)
    + 0.413 * 2 ** (delta / 14.05)
    + 0.18 * 2 ** (delta / 1.248)
  );
}

function computeTidalPowerW(
  input: InsideBodyInput,
  radiusM: number,
  meanDensityKgM3: number,
  hasSubsurfaceLiquid: boolean,
): number {
  if (input.tidalPowerW !== undefined && input.tidalPowerW >= 0) return input.tidalPowerW;
  const orb = input.tidalOrbit;
  if (!orb || orb.semiMajorAxisM <= radiusM || orb.eccentricity <= 0 || orb.hostMassKg <= 0) return 0;
  const surfaceG = (G * input.massKg) / (radiusM * radiusM);
  // source: Tobie et al. 2005 Icarus 177, 534 effective shear rigidity and tidal quality factor Q for icy/silicate moons
  const shearModulusPa = hasSubsurfaceLiquid ? 4e9 : 3.5e10;
  const qualityQ = hasSubsurfaceLiquid ? 45 : 100;
  // source: Murray & Dermott 1999 eq. 4.132 potential Love number k2 = (3/2) / (1 + 19*mu / (2*rho*g*R))
  const k2 = 1.5 / (1 + (19 * shearModulusPa) / Math.max(1, 2 * meanDensityKgM3 * surfaceG * radiusM));
  const meanMotionRadS = Math.sqrt((G * (orb.hostMassKg + input.massKg)) / (orb.semiMajorAxisM ** 3));
  // source: Peale, Cassen & Reynolds 1979 Science 203, 892 eq. 2 viscoelastic tidal dissipation
  return (
    10.5
    * (k2 / qualityQ)
    * (G * orb.hostMassKg * orb.hostMassKg * (radiusM ** 5) * meanMotionRadS * orb.eccentricity * orb.eccentricity)
    / (orb.semiMajorAxisM ** 6)
  );
}

export function surfaceHeat(input: InsideBodyInput) {
  const ironShare = Math.min(0.95, Math.max(0, input.ironShare));
  const waterShare = Math.min(0.95 - ironShare, Math.max(0, input.waterShare));
  const silicateShare = Math.max(0.01, 1 - ironShare - waterShare);
  const massEarth = input.massKg / EARTH_KG;
  const meanRadiusM = input.radiusM ?? solid(massEarth, ironShare, waterShare) * EARTH_M;
  const areaM2 = 4 * Math.PI * meanRadiusM * meanRadiusM;
  const meanDensity = input.massKg / ((4 * Math.PI / 3) * (meanRadiusM ** 3));

  const bodyClass: BodyClass = waterShare >= 0.15 ? 'icy' : 'rocky';

  // source: zero-pressure reference densities: Fe-Ni alloy 7850 kg/m3, peridotite silicate 3340 kg/m3, H2O 1040 kg/m3
  const volCore = ironShare / 7850;
  const volRock = silicateShare / 3340;
  const volWater = waterShare / 1040;
  const volTotal = volCore + volRock + volWater;

  const rCoreShare = Math.cbrt(volCore / volTotal);
  const rRockTopShare = Math.cbrt((volCore + volRock) / volTotal);

  const silicateMassKg = input.massKg * silicateShare;
  const radiogenicAtAgeW = silicateMassKg * SILICATE_RADIOGENIC_W_KG * radiogenicDecayFactor(input.ageGyr);
  // source: Stevenson, Spohn & Schubert 1983 Icarus 54, 466 secular cooling relaxation tau ~ 3.8 Gyr * (R / R_earth)^1.35
  const coolingTauGyr = 3.8 * ((meanRadiusM / EARTH_M) ** 1.35);
  // source: Davies & Davies 2010 Solid Earth 1, 5 Earth secular cooling ~26 TW at 4.54 Gyr (~1.48e-11 W/kg initial)
  const secularAtAgeW = input.massKg * 1.48e-11 * ((meanRadiusM / EARTH_M) ** 0.7) * Math.exp(-input.ageGyr / Math.max(0.08, coolingTauGyr));

  const prelimSurfaceFlux = (radiogenicAtAgeW + secularAtAgeW) / areaM2;
  const preliminaryIceShellM = waterShare > 0.005 && input.surfaceWarmthK < 273.15
    ? (ICE_CONDUCTIVITY_WK * Math.log(273.15 / Math.max(30, input.surfaceWarmthK))) / Math.max(1e-4, prelimSurfaceFlux)
    : 0;
  const waterThicknessM = (1 - rRockTopShare) * meanRadiusM;
  const preliminarySubsurfaceOcean = waterShare > 0.005 && (input.surfaceWarmthK >= 273.15 || preliminaryIceShellM < 0.92 * waterThicknessM);
  const tidalW = computeTidalPowerW(input, meanRadiusM, meanDensity, preliminarySubsurfaceOcean);

  const surfaceOutflowW = radiogenicAtAgeW + secularAtAgeW + tidalW;
  const surfaceFluxWm2 = surfaceOutflowW / areaM2;
  const surfaceG = (G * input.massKg) / (meanRadiusM * meanRadiusM);

  const hasLiquidSurfaceWater =
    waterShare > 5e-5
    && input.surfaceWarmthK >= 250
    && input.surfaceWarmthK <= 430
    && input.surfacePressurePa >= 611;
  const tidalFluxWm2 = tidalW / areaM2;
  let tectonicRegime: TectonicRegime = 'none';
  if (tidalFluxWm2 > 0.4) {
    tectonicRegime = 'pipe-heat';
  } else if (hasLiquidSurfaceWater && surfaceFluxWm2 > 0.035 && massEarth > 0.15 && waterShare < 0.15) {
    tectonicRegime = 'mobile-lid';
  } else if (!hasLiquidSurfaceWater && surfaceFluxWm2 > 0.055 && input.surfaceWarmthK > 500) {
    tectonicRegime = 'episodic';
  } else if (surfaceFluxWm2 > 0.004 && meanRadiusM > 4e5) {
    tectonicRegime = 'stagnant-lid';
  }

  // source: Turcotte & Schubert 2002 boundary-layer plate speed u ~ Ra^(2/3) ~ q_surf^1.6; Earth ~52 mm/yr at 0.09 W/m2
  const plateSpeedMmYr = tectonicRegime === 'mobile-lid'
    ? 52 * ((surfaceFluxWm2 / 0.09) ** 1.6)
    : tectonicRegime === 'episodic'
      ? 4 * ((surfaceFluxWm2 / 0.09) ** 1.2)
      : 0;
  // source: Crisp 1984 JVGR 20, 177 global magmatic output ~30 km3/yr on Earth, boosted in heat-pipe regime (Io)
  const volcanicFluxKm3Yr = surfaceFluxWm2 > 0.004
    ? 30 * (areaM2 / (4 * Math.PI * EARTH_M * EARTH_M)) * ((surfaceFluxWm2 / 0.09) ** 1.8) * (tectonicRegime === 'pipe-heat' ? 6 : 1)
    : 0;

  return {
    ironShare, waterShare, massEarth, meanRadiusM, meanDensity, bodyClass,
    rCoreShare, rRockTopShare, radiogenicAtAgeW, coolingTauGyr, secularAtAgeW,
    tidalW, surfaceOutflowW, surfaceFluxWm2, surfaceG, tidalFluxWm2, tectonicRegime,
    plateSpeedMmYr, volcanicFluxKm3Yr
  };
}
