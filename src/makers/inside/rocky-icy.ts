import { emptyInventory, inventory, totalMass, type Inventory } from '../../universe/elements';
import { solid } from '../../universe/systems/bodies';
import { EARTH_KG, EARTH_M, G } from '../../universe/systems/record';
import { integrateHydrostaticGrid } from './hydrostatic';
import type {
  BodyClass,
  DynamoRegion,
  HeatBudget,
  InsideBodyInput,
  InsideProfile,
  ShellZone,
  TectonicRegime,
} from './records';

// source: Turcotte & Schubert 2002 Geodynamics Table 4.2 bulk silicate Earth radiogenic power at 4.5 Gyr (~5.0e-12 W/kg)
const SILICATE_RADIOGENIC_W_KG = 5.0e-12;
// source: Petrenko & Whitworth 1999 Physics of Ice thermal conductivity constant k(T) = 567 / T W/(m K)
const ICE_CONDUCTIVITY_WK = 567;
// source: Ito & Takahashi 1989 JGR 94, 10637 ringwoodite to perovskite+ferropericlase transition at ~24 GPa
const PEROVSKITE_TRANSITION_PA = 2.4e10;
// source: Wagner et al. 2011 J. Phys. Chem. Ref. Data 40, 043103 liquid water to high-pressure Ice VI/VII transition (~1.1 GPa)
const HIGH_PRESSURE_ICE_PA = 1.1e9;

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

// source: Anzellini et al. 2013 Science 340, 464 Simon-Glatzel pure iron melting curve T_m(P) = 1811 * (1 + P / 21.5 GPa)^0.42
function pureIronMeltingK(pressurePa: number): number {
  return 1811 * ((1 + Math.max(0, pressurePa) / 2.15e10) ** 0.42);
}

function normalizedInventory(inv: Inventory, fallback: () => Inventory): Inventory {
  const sum = totalMass(inv);
  if (sum <= 1e-12) return fallback();
  return inventory(e => inv[e] / sum);
}

function defaultCoreInventory(): Inventory {
  const inv = emptyInventory();
  inv.Fe = 0.885;
  inv.Ni = 0.055;
  inv.S = 0.04;
  inv.Si = 0.02;
  return inv;
}

function defaultMantleInventory(): Inventory {
  const inv = emptyInventory();
  inv.O = 0.44;
  inv.Mg = 0.228;
  inv.Si = 0.21;
  inv.Fe = 0.063;
  inv.Ca = 0.025;
  inv.Al = 0.024;
  inv.Na = 0.003;
  inv.Ni = 0.002;
  inv.rest = 0.005;
  return inv;
}

function defaultCrustInventory(): Inventory {
  const inv = emptyInventory();
  inv.O = 0.466;
  inv.Si = 0.277;
  inv.Al = 0.081;
  inv.Fe = 0.05;
  inv.Ca = 0.036;
  inv.Na = 0.028;
  inv.Mg = 0.021;
  inv.rest = 0.041;
  return inv;
}

function defaultWaterInventory(): Inventory {
  const inv = emptyInventory();
  inv.H = 0.1119;
  inv.O = 0.8881;
  return inv;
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

export function solveRockyIcyInside(input: InsideBodyInput): InsideProfile {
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

  const coreInv = input.layerInventories
    ? normalizedInventory(input.layerInventories.core, defaultCoreInventory)
    : defaultCoreInventory();
  const mantleInv = input.layerInventories
    ? normalizedInventory(input.layerInventories.mantle, defaultMantleInventory)
    : defaultMantleInventory();
  const crustInv = input.layerInventories
    ? normalizedInventory(input.layerInventories.crust, defaultCrustInventory)
    : defaultCrustInventory();
  const waterInv = input.layerInventories && totalMass(input.layerInventories.sea) > 0
    ? normalizedInventory(input.layerInventories.sea, defaultWaterInventory)
    : defaultWaterInventory();

  const crustThickM = waterShare >= 0.15
    ? 0
    : Math.min(
        0.18 * (rRockTopShare - rCoreShare) * meanRadiusM,
        Math.max(4000, 35000 * (9.81 / Math.max(0.5, surfaceG)) * ((0.09 / Math.max(0.015, surfaceFluxWm2)) ** 0.35)),
      );
  const rCrustBottomShare = Math.max(rCoreShare + 0.005, rRockTopShare - crustThickM / meanRadiusM);

  const { grid, shape } = integrateHydrostaticGrid({
    massKg: input.massKg,
    meanRadiusM,
    spinPeriodS: input.spinPeriodS,
    surfacePressurePa: input.surfacePressurePa,
    // source: Holsapple 2007 Icarus 187, 500 cohesive rock/ice yield strength ~1e7 Pa
    yieldStrengthPa: 1e7,
    relaxationIterations: 6,
    sampleAt(u) {
      if (u <= rCoreShare && ironShare > 0.005) {
        // source: Dewaele et al. 2006 Phys. Rev. Lett. 97, 215504 hcp-Fe Murnaghan EOS: rho0 = 7950 kg/m3, K0 = 163 GPa, K'0 = 5.38
        return { zeroPressureDensityKgM3: 7950, bulkModulusPa: 1.63e11, polytropicExponent: 5.38, zoneIndex: 0 };
      }
      if (u <= rRockTopShare) {
        // source: PREM / Murnaghan EOS for silicate mantle (rho0 = 3380, K0 = 135 GPa, K'0 = 4.3) and crust (rho0 = 2850, K0 = 75 GPa)
        const isCrust = u > rCrustBottomShare && crustThickM > 0;
        return isCrust
          ? { zeroPressureDensityKgM3: 2850, bulkModulusPa: 7.5e10, polytropicExponent: 4.0, zoneIndex: 2 }
          : { zeroPressureDensityKgM3: 3380, bulkModulusPa: 1.35e11, polytropicExponent: 4.3, zoneIndex: 1 };
      }
      // source: Murnaghan EOS for condensed H2O layers: rho0 = 1020 kg/m3, K0 = 18 GPa, K'0 = 4.5
      return { zeroPressureDensityKgM3: 1020, bulkModulusPa: 1.8e10, polytropicExponent: 4.5, zoneIndex: 3 };
    },
  });

  const coreRadiusM = rCoreShare * meanRadiusM;
  const rockTopM = rRockTopShare * meanRadiusM;
  const coreCenterP = grid.pressurePa[0]!;
  // source: Stähler et al. 2021 Science 373, 443 (InSight Mars ~17% S/O/H) vs reduced inner iron-rich Mercury (~3% S) and Earth/Venus (~5-6% light elements)
  const coreSulfurShare = input.layerInventories
    ? coreInv.S
    : ironShare > 0.5
      ? 0.03
      : Math.min(0.22, 0.03 + 0.16 / (1 + (massEarth / 0.45) ** 2 + input.insolationWm2 / 6000));

  // source: Hauck et al. 2013 JGR 118, 1204 Fe-S liquidus depression (~4800 K per unit light-element share, down to Fe-FeS eutectic ~1260 K)
  const centerLiquidusK = Math.max(1260, pureIronMeltingK(coreCenterP) - 4800 * coreSulfurShare);

  // source: Nimmo 2002 Geology 30, 987 stagnant/episodic lid blankets mantle (+450 K) whereas mobile-lid subduction cools lower mantle (-250 K)
  const lidBlanketK = tectonicRegime === 'episodic' ? 450 : tectonicRegime === 'mobile-lid' ? -250 : 0;
  const coreWarmthScale = ((meanRadiusM / EARTH_M) ** 0.85)
    * (0.50 + 0.50 * Math.exp(-input.ageGyr / Math.max(0.4, 2.3 * coolingTauGyr)));
  const centerWarmthK = Math.max(
    input.surfaceWarmthK + 50,
    input.surfaceWarmthK + 6000 * coreWarmthScale + lidBlanketK + Math.min(2200, 900 * tidalFluxWm2),
  );

  let innerCoreRadiusM = 0;
  let outerCoreLiquid = false;
  if (coreRadiusM > 0 && ironShare > 0.005) {
    const cmbIndex = Math.max(1, Math.round(rCoreShare * (grid.count - 1)));
    const cmbP = grid.pressurePa[cmbIndex]!;
    // source: Fei et al. 1997 Science 275, 1621 Fe-FeS eutectic melting curve T_eut(P) ~ 1260 K + 8.5 K/GPa in sulfur-enriched residual outer core
    const cmbLiquidusK = Math.min(pureIronMeltingK(cmbP) - 300, 1260 + 8.5 * (cmbP / 1e9));
    const cmbWarmthK = centerWarmthK * 0.82;
    outerCoreLiquid = cmbWarmthK >= cmbLiquidusK;
    if (outerCoreLiquid && centerWarmthK < centerLiquidusK) {
      const undercool = (centerLiquidusK - centerWarmthK) / Math.max(300, centerLiquidusK - cmbLiquidusK);
      innerCoreRadiusM = coreRadiusM * Math.min(0.82, Math.max(0.16, 0.22 + 0.55 * undercool));
    } else if (!outerCoreLiquid) {
      innerCoreRadiusM = coreRadiusM;
    }
  }

  let perovskiteRadiusM = coreRadiusM;
  for (let i = 0; i < grid.count; i++) {
    const r = grid.radiusM[i]!;
    if (r >= coreRadiusM && r <= rockTopM && grid.pressurePa[i]! >= PEROVSKITE_TRANSITION_PA) {
      perovskiteRadiusM = r;
    }
  }

  let iceShellThicknessM = 0;
  let oceanBottomRadiusM = rockTopM;
  let hasOcean = false;
  let hasHighPressureIce = false;
  if (waterShare > 0.001 && meanRadiusM > rockTopM + 10) {
    const totalWaterDepthM = meanRadiusM - rockTopM;
    if (input.surfaceWarmthK < 273.15) {
      // source: Hussmann et al. 2002 conductive ice shell thickness d = k0 * ln(273.15 / Ts) / q_surf
      const condIceM = (ICE_CONDUCTIVITY_WK * Math.log(273.15 / Math.max(30, input.surfaceWarmthK))) / Math.max(1e-5, surfaceFluxWm2);
      iceShellThicknessM = Math.min(totalWaterDepthM, Math.max(100, condIceM));
    }
    const oceanTopR = meanRadiusM - iceShellThicknessM;
    if (oceanTopR > rockTopM + 50) {
      hasOcean = true;
      for (let i = 0; i < grid.count; i++) {
        const r = grid.radiusM[i]!;
        if (r >= rockTopM && r <= oceanTopR && grid.pressurePa[i]! >= HIGH_PRESSURE_ICE_PA) {
          oceanBottomRadiusM = r;
          hasHighPressureIce = r > rockTopM + 200;
        }
      }
    }
  }

  const coreAreaM2 = 4 * Math.PI * coreRadiusM * coreRadiusM;
  const coreMassShare = ironShare;
  // source: Nimmo 2015 Treatise on Geophysics vol. 8 core adiabatic heat flow Q_ad ~ A_c * k_c * alpha * g_c * T_c / cp
  const coreAdiabaticFluxWm2 = coreRadiusM > 0
    ? 0.036 * ((coreRadiusM / (0.547 * EARTH_M)) ** 1.15) * (centerWarmthK / 5500)
    : 0;
  const coreAdiabaticW = coreAreaM2 * coreAdiabaticFluxWm2;

  // source: Nimmo & Stevenson 2000 JGR 105, 11969 mobile-lid vs stagnant/episodic-lid CMB heat extraction
  const lidExtractionFactor = tectonicRegime === 'mobile-lid'
    ? 1.0
    : tectonicRegime === 'pipe-heat'
      ? 0.80
      : tectonicRegime === 'episodic'
        ? 0.22
        : rCoreShare > 0.65
          ? 0.65
          : 0.40;
  const coreOutflowW = coreRadiusM > 0
    ? (secularAtAgeW * (0.42 + 0.58 * coreMassShare) + 0.16 * tidalW) * lidExtractionFactor
    : 0;

  // source: Stevenson 2003 EPSL 208, 1 thermal convection requires Q_core > Q_ad, whereas active inner-core freezing drives compositional buoyancy even below Q_ad
  const thermalConvectiveW = outerCoreLiquid ? Math.max(0, coreOutflowW - coreAdiabaticW) : 0;
  const activelyFreezingInnerCore =
    outerCoreLiquid
    && innerCoreRadiusM > 0.05 * coreRadiusM
    && innerCoreRadiusM < 0.85 * coreRadiusM
    && coreRadiusM > 5.5e5;
  const compositionalEquivalentW = activelyFreezingInnerCore
    ? 0.38 * coreOutflowW * (rCoreShare > 0.65 ? 0.18 : 1)
    : 0;
  const convectiveCoreW = thermalConvectiveW + compositionalEquivalentW;
  const coreBuoyancyFluxWm2 = coreAreaM2 > 0 ? convectiveCoreW / coreAreaM2 : 0;

  const earlySecularW = input.massKg * 1.48e-11 * ((meanRadiusM / EARTH_M) ** 0.7) * Math.exp(-0.2 / Math.max(0.08, coolingTauGyr));
  const earlyCoreOutflowW = coreRadiusM > 0 ? earlySecularW * (0.42 + 0.58 * coreMassShare) * 0.75 : 0;
  const ancientActive = coreRadiusM > 3e5 && earlyCoreOutflowW > 1.15 * coreAdiabaticW;

  const zones: ShellZone[] = [];
  const pushZone = (z: ShellZone) => {
    if (z.outerRadiusM > z.innerRadiusM + 1) zones.push(z);
  };

  const massBetween = (r0: number, r1: number): number => {
    const idxAt = (r: number) => Math.min(grid.count - 1, Math.max(0, Math.round((r / meanRadiusM) * (grid.count - 1))));
    const m0 = grid.enclosedMassKg[idxAt(r0)]!;
    const m1 = grid.enclosedMassKg[idxAt(r1)]!;
    return Math.max(0, (m1 - m0) / input.massKg);
  };
  const meanRhoBetween = (r0: number, r1: number): number => {
    const vol = (4 * Math.PI / 3) * (r1 ** 3 - r0 ** 3);
    return vol > 0 ? (massBetween(r0, r1) * input.massKg) / vol : meanDensity;
  };

  if (coreRadiusM > 1) {
    if (innerCoreRadiusM > 1) {
      pushZone({
        name: 'Inner core',
        innerRadiusM: 0,
        outerRadiusM: innerCoreRadiusM,
        massShare: massBetween(0, innerCoreRadiusM),
        matter: 'iron-nickel',
        phase: 'solid',
        convection: 'conductive',
        burning: 'none',
        meanDensityKgM3: meanRhoBetween(0, innerCoreRadiusM),
        electricalConductivitySm: 1.1e6,
        elements: coreInv,
      });
    }
    if (coreRadiusM > innerCoreRadiusM + 1) {
      pushZone({
        name: innerCoreRadiusM > 1 ? 'Outer core' : 'Liquid core',
        innerRadiusM: innerCoreRadiusM,
        outerRadiusM: coreRadiusM,
        massShare: massBetween(innerCoreRadiusM, coreRadiusM),
        matter: 'iron-alloy',
        phase: 'liquid',
        convection: convectiveCoreW > 0 ? 'convective' : 'conductive',
        burning: 'none',
        meanDensityKgM3: meanRhoBetween(innerCoreRadiusM, coreRadiusM),
        electricalConductivitySm: 8.5e5,
        elements: coreInv,
      });
    }
  }

  const crustInnerM = crustThickM > 0 ? Math.max(coreRadiusM, rockTopM - crustThickM) : rockTopM;
  if (perovskiteRadiusM > coreRadiusM + 1000) {
    const lowerTop = Math.min(perovskiteRadiusM, crustInnerM);
    pushZone({
      name: 'Lower mantle',
      innerRadiusM: coreRadiusM,
      outerRadiusM: lowerTop,
      massShare: massBetween(coreRadiusM, lowerTop),
      matter: 'silicate-perovskite',
      phase: 'solid',
      convection: surfaceFluxWm2 > 0.01 ? 'convective' : 'conductive',
      burning: 'none',
      meanDensityKgM3: meanRhoBetween(coreRadiusM, lowerTop),
      electricalConductivitySm: 1.5,
      elements: mantleInv,
    });
    if (crustInnerM > lowerTop + 1000) {
      pushZone({
        name: 'Upper mantle',
        innerRadiusM: lowerTop,
        outerRadiusM: crustInnerM,
        massShare: massBetween(lowerTop, crustInnerM),
        matter: 'silicate-rock',
        phase: 'solid',
        convection: surfaceFluxWm2 > 0.01 ? 'convective' : 'conductive',
        burning: 'none',
        meanDensityKgM3: meanRhoBetween(lowerTop, crustInnerM),
        electricalConductivitySm: 0.05,
        elements: mantleInv,
      });
    }
  } else if (crustInnerM > coreRadiusM + 1) {
    pushZone({
      name: 'Silicate mantle',
      innerRadiusM: coreRadiusM,
      outerRadiusM: crustInnerM,
      massShare: massBetween(coreRadiusM, crustInnerM),
      matter: 'silicate-rock',
      phase: 'solid',
      convection: surfaceFluxWm2 > 0.012 ? 'convective' : 'conductive',
      burning: 'none',
      meanDensityKgM3: meanRhoBetween(coreRadiusM, crustInnerM),
      electricalConductivitySm: 0.05,
      elements: mantleInv,
    });
  }

  if (rockTopM > crustInnerM + 1) {
    pushZone({
      name: 'Crust',
      innerRadiusM: crustInnerM,
      outerRadiusM: rockTopM,
      massShare: massBetween(crustInnerM, rockTopM),
      matter: 'basalt-granite',
      phase: 'solid',
      convection: 'conductive',
      burning: 'none',
      meanDensityKgM3: meanRhoBetween(crustInnerM, rockTopM),
      electricalConductivitySm: 1e-3,
      elements: crustInv,
    });
  }

  if (meanRadiusM > rockTopM + 1) {
    const oceanTopR = meanRadiusM - iceShellThicknessM;
    if (hasHighPressureIce && oceanBottomRadiusM > rockTopM + 1) {
      pushZone({
        name: 'High-pressure ice',
        innerRadiusM: rockTopM,
        outerRadiusM: oceanBottomRadiusM,
        massShare: massBetween(rockTopM, oceanBottomRadiusM),
        matter: 'high-pressure-ice',
        phase: 'solid',
        convection: 'convective',
        burning: 'none',
        meanDensityKgM3: meanRhoBetween(rockTopM, oceanBottomRadiusM),
        electricalConductivitySm: 1e-2,
        elements: waterInv,
      });
    }
    if (hasOcean && oceanTopR > oceanBottomRadiusM + 1) {
      pushZone({
        name: iceShellThicknessM > 1 ? 'Subsurface ocean' : 'Global ocean',
        innerRadiusM: hasHighPressureIce ? oceanBottomRadiusM : rockTopM,
        outerRadiusM: oceanTopR,
        massShare: massBetween(hasHighPressureIce ? oceanBottomRadiusM : rockTopM, oceanTopR),
        matter: 'water-ocean',
        phase: 'liquid',
        convection: 'convective',
        burning: 'none',
        meanDensityKgM3: meanRhoBetween(hasHighPressureIce ? oceanBottomRadiusM : rockTopM, oceanTopR),
        // source: Hand & Chyba 2007 Icarus 189, 424 saline subsurface ocean conductivity ~0.5-3 S/m
        electricalConductivitySm: 2.5,
        elements: waterInv,
      });
    }
    if (iceShellThicknessM > 1) {
      const iceInner = hasOcean ? oceanTopR : rockTopM;
      pushZone({
        name: 'Ice shell',
        innerRadiusM: iceInner,
        outerRadiusM: meanRadiusM,
        massShare: massBetween(iceInner, meanRadiusM),
        matter: 'ice-ih',
        phase: 'solid',
        convection: iceShellThicknessM > 25000 ? 'convective' : 'conductive',
        burning: 'none',
        meanDensityKgM3: meanRhoBetween(iceInner, meanRadiusM),
        electricalConductivitySm: 1e-5,
        elements: waterInv,
      });
    }
  }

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
