import type { DynamoRegion, HeatBudget, InsideBodyInput, InsideProfile } from '../records';
import { surfaceHeat } from '../heat';
import { rockyLayers } from '../layers';
import { coreState } from '../core';
import { rockyZones } from '../shells';

export function solveRockyIcyInside(input: InsideBodyInput): InsideProfile {
  const surface = surfaceHeat(input);
  const {
    meanRadiusM, bodyClass, radiogenicAtAgeW, secularAtAgeW, tidalW, surfaceOutflowW,
    surfaceFluxWm2, tectonicRegime, plateSpeedMmYr, volcanicFluxKm3Yr
  } = surface;
  const layers = rockyLayers(input, surface);
  const { grid, shape, coreRadiusM, rockTopM } = layers;
  const core = coreState(input, surface, layers);
  const {
    centerWarmthK, innerCoreRadiusM, iceShellThicknessM, oceanBottomRadiusM,
    hasOcean, coreAdiabaticW, coreOutflowW, convectiveCoreW, coreBuoyancyFluxWm2,
    ancientActive
  } = core;

  const shells = rockyZones(input, surface, layers, core);
  const { zones, meanRhoBetween, crustInnerM } = shells;

  const dynamoOuterM = coreRadiusM;
  const dynamoInnerM = innerCoreRadiusM;
  const shellThicknessM = Math.max(0, dynamoOuterM - dynamoInnerM);
  const outerCoreDensity = shellThicknessM > 0 ? meanRhoBetween(dynamoInnerM, dynamoOuterM) : 1e4;
  // source: Christensen & Aubert 2006 GJI 166, 97 convective velocity scaling u ~ (F_B / rho)^0.4 * P_rot^0.2
  const absSpinS = Math.max(100, Math.abs(input.spinPeriodS));
  const convectiveVelocityMs = coreBuoyancyFluxWm2 > 0 && shellThicknessM > 0
    ? 5e-4 * ((coreBuoyancyFluxWm2 / 0.03) ** 0.4) * ((absSpinS / 86400) ** 0.2)
    : 0;
  const localRossby = shellThicknessM > 0 && convectiveVelocityMs > 0
    ? (convectiveVelocityMs * absSpinS) / (2 * Math.PI * shellThicknessM)
    : 0;

  for (let i = 0; i < grid.count; i++) {
    const r = grid.radiusM[i]!;
    let zIdx = zones.findIndex(z => r >= z.innerRadiusM && r <= z.outerRadiusM + 1e-3);
    if (zIdx < 0) zIdx = zones.length - 1;
    grid.zoneIndex[i] = Math.max(0, zIdx);

    if (r <= coreRadiusM && coreRadiusM > 0) {
      const coreU = r / coreRadiusM;
      grid.warmthK[i] = centerWarmthK * (1 - 0.24 * coreU * coreU);
      grid.flowMs[i] = r >= innerCoreRadiusM && convectiveCoreW > 0 ? convectiveVelocityMs : 0;
    } else if (r <= rockTopM) {
      const cmbT = coreRadiusM > 0 ? centerWarmthK * 0.76 : centerWarmthK;
      const topRockT = meanRadiusM > rockTopM + 50 ? 275 : input.surfaceWarmthK;
      const u = (r - coreRadiusM) / Math.max(1, rockTopM - coreRadiusM);
      const boundaryLayer = u > 0.88 ? (1 - u) / 0.12 : 1;
      const mantleAdiabat = cmbT - (cmbT - (topRockT + 900 * Math.min(1, surfaceFluxWm2 / 0.06))) * (u ** 0.65);
      grid.warmthK[i] = topRockT + (mantleAdiabat - topRockT) * boundaryLayer;
      // source: mantle creeping solid convection ~30 mm/yr (~1e-9 m/s) scaled by heat flux
      grid.flowMs[i] = r < crustInnerM && surfaceFluxWm2 > 0.01 ? 1e-9 * (surfaceFluxWm2 / 0.09) : 0;
    } else {
      const oceanTopR = meanRadiusM - iceShellThicknessM;
      if (hasOcean && r <= oceanTopR) {
        const u = (oceanTopR - r) / Math.max(1, oceanTopR - rockTopM);
        grid.warmthK[i] = Math.max(270, (iceShellThicknessM > 0 ? 273.15 : input.surfaceWarmthK) + 12 * u);
        // source: Soderlund et al. 2014 Nature Geosci. 7, 37 convective subsurface ocean currents ~0.05-0.3 m/s
        grid.flowMs[i] = r >= oceanBottomRadiusM ? 0.08 * ((surfaceFluxWm2 / 0.05) ** 0.33) : 1e-8;
      } else {
        const u = (meanRadiusM - r) / Math.max(1, iceShellThicknessM);
        grid.warmthK[i] = input.surfaceWarmthK + (273.15 - input.surfaceWarmthK) * Math.min(1, u);
        grid.flowMs[i] = 0;
      }
    }
  }
  grid.warmthK[grid.count - 1] = input.surfaceWarmthK;

  const heat: HeatBudget = {
    radiogenicW: radiogenicAtAgeW,
    primordialCoolingW: secularAtAgeW,
    tidalW,
    nuclearW: 0,
    coreOutflowW,
    coreAdiabaticW,
    coreBuoyancyFluxWm2,
    surfaceOutflowW,
    surfaceFluxWm2,
    tectonicRegime,
    plateSpeedMmYr,
    volcanicFluxKm3Yr,
  };

  const dynamo: DynamoRegion = {
    active: convectiveCoreW > 0 && shellThicknessM > 2e4,
    ancientActive,
    shellKind: convectiveCoreW > 0 && shellThicknessM > 2e4 ? 'iron-core' : 'none',
    innerRadiusM: dynamoInnerM,
    outerRadiusM: dynamoOuterM,
    meanDensityKgM3: outerCoreDensity,
    convectivePowerW: convectiveCoreW,
    convectiveVelocityMs,
    rossbyNumber: localRossby,
  };

  return {
    id: input.id,
    seed: input.seed,
    faceSeed: input.faceSeed ?? input.seed,
    kept: input.kept,
    bodyClass,
    massKg: input.massKg,
    ageGyr: input.ageGyr,
    spinPeriodS: input.spinPeriodS,
    surfaceWarmthK: input.surfaceWarmthK,
    surfacePressurePa: input.surfacePressurePa,
    shape,
    heat,
    dynamo,
    zones,
    grid,
  };
}
