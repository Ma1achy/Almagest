import { G } from '../../../../core/physics/dynamics/units';
import { failed, succeeded, type Result } from '../../../../core/result';
import { smoothstep01 } from '../../../../core/math/smooth';
import { YEAR_S, seconds, type Moment } from '../../../../universe/time/clock';
import { type Atom } from '../../../../universe/elements';
import { ELEMENTS, composition } from '../physics/abundances';
import { qPAH, rVFromDensity } from '../../../../core/physics/light/dust/composition';
import { coldFraction, coldNormalisation } from '../physics/gas/structure/mixture';
import { nebularTemperature } from '../physics/gas/light/nebula';
import { unevenAt } from '../physics/gas/flow/uneven';
import { dispersionHI, dispersionH2, verticalAt } from '../physics/gas/flow/vertical';
import { burst } from '../physics/nebular/bunch';
import { birthChance } from '../physics/nebular/census';
import { clusterTop } from '../physics/nebular/chain';
import { PHASE_NH } from '../physics/nebular/regions/fields';
import { evalBarSweptGap } from '../subsystems/galaxy-field';
import { evalSpiralResponse } from '../subsystems/disc/stellar-response';
import { evalDiscWarpZ } from '../subsystems/disc/warp';
import { meetingGridAt, sampleMeetingMatter } from './local/parcels';
import {
  GEV_CM3_PER_MSUN_PC3,
  H_CM3_PER_MSUN_PC3,
  KG_M3_PER_MSUN_PC3,
  M_S2_PER_KMS2_PER_KPC,
  type BirthsPlaceState,
  type DustSizeState,
  type ElementsPlaceState,
  type GalaxyLawsError,
  type GalaxyPlaceState,
  type GasPhaseState,
  type PullPlaceState,
  type TurningPlaceState,
  type Vec3Kpc,
  type WarmthPlaceState,
} from './types';
import { clamp } from '../../../../core/math/vec';
import { type GalaxyLaws, buildLocalInventory, circularSpeedAtKpc, patternAt } from './face';
import { computeStarsAtPlace } from './local/populations';
import { potentialAtPointKm2S2 } from './local/potential';
import { fieldsAt } from './local/magnetism';

export function galaxyAt(
  laws: GalaxyLaws,
  pointKpc: Vec3Kpc,
  moment: Moment = laws.record.referenceMoment,
): Result<GalaxyPlaceState, GalaxyLawsError> {
  if (pointKpc.length !== 3 || !pointKpc.every(Number.isFinite)) {
    return failed({ kind: 'bad-coordinates', where: laws.record.address, values: [...pointKpc] });
  }

  const [xKpc, yKpc, zKpc] = pointKpc;
  const deltaSeconds = seconds(moment - laws.record.referenceMoment);
  const deltaGyr = deltaSeconds / (1e9 * YEAR_S);
  const deltaMyr = deltaGyr * 1000;

  const rKpc = Math.hypot(xKpc, yKpc);
  const rawPhi = Math.atan2(yKpc, xKpc);
  const kpcPerUnit = laws.structure.units.kpcPerUnit;
  const rdKpc = Math.max(0.25, laws.record.shape.discScaleKpc);
  const { corotationKpc, omegaPattern, turnRad } = patternAt(laws, deltaMyr);
  const winding = laws.record.shape.winding;
  const patternPhi = rawPhi + turnRad;
  const patXKpc = rKpc * Math.cos(patternPhi);
  const patYKpc = rKpc * Math.sin(patternPhi);
  const sx = patXKpc / kpcPerUnit;
  const sy = patYKpc / kpcPerUnit;
  const sz = zKpc / kpcPerUnit;
  const sR = Math.hypot(sx, sy);

  const warpZKpc = evalDiscWarpZ(laws.structure, sR, patternPhi) * kpcPerUnit;
  const heightAboveWarpKpc = zKpc - warpZKpc;

  const spiralResp = evalSpiralResponse(laws.structure, sR, patternPhi);
  const armRidge = spiralResp.ridge;
  const barGap = evalBarSweptGap(laws.structure, sx, sy);
  const unevenSample = laws.structure.uneven ? unevenAt(laws.structure.uneven, sx, sy) : null;
  const unevenGasFactor = unevenSample?.gas ?? 1;

  // source: closed-form gas depletion with Chabrier mass-return recycling (1 - 0.41 = 0.59, census/galaxy.ts)
  const coldTotalMsun = laws.record.causes.hiMassMsun + laws.record.causes.h2MassMsun;
  const effDepletionGyr = coldTotalMsun > 0 && laws.record.causes.sfrMsunPerYr > 1e-5
    ? Math.max(0.6, coldTotalMsun / (0.59 * laws.record.causes.sfrMsunPerYr * 1e9))
    : 12;
  const gasTimeScale = clamp(Math.exp(-deltaGyr / effDepletionGyr), 0.05, 3.5);

  const discGas = laws.structure.gas;
  let hiMsunPc3 = discGas ? Math.max(0, discGas.rho('HI', sx, sy, sz)) * gasTimeScale : 0;
  let h2MsunPc3 = discGas ? Math.max(0, discGas.rho('H2', sx, sy, sz)) * gasTimeScale : 0;

  if (laws.meeting) {
    const grid = meetingGridAt(laws, moment);
    if (grid) {
      const carried = sampleMeetingMatter(grid, pointKpc);
      const scaleHeightPc = Math.max(90, 120 * carried.stretch ** 0.5);
      const vertWeight = Math.exp(-0.5 * ((heightAboveWarpKpc * 1000) / scaleHeightPc) ** 2) / (Math.sqrt(2 * Math.PI) * scaleHeightPc);
      const carriedTotalRho = carried.gasColumnMsunPc2 * vertWeight;
      hiMsunPc3 = carriedTotalRho * (1 - carried.molecularShare);
      h2MsunPc3 = carriedTotalRho * carried.molecularShare;
    }
  }

  let midplanePressure = 1e4;
  if (discGas) {
    const vert = verticalAt(discGas.tables.vertical, rKpc);
    // source: 1 Msun/pc^3 * (km/s)^2 = 2.454e3 K/cm^3 in P/k_B units
    midplanePressure = Math.max(100, vert.pMid * 2454 * Math.exp(-Math.abs(heightAboveWarpKpc) / 0.35));
  }
  const cnmNorm = discGas
    ? coldNormalisation(discGas.tables.profiles, rKpc, midplanePressure / 2454, 0.25 * armRidge)
    : 0.35;
  const cnmShare = hiMsunPc3 > 0 ? clamp(coldFraction(midplanePressure / 2454, cnmNorm), 0.03, 0.85) : 0;
  const coldNeutralMsunPc3 = hiMsunPc3 * cnmShare;
  const warmNeutralMsunPc3 = hiMsunPc3 * (1 - cnmShare);

  // source: Haffner et al. 2009 Rev. Mod. Phys. 81 969 warm ionised Reynolds layer (scale height ~1.0 kpc, ~20% of HI mass) + H II arm component
  const wimScaleKpc = 1.0 + 0.25 * (rdKpc / 2.6);
  const sfrSurfaceNorm = laws.record.causes.sfrMsunPerYr / Math.max(0.5, Math.PI * (2 * rdKpc) ** 2);
  const wimMidplaneMsunPc3 = 7.5e-4 * Math.sqrt(Math.max(0, sfrSurfaceNorm / 0.02)) * Math.exp(-rKpc / (1.8 * rdKpc));
  const warmIonisedMsunPc3 =
    (wimMidplaneMsunPc3 * Math.exp(-Math.abs(heightAboveWarpKpc) / wimScaleKpc) +
      0.08 * h2MsunPc3 * (0.4 + 1.2 * armRidge)) *
    gasTimeScale;

  // source: Miller & Bregman 2015 ApJ 800 14 hot coronal / circumgalactic beta-model halo
  const haloR200Kpc = laws.contractedHalo.r200;
  const hotCoreKpc = Math.max(2.5, 0.08 * haloR200Kpc);
  const r3dKpc = Math.hypot(rKpc, zKpc);
  const hotHaloTotalMsun = 0.035 * laws.record.causes.haloMassMsun * 0.157;
  const hotNormPc3 = 4 * Math.PI * (hotCoreKpc * 1000) ** 3 * 6.2;
  const hotMsunPc3 = (hotHaloTotalMsun / hotNormPc3) * (1 + (r3dKpc / hotCoreKpc) ** 2) ** -0.95 * Math.exp(-((r3dKpc / (1.2 * haloR200Kpc)) ** 3));

  const atomicMsunPc3 = coldNeutralMsunPc3 + warmNeutralMsunPc3;
  const ionisedMsunPc3 = warmIonisedMsunPc3 + hotMsunPc3;
  const totalGasMsunPc3 = molecularMsunPc3Safe(h2MsunPc3) + atomicMsunPc3 + ionisedMsunPc3;
  const totalGasKgM3 = totalGasMsunPc3 * KG_M3_PER_MSUN_PC3;
  const hydrogenCm3 = totalGasMsunPc3 * H_CM3_PER_MSUN_PC3;

  const gas: GasPhaseState = {
    molecularMsunPc3: molecularMsunPc3Safe(h2MsunPc3),
    coldNeutralMsunPc3,
    warmNeutralMsunPc3,
    warmIonisedMsunPc3,
    hotMsunPc3,
    atomicMsunPc3,
    ionisedMsunPc3,
    totalMsunPc3: totalGasMsunPc3,
    totalKgM3: totalGasKgM3,
    hydrogenCm3,
    coldNeutralShare: cnmShare,
  };

  const chem = buildLocalInventory(laws, rKpc, heightAboveWarpKpc, armRidge, deltaGyr, patternPhi);
  const neutralColdMass = gas.molecularMsunPc3 + gas.coldNeutralMsunPc3 + gas.warmNeutralMsunPc3;
  const effectiveNhForDepletion = neutralColdMass > 1e-12
    ? (gas.molecularMsunPc3 * PHASE_NH[0] + gas.coldNeutralMsunPc3 * PHASE_NH[1] + gas.warmNeutralMsunPc3 * PHASE_NH[2]) / neutralColdMass
    : Math.max(1e-4, hydrogenCm3);
  const domPhase = gas.ionisedMsunPc3 > 0.7 * Math.max(1e-15, gas.totalMsunPc3) ? 'ionised' : 'cold';
  const comp = composition(chem.oxygenOh12, domPhase, effectiveNhForDepletion, chem.alphaDex, chem.inventory);

  const gasAtomsPerH: Partial<Record<Atom, number>> = {};
  const dustAtomsPerH: Partial<Record<Atom, number>> = {};
  for (const el of ELEMENTS) {
    gasAtomsPerH[el] = comp.gas[el];
    dustAtomsPerH[el] = comp.solid[el];
  }
  const gasPhaseOh12 = 12 + Math.log10(Math.max(1e-12, comp.gas.O));
  const noDex = Math.log10(Math.max(1e-12, comp.total.N / Math.max(1e-12, comp.total.O)));
  const coDex = Math.log10(Math.max(1e-12, comp.total.C / Math.max(1e-12, comp.total.O)));
  const metalsMassShare = Math.max(0, 1 - chem.inventory.H - chem.inventory.He);

  const elementsState: ElementsPlaceState = {
    oxygenOh12: chem.oxygenOh12,
    gasPhaseOh12,
    ironDex: chem.ironDex,
    alphaDex: chem.alphaDex,
    nitrogenOverOxygenDex: noDex,
    carbonOverOxygenDex: coDex,
    depletionFStar: comp.fStar,
    metalsMassShare,
    sources: chem.sources,
    inventory: chem.inventory,
    gasAtomsPerH,
    dustAtomsPerH,
  };

  // source: dust-Bearing cold/warm/WIM gas (sputtered in T > 1e6 K hot halo, Draine & Salpeter 1979)
  const dustBearingGasMsunPc3 = gas.molecularMsunPc3 + gas.coldNeutralMsunPc3 + gas.warmNeutralMsunPc3 + 0.35 * gas.warmIonisedMsunPc3;
  const totalDustMsunPc3 = Math.max(0, dustBearingGasMsunPc3 * comp.dustToGas);
  const ionisedFractionDust = dustBearingGasMsunPc3 > 1e-15
    ? (0.35 * gas.warmIonisedMsunPc3) / dustBearingGasMsunPc3
    : 1;
  const pahShare = qPAH(chem.oxygenOh12, ionisedFractionDust);
  const verySmallShare = clamp(pahShare + 0.035 * (1 - ionisedFractionDust), 0.004, 0.22);
  const rv = rVFromDensity(Math.max(hydrogenCm3, gas.molecularMsunPc3 * H_CM3_PER_MSUN_PC3 * 12));
  // source: Weingartner & Draine 2001 ApJ 548 296 grain coagulation shifts small grains into >0.05 um large grains as R_V rises from 3.1 to 5.5
  const largeOfRemainder = clamp(0.68 + 0.19 * ((rv - 3.1) / 2.4), 0.55, 0.92);
  const verySmallDust = totalDustMsunPc3 * verySmallShare;
  const remDust = totalDustMsunPc3 - verySmallDust;
  const largeDust = remDust * largeOfRemainder;
  const smallDust = Math.max(0, remDust - largeDust);

  const dust: DustSizeState = {
    verySmallMsunPc3: verySmallDust,
    smallMsunPc3: smallDust,
    largeMsunPc3: largeDust,
    totalMsunPc3: totalDustMsunPc3,
    totalKgM3: totalDustMsunPc3 * KG_M3_PER_MSUN_PC3,
    dustToGasRatio: gas.totalMsunPc3 > 1e-18 ? totalDustMsunPc3 / gas.totalMsunPc3 : comp.dustToGas,
    pahMassShare: pahShare,
    silicateShare: comp.silicate,
    carbonShare: comp.carbon,
    extinctionRv: rv,
  };

  const stars = computeStarsAtPlace(laws, rKpc, zKpc, heightAboveWarpKpc, armRidge, unevenSample?.stars ?? 1, chem, deltaGyr);

  // source: Kennicutt & Evans 2012 ARA&A 50 531 molecular depletion star formation + census birthChance + multiscale burst field
  const baseDepletionYr = discGas?.tables.depletion ?? 2e9;
  const depletionGyr = baseDepletionYr / 1e9;
  const effChance = birthChance(laws.structure, gas.molecularMsunPc3 * 120 * 1000, sR);
  const burstVal = clamp(burst(laws.record.seed, patXKpc, patYKpc, deltaMyr), 0.15, 12);
  const sfrMsunPerYrKpc3 = (gas.molecularMsunPc3 * 1e9) / Math.max(1e8, baseDepletionYr) * (0.25 + 0.75 * effChance) * (0.5 + 0.5 * burstVal);
  const molSigmaMsunPc2 = discGas
    ? Math.max(0, discGas.sigma('H2', rKpc, patternPhi)) * gasTimeScale
    : gas.molecularMsunPc3 * 110;
  const sfrMsunPerYrKpc2 = ((molSigmaMsunPc2 * 1e6) / Math.max(1e8, baseDepletionYr)) * Math.max(0.05, effChance) * burstVal;

  const births: BirthsPlaceState = {
    sfrMsunPerYrKpc3,
    sfrMsunPerYrKpc2,
    depletionGyr,
    burstFactor: burstVal,
    efficiencyFactor: effChance,
    clusterTopMsun: clusterTop(Math.max(1e-8, sfrMsunPerYrKpc2)),
  };

  const vc = circularSpeedAtKpc(laws, rKpc);
  const omega = rKpc > 0.05 ? vc / rKpc : circularSpeedAtKpc(laws, 0.05) / 0.05;
  const dr = Math.max(0.02, 0.01 * rKpc);
  const vcPlus = circularSpeedAtKpc(laws, rKpc + dr);
  const vcMinus = circularSpeedAtKpc(laws, Math.max(1e-3, rKpc - dr));
  const dOmegaDr = (vcPlus / (rKpc + dr) - vcMinus / Math.max(1e-3, rKpc - dr)) / (rKpc + dr - Math.max(1e-3, rKpc - dr));
  const kappa2 = Math.max(0, 4 * omega * omega + 2 * rKpc * omega * dOmegaDr);
  const kappa = Math.sqrt(kappa2);

  // source: emitter spin convention (-winding * z) plus spiral radial streaming (~7 km/s into arm ridge)
  const cosPhi = rKpc > 1e-6 ? xKpc / rKpc : 1;
  const sinPhi = rKpc > 1e-6 ? yKpc / rKpc : 0;
  const spinSign = -winding;
  const vRot = vc * (1 - 0.12 * smoothstep01(0.5, 2.5, Math.abs(heightAboveWarpKpc) / Math.max(0.2, laws.record.shape.discHeightKpc)));
  const radialStreamKmS = -6.5 * armRidge * laws.record.shape.armStrength * Math.sign(rKpc - corotationKpc);
  const vxKmS = spinSign * (-vRot * sinPhi) + radialStreamKmS * cosPhi;
  const vyKmS = spinSign * (vRot * cosPhi) + radialStreamKmS * sinPhi;
  const vzKmS = 0;

  const profiles = discGas?.tables.profiles ?? laws.potential.profiles;
  const dispHi = profiles ? dispersionHI(rKpc / profiles.r25) : 10;
  const dispH2 = profiles ? dispersionH2(rKpc / profiles.r25, profiles) : 6;
  const gasDispersionKmS = gas.totalMsunPc3 > 1e-12
    ? (gas.molecularMsunPc3 * dispH2 + gas.atomicMsunPc3 * dispHi + gas.warmIonisedMsunPc3 * 18 + gas.hotMsunPc3 * Math.max(60, 0.7 * vc)) / gas.totalMsunPc3
    : dispHi;

  const turning: TurningPlaceState = {
    circularSpeedKmS: vc,
    angularRateKmSPerKpc: omega,
    epicyclicRateKmSPerKpc: kappa,
    patternSpeedKmSPerKpc: omegaPattern,
    velocityKmS: [vxKmS, vyKmS, vzKmS],
    gasDispersionKmS,
  };

  const phi0 = potentialAtPointKm2S2(laws, rKpc, zKpc);
  const eps = 0.025;
  const dPhiDr = rKpc > eps
    ? (potentialAtPointKm2S2(laws, rKpc + eps, zKpc) - potentialAtPointKm2S2(laws, rKpc - eps, zKpc)) / (2 * eps)
    : (potentialAtPointKm2S2(laws, rKpc + eps, zKpc) - phi0) / eps;
  const dPhiDz = (potentialAtPointKm2S2(laws, rKpc, zKpc + eps) - potentialAtPointKm2S2(laws, rKpc, zKpc - eps)) / (2 * eps);
  const axKpc = -dPhiDr * cosPhi;
  const ayKpc = -dPhiDr * sinPhi;
  const azKpc = -dPhiDz;

  // source: contracted two-component dark matter density in Msun/kpc^3 converted to Msun/pc^3 (1e-9) and GeV/cm^3
  const dmEllipR = Math.hypot(rKpc, zKpc / 0.73);
  const darkDensityMsunPc3 = laws.contractedHalo.density(Math.max(0.05, dmEllipR)) * 1e-9;
  const enclosedDarkMassMsun = laws.contractedHalo.enclosedMass(Math.max(0.02, r3dKpc));

  const pull: PullPlaceState = {
    potentialKm2S2: phi0,
    accelerationKmS2PerKpc: [axKpc, ayKpc, azKpc],
    accelerationMPerS2: [
      axKpc * M_S2_PER_KMS2_PER_KPC,
      ayKpc * M_S2_PER_KMS2_PER_KPC,
      azKpc * M_S2_PER_KMS2_PER_KPC,
    ],
    darkDensityMsunPc3,
    darkDensityGevCm3: darkDensityMsunPc3 * GEV_CM3_PER_MSUN_PC3,
    enclosedDarkMassMsun,
  };

  // source: Draine & Li 2007 ApJ 657 810 local starlight intensity U (1 at the Solar circle ~ 0.04 Lsun/pc^3) -> T_dust ~ 18 * U^(1/5.7) K
  const radiationU = clamp((stars.lightLsunPc3 + 2.5 * stars.under10Myr.lightLsunPc3) / 0.042, 0.03, 5000);
  const molecularK = clamp(13.5 * radiationU ** (1 / 6.5), 10, 55);
  const coldNeutralK = clamp(80 * (radiationU / Math.max(0.2, midplanePressure / 3000)) ** 0.12, 40, 180);
  const warmNeutralK = 8000;
  const ionisedK = nebularTemperature(chem.oxygenOh12);
  // source: halo virial temperature T_vir = mu m_p G M_200 / (2 k_B R_200) ~ 3.58e5 (V_200 / 100 km/s)^2 K
  const v200KmS = Math.sqrt((G * laws.contractedHalo.m200) / Math.max(1, haloR200Kpc));
  const hotK = Math.max(3e5, 3.58e5 * (v200KmS / 100) ** 2);
  const dustK = clamp(18 * radiationU ** (1 / 5.7), 6, 120);

  const massWeightedGasK = gas.totalMsunPc3 > 1e-16
    ? (gas.molecularMsunPc3 * molecularK +
        gas.coldNeutralMsunPc3 * coldNeutralK +
        gas.warmNeutralMsunPc3 * warmNeutralK +
        gas.warmIonisedMsunPc3 * ionisedK +
        gas.hotMsunPc3 * hotK) /
      gas.totalMsunPc3
    : hotK;
  const pressureKPerCm3 =
    gas.molecularMsunPc3 * H_CM3_PER_MSUN_PC3 * 0.55 * molecularK +
    gas.coldNeutralMsunPc3 * H_CM3_PER_MSUN_PC3 * 1.1 * coldNeutralK +
    gas.warmNeutralMsunPc3 * H_CM3_PER_MSUN_PC3 * 1.1 * warmNeutralK +
    gas.warmIonisedMsunPc3 * H_CM3_PER_MSUN_PC3 * 2.1 * ionisedK +
    gas.hotMsunPc3 * H_CM3_PER_MSUN_PC3 * 2.2 * hotK;

  const warmth: WarmthPlaceState = {
    molecularK,
    coldNeutralK,
    warmNeutralK,
    ionisedK,
    hotK,
    dustK,
    massWeightedGasK,
    pressureKPerCm3,
  };

  const { magneticField, cosmicRays } = fieldsAt({
    laws, gas, rdKpc, rKpc, heightAboveWarpKpc, armRidge, spinSign, winding, cosPhi, sinPhi,
  });

  return succeeded({
    pointKpc,
    radiusKpc: rKpc,
    azimuthRad: rawPhi,
    heightAboveWarpKpc,
    moment,
    armRidge,
    barGap,
    unevenGasFactor,
    gas,
    dust,
    stars,
    elements: elementsState,
    births,
    turning,
    pull,
    warmth,
    magneticField,
    cosmicRays,
  });
}

function molecularMsunPc3Safe(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}
