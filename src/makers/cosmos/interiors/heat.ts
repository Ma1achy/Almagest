import { tidalFluxWm2 as moonHeat } from '../../../core/physics/orbits/tides';
import { log2 } from '../../../core/math/det';
import { smoothstep01 } from '../../../core/math/smooth';
import { draw } from '../../../core/random/chain';
import { conductiveIceM, interiorVolumes } from '../../../core/physics/matter/lid';
import { WATER_VAPOUR } from '../../../core/physics/matter/vapour';
import { pureWaterCanBeLiquid } from '../../../core/physics/matter/water-phase';
import { openSeaShare, type SeaClimate } from '../../../universe/systems/air/climate/open-sea';
import { solid } from '../../../universe/systems/bodies';
import { EARTH_KG, EARTH_M } from '../../../universe/systems/record';
import { gravityM3KgS2 as G } from '../../../core/physics/orbits/period';
import type { BodyClass, InsideBodyInput, TectonicRegime } from './records';

// source: Turcotte & Schubert 2002 Geodynamics Table 4.2 bulk silicate Earth radiogenic power at 4.5 Gyr (~5.0e-12 W/kg)
export const SILICATE_RADIOGENIC_W_KG = 5.0e-12;
// source: Turcotte & Schubert 2002, thermal conductivity of rock about 4 W/mK.
export const ROCK_CONDUCTIVITY_WMK = 4;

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

// source: Raymond et al. 2007 after Williams et al. 1997, plates are likely to last from 0.3 Earth masses on, which sends out 0.036 W/m2 here at 4.5 Gyr
const EVEN_CHANCE_WM2 = 0.036;
// source: ESTIMATE, no plates at half that heat and always at twice, for the models disagree (Valencia et al. 2007 against Noack and Breuer 2014)
export const plateChance = (fluxWm2: number): number => smoothstep01(-1, 1, log2(fluxWm2 / EVEN_CHANCE_WM2));
const lidBreaks = (seed: number, fluxWm2: number): boolean => draw(seed, 'lid.breaks') < plateChance(fluxWm2);

// source: air of the Earth and its tilt where a body names none
const EARTH_BELTS = { tiltRad: 0.409, locked: false, starK: 5772, gases: { o2: 0.21, co2: 4e-4 } };
export const seaClimateOf = (input: InsideBodyInput): SeaClimate => ({ ...EARTH_BELTS, ...input.belts,
  warmthK: input.surfaceWarmthK, pressurePa: input.surfacePressurePa, spinS: input.spinPeriodS, lightWm2: input.insolationWm2 });

export function surfaceHeat(input: InsideBodyInput) {
  const ironShare = Math.min(1, Math.max(0, input.ironShare));
  const waterShare = Math.min(1 - ironShare, Math.max(0, input.waterShare));
  const silicateShare = 1 - ironShare - waterShare;
  const massEarth = input.massKg / EARTH_KG;
  const meanRadiusM = input.radiusM ?? solid(massEarth, ironShare, waterShare) * EARTH_M;
  const areaM2 = 4 * Math.PI * meanRadiusM * meanRadiusM;
  const meanDensity = input.massKg / ((4 * Math.PI / 3) * (meanRadiusM ** 3));

  const bodyClass: BodyClass = waterShare >= 0.15 ? 'icy' : 'rocky';

  const { core: rCoreShare, rockTop: rRockTopShare } = interiorVolumes(ironShare, waterShare);

  const silicateMassKg = input.massKg * silicateShare;
  const radiogenicAtAgeW = silicateMassKg * SILICATE_RADIOGENIC_W_KG * radiogenicDecayFactor(input.ageGyr);
  // source: Stevenson, Spohn & Schubert 1983 Icarus 54, 466 secular cooling relaxation tau ~ 3.8 Gyr * (R / R_earth)^1.35
  const coolingTauGyr = 3.8 * ((meanRadiusM / EARTH_M) ** 1.35);
  // source: Davies & Davies 2010 Solid Earth 1, 5 Earth secular cooling ~26 TW at 4.54 Gyr (~1.48e-11 W/kg initial)
  const secularAtAgeW = input.massKg * 1.48e-11 * ((meanRadiusM / EARTH_M) ** 0.7) * Math.exp(-input.ageGyr / Math.max(0.08, coolingTauGyr));

  const tidalW = input.tidalPowerW !== undefined && input.tidalPowerW >= 0 ? input.tidalPowerW
    : input.tidalOrbit ? areaM2 * moonHeat({ ...input, ironShare, waterShare, radiusM: meanRadiusM }, input.tidalOrbit) : 0;

  const surfaceOutflowW = radiogenicAtAgeW + secularAtAgeW + tidalW;
  const surfaceFluxWm2 = surfaceOutflowW / areaM2;
  const surfaceG = (G * input.massKg) / (meanRadiusM * meanRadiusM);

  const hasLiquidSurfaceWater =
    waterShare > 5e-5
    && (pureWaterCanBeLiquid(input.surfaceWarmthK, input.surfacePressurePa) || input.surfaceWarmthK < 273.15 && openSeaShare(seaClimateOf(input)) > 0);
  const tidalFluxWm2 = tidalW / areaM2;
  // source: OURS, plates ask for water in the crust and the mantle, and an ocean under its ice keeps the crust wet as an open one does; ESTIMATE, the tides of such a world spend their heat in the ice, so its plates have only the heat from within
  const oceanUnderIce = !hasLiquidSurfaceWater && waterShare > 5e-5 && meanRadiusM * (1 - rRockTopShare) > conductiveIceM(Math.max(30, input.surfaceWarmthK), surfaceFluxWm2) && input.surfaceWarmthK < 273.15
    && pureWaterCanBeLiquid(WATER_VAPOUR.triplePointK, Math.max(input.surfacePressurePa, WATER_VAPOUR.triplePressurePa));
  const plateFluxWm2 = hasLiquidSurfaceWater ? surfaceFluxWm2 : oceanUnderIce ? surfaceFluxWm2 - tidalFluxWm2 : 0;
  let tectonicRegime: TectonicRegime = 'none';
  if (tidalFluxWm2 > 0.4) {
    tectonicRegime = 'pipe-heat';
  } else if (plateFluxWm2 > 0 && waterShare < 0.15 && lidBreaks(input.seed, plateFluxWm2)) {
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
    plateSpeedMmYr, volcanicFluxKm3Yr, hasLiquidSurfaceWater
  };
}
