import { conductiveIceM } from '../../../core/physics/matter/lid';
import { EARTH_M } from '../../../universe/systems/record';
import type { InsideBodyInput } from './records';
import { surfaceHeat } from './heat';
import { rockyLayers } from './layers';

// source: Ito & Takahashi 1989 JGR 94, 10637 ringwoodite to perovskite+ferropericlase transition at ~24 GPa
const PEROVSKITE_TRANSITION_PA = 2.4e10;
// source: Wagner et al. 2011 J. Phys. Chem. Ref. Data 40, 043103 liquid water to high-pressure Ice VI/VII transition (~1.1 GPa)
const HIGH_PRESSURE_ICE_PA = 1.1e9;

// source: Anzellini et al. 2013 Science 340, 464 Simon-Glatzel pure iron melting curve T_m(P) = 1811 * (1 + P / 21.5 GPa)^0.42
function pureIronMeltingK(pressurePa: number): number {
  return 1811 * ((1 + Math.max(0, pressurePa) / 2.15e10) ** 0.42);
}

// source: Christensen & Aubert 2006 GJI 166, 97 convective velocity scaling u ~ (F_B / rho)^0.4 * P_rot^0.2
export const coreConvectionMS = (buoyancyFluxWm2: number, spinS: number) => 5e-4 * ((buoyancyFluxWm2 / 0.03) ** 0.4) * ((spinS / 86400) ** 0.2);

export function coreState(input: InsideBodyInput, surface: ReturnType<typeof surfaceHeat>, layers: ReturnType<typeof rockyLayers>) {
  const {
    ironShare, waterShare, massEarth, meanRadiusM, rCoreShare, coolingTauGyr,
    secularAtAgeW, tidalW, surfaceFluxWm2, tidalFluxWm2, tectonicRegime, hasLiquidSurfaceWater
  } = surface;
  const { coreInv, grid, coreRadiusM, rockTopM } = layers;
  const coreCenterP = grid.pressurePa[0]!;
  // source: Stähler et al. 2021 Science 373, 443 (InSight Mars ~17% S/O/H) vs reduced inner iron-rich Mercury (~3% S) and Earth/Venus (~5-6% light elements)
  const coreSulfurShare = ironShare === 1 ? 0 : input.layerInventories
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
    const ironLiquidusK = pureIronMeltingK(cmbP);
    const cmbLiquidusK = ironShare === 1 ? ironLiquidusK : Math.min(ironLiquidusK - 300, 1260 + 8.5 * (cmbP / 1e9));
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
  let highPressureIceTopM = rockTopM;
  if (waterShare > 0.001 && meanRadiusM > rockTopM + 10) {
    const totalWaterDepthM = meanRadiusM - rockTopM;
    if (input.surfaceWarmthK < 273.15 && !hasLiquidSurfaceWater) {
      const condIceM = conductiveIceM(Math.max(30, input.surfaceWarmthK), surfaceFluxWm2);
      iceShellThicknessM = Math.min(totalWaterDepthM, Math.max(100, condIceM));
    }
    const oceanTopR = meanRadiusM - iceShellThicknessM;
    hasOcean = oceanTopR > rockTopM + 50;
    const pressureLimitM = hasOcean ? oceanTopR : meanRadiusM;
    for (let i = 0; i < grid.count; i++) {
      const r = grid.radiusM[i]!;
      if (r <= pressureLimitM && r > highPressureIceTopM && grid.pressurePa[i]! >= HIGH_PRESSURE_ICE_PA) {
        highPressureIceTopM = r;
      }
    }
    if (hasOcean) oceanBottomRadiusM = highPressureIceTopM;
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
  const compositionalEquivalentW = activelyFreezingInnerCore && ironShare < 1
    ? 0.38 * coreOutflowW * (rCoreShare > 0.65 ? 0.18 : 1)
    : 0;
  const convectiveCoreW = thermalConvectiveW + compositionalEquivalentW;
  const coreBuoyancyFluxWm2 = coreAreaM2 > 0 ? convectiveCoreW / coreAreaM2 : 0;

  const earlySecularW = input.massKg * 1.48e-11 * ((meanRadiusM / EARTH_M) ** 0.7) * Math.exp(-0.2 / Math.max(0.08, coolingTauGyr));
  const earlyCoreOutflowW = coreRadiusM > 0 ? earlySecularW * (0.42 + 0.58 * coreMassShare) * 0.75 : 0;
  const ancientActive = coreRadiusM > 3e5 && earlyCoreOutflowW > 1.15 * coreAdiabaticW;
  return {
    centerWarmthK, innerCoreRadiusM, perovskiteRadiusM, iceShellThicknessM,
    oceanBottomRadiusM, hasOcean, highPressureIceTopM, coreAdiabaticW, coreOutflowW,
    convectiveCoreW, coreBuoyancyFluxWm2, ancientActive
  };
}
