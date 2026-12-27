import { bellDraw, inSpace } from '../../../core/chain';
import { G, MYR_PER_KPC_PER_KMS } from '../../../core/math/dynamics-units';
import { failed, succeeded, type Result } from '../../../core/result';
import { smoothstep01 } from '../../../core/math/smooth';
import type { Formation } from '../../../universe/census/formation';
import type { Galaxy } from '../../../universe/census/galaxy';
import { YEAR_S, seconds, type Moment } from '../../../universe/time/clock';
import { atomicMassU, atomsPerH, fromMetalsPerH, inventory, type Atom, type Inventory } from '../../../universe/elements';
import { solarPerH } from '../../../universe/time/solar';
import { ELEMENTS, ISM_OFFSET, alphaFePrior, composition } from '../physics/abundances';
import { birthGas } from '../physics/birth-gas';
import { qPAH, rVFromDensity } from '../physics/dust/composition';
import { ALL_ELEMENTS, elementIndex, mixture, sourcesFrom } from '../physics/elements';
import { galaxyInput, stellarML } from '../physics/galaxy-model';
import { coldFraction, coldNormalisation } from '../physics/gas/field';
import { oh12 } from '../physics/gas/light/metallicity';
import { nebularTemperature } from '../physics/gas/light/nebula';
import { unevenAt } from '../physics/gas/flow/uneven';
import { dispersionHI, dispersionH2, verticalAt } from '../physics/gas/flow/vertical';
import { concentration } from '../physics/halo';
import { burst } from '../physics/nebular/bunch';
import { birthChance } from '../physics/nebular/census';
import { clusterTop } from '../physics/nebular/chain';
import { PHASE_NH } from '../physics/nebular/fields';
import { ContractedHalo, GalaxyPotential } from '../physics/potential';
import { electronLIS, protonLIS } from '../physics/spectrum/cosmic-rays';
import { isComposed } from '../scene/galaxy-spec';
import {
  buildGalaxyStructureContext,
  evalBarSweptGap,
  evalDiscWarpZ,
  evalSpiralResponse,
  type GalaxyStructureContext,
} from '../subsystems/galaxy-field';
import type { ProceduralGalaxyParams } from '../types';
import {
  buildMeetingParcelGrid,
  openMeetingContext,
  sampleMeetingMatter,
  type MeetingContext,
  type MeetingParcelGrid,
} from './meetings';
import { proceduralParamsFromRecord } from './records';
import {
  GEV_CM3_PER_MSUN_PC3,
  H_CM3_PER_MSUN_PC3,
  KG_M3_PER_MSUN_PC3,
  M_S2_PER_KMS2_PER_KPC,
  type BirthsPlaceState,
  type CosmicRayPlaceState,
  type DustSizeState,
  type ElementsPlaceState,
  type GalaxyLawRecord,
  type GalaxyLawsError,
  type GalaxyPlaceState,
  type GasPhaseState,
  type MagneticFieldPlaceState,
  type PullPlaceState,
  type StarsPlaceState,
  type StellarAgeBandState,
  type TurningPlaceState,
  type Vec3Kpc,
  type WarmthPlaceState,
} from './types';

export type GasLevelsMatterVector = readonly [
  atomicKgM3: number,
  molecularKgM3: number,
  ionisedKgM3: number,
  verySmallDustKgM3: number,
  smallDustKgM3: number,
  largeDustKgM3: number,
  metalsKgM3: number,
  totalKgM3: number,
];

export interface StarTreePlaceSample {
  readonly stellarMassMsunPc3: number;
  readonly lightLsunPc3: number;
  readonly starsPerPc3: number;
  readonly meanAgeGyr: number;
  readonly meanIronDex: number;
  readonly meanAlphaDex: number;
  readonly elements: Inventory;
  readonly bands: readonly [
    StellarAgeBandState,
    StellarAgeBandState,
    StellarAgeBandState,
    StellarAgeBandState,
  ];
}

export interface GalaxyLaws {
  readonly record: GalaxyLawRecord;
  readonly params: ProceduralGalaxyParams;
  readonly structure: GalaxyStructureContext;
  readonly potential: GalaxyPotential;
  readonly contractedHalo: ContractedHalo;
  readonly formation?: Formation;
  readonly meeting: MeetingContext | null;
  readonly meetingGrids: Map<string, MeetingParcelGrid>;
}

const OTHER_ELEMENTS = ALL_ELEMENTS.filter(e => !(e in atomicMassU));
const OXYGEN_MASS_PER_H_SOLAR = (solarPerH('O') * atomicMassU.O) / atomicMassU.H;
const PROTON_1GEV_LIS = protonLIS(1);
const ELECTRON_1GEV_LIS = electronLIS(1);

function clamp(x: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, x));
}

export function openGalaxyLaws(
  record: GalaxyLawRecord,
  options: { readonly formation?: Formation; readonly censusGalaxy?: Galaxy } = {},
): GalaxyLaws {
  const params = proceduralParamsFromRecord(record, options.formation, options.censusGalaxy);
  const structure = buildGalaxyStructureContext(params, true);
  const input = galaxyInput(params, true);
  const potential = structure.gas?.model ?? structure.potential ?? new GalaxyPotential(input);
  const haloMass = Math.max(record.causes.stellarMassMsun * 3, record.causes.haloMassMsun);
  const c200 = concentration(haloMass, record.seed);
  const baryonsAt = (rKpc: number) => {
    const rd = Math.max(0.25, record.shape.discScaleKpc);
    const rg = 1.7 * rd;
    const discShare = (x: number) => 1 - (1 + x) * Math.exp(-x);
    const discStars = record.causes.stellarMassMsun * (1 - record.causes.bulgeShare) * discShare(rKpc / rd);
    const rb = Math.max(0.08, record.shape.bulgeRadiusKpc * 0.55);
    const bulgeStars = record.causes.stellarMassMsun * record.causes.bulgeShare * (rKpc / (rKpc + rb)) ** 2;
    const gasMass = (record.causes.hiMassMsun + record.causes.h2MassMsun) * discShare(rKpc / rg);
    return discStars + bulgeStars + gasMass;
  };
  const contractedHalo = new ContractedHalo(haloMass, c200, baryonsAt);
  const meeting = isComposed(params)
    ? openMeetingContext(record.address, record.seed, params, record.referenceMoment)
    : null;

  return {
    record,
    params,
    structure,
    potential,
    contractedHalo,
    ...(options.formation ? { formation: options.formation } : {}),
    meeting,
    meetingGrids: new Map(),
  };
}

function buildLocalInventory(
  laws: GalaxyLaws,
  radiusKpc: number,
  heightAboveWarpKpc: number,
  armRidge: number,
  deltaGyr: number,
  azimuthRad: number,
): {
  oxygenOh12: number;
  ironDex: number;
  alphaDex: number;
  sources: { readonly cc: number; readonly ia: number; readonly agb: number; readonly r: number };
  inventory: Inventory;
} {
  const profiles = laws.structure.gas?.tables.profiles ?? laws.potential.profiles;
  const rd = Math.max(0.3, laws.record.shape.discScaleKpc);

  // source: docs/objects/elements.md §4 inner flattening (<0.5 Rd), outer break, vertical CGM dilution, and ~0.04 dex 1-kpc mixing scatter
  const baseOh = profiles
    ? oh12(profiles, radiusKpc)
    : laws.record.causes.centralOh12 + laws.record.causes.ohGradientDexPerKpc * Math.min(radiusKpc, 4.5 * rd);
  const innerBreak = radiusKpc < 0.5 * rd
    ? -0.65 * laws.record.causes.ohGradientDexPerKpc * (0.5 * rd - radiusKpc)
    : 0;
  const verticalFall = -0.045 * Math.min(6, Math.abs(heightAboveWarpKpc));
  const cellX = Math.floor((radiusKpc * Math.cos(azimuthRad)) / 1.0);
  const cellY = Math.floor((radiusKpc * Math.sin(azimuthRad)) / 1.0);
  const scatterCellSeed = inSpace(laws.record.seed, 'place', 1, cellX, cellY, 0);
  const scatterDex = 0.035 * clamp(bellDraw(scatterCellSeed, 'chem.scatter'), -2.2, 2.2) + 0.018 * (armRidge - 0.3);
  const enrichmentStepDex = clamp(
    0.04 * deltaGyr * (laws.record.causes.sfrMsunPerYr / Math.max(0.1, laws.record.causes.stellarMassMsun / 1e10)),
    -0.25,
    0.25,
  );
  const localOh = clamp(baseOh + innerBreak + verticalFall + scatterDex + enrichmentStepDex, 6.8, 9.25);

  if (profiles) {
    const fromHistory = birthGas(profiles, radiusKpc, Math.max(0, -deltaGyr), verticalFall + scatterDex + enrichmentStepDex);
    if (fromHistory) {
      const cc = 10 ** (fromHistory.oh + ISM_OFFSET - 8.69);
      return {
        oxygenOh12: fromHistory.oh,
        ironDex: fromHistory.ironDex,
        alphaDex: fromHistory.alphaDex,
        sources: { cc, ia: cc * fromHistory.delayed, agb: cc * fromHistory.winds, r: cc },
        inventory: fromHistory.elements,
      };
    }
  }

  const alphaPrior = alphaFePrior(localOh) + 0.04 * Math.min(4, Math.abs(heightAboveWarpKpc));
  const logOxygenRelSolar = localOh + ISM_OFFSET - 8.69;
  const built = inventoryFrom(logOxygenRelSolar, alphaPrior);
  return { oxygenOh12: localOh, ironDex: built.ironDex, alphaDex: logOxygenRelSolar - built.ironDex, sources: built.sources, inventory: built.inventory };
}

export function inventoryFrom(logOxygenRelSolar: number, alphaDex: number): { readonly inventory: Inventory; readonly ironDex: number; readonly sources: ReturnType<typeof sourcesFrom> } {
  const srcs = sourcesFrom(logOxygenRelSolar, alphaDex);
  const weights = mixture(srcs);
  const scale = (OXYGEN_MASS_PER_H_SOLAR * srcs.cc) / Math.max(1e-30, weights[elementIndex('O')]!);
  const raw = inventory(() => 0);
  for (const atom of Object.keys(atomicMassU) as Atom[]) {
    if (atom === 'H' || atom === 'He') continue;
    raw[atom] = atom === 'Li'
      ? (solarPerH('Li') * srcs.cc * atomicMassU.Li) / atomicMassU.H
      : weights[elementIndex(atom)]! * scale;
  }
  raw.rest = OTHER_ELEMENTS.reduce((sum, e) => sum + weights[elementIndex(e)]!, 0) * scale;
  const inv = fromMetalsPerH(raw);
  return { inventory: inv, ironDex: Math.log10(Math.max(1e-9, atomsPerH(inv, 'Fe') / solarPerH('Fe'))), sources: srcs };
}

function potentialAtPointKm2S2(laws: GalaxyLaws, rKpc: number, zKpc: number): number {
  const safeR = Math.max(1e-4, rKpc);
  return (
    laws.contractedHalo.potential(safeR, zKpc) +
    laws.potential.stars.potential(safeR, zKpc) +
    laws.potential.gas.potential(safeR, zKpc) +
    laws.potential.bulge.potential(Math.hypot(safeR, zKpc))
  );
}

export function circularSpeedAtKpc(laws: GalaxyLaws, rKpc: number): number {
  if (rKpc <= 1e-5) return 0;
  const v2 =
    laws.contractedHalo.circularSpeed(rKpc) ** 2 +
    laws.potential.stars.speedSquared(rKpc) +
    laws.potential.gas.speedSquared(rKpc) +
    laws.potential.bulge.circularSpeed(rKpc) ** 2;
  return Math.sqrt(Math.max(0, v2));
}

export function patternAt(laws: GalaxyLaws, deltaMyr: number): { readonly corotationKpc: number; readonly omegaPattern: number; readonly turnRad: number } {
  const corotationKpc = Math.max(1.2 * Math.max(0.25, laws.record.shape.discScaleKpc), laws.structure.rCorotation * laws.structure.units.kpcPerUnit);
  const omegaPattern = circularSpeedAtKpc(laws, corotationKpc) / corotationKpc;
  // source: rigid pattern rotation in the galaxy rest frame: azimuth in pattern frame shifts by +winding * Omega_p * dt
  return { corotationKpc, omegaPattern, turnRad: (laws.record.shape.winding * omegaPattern * deltaMyr) / MYR_PER_KPC_PER_KMS };
}

function meetingGridAt(laws: GalaxyLaws, moment: Moment): MeetingParcelGrid | null {
  if (!laws.meeting) return null;
  const elapsedRounded = Math.round(
    (seconds(moment - laws.record.referenceMoment) / (1e6 * YEAR_S)) * 2,
  ) / 2;
  const key = String(elapsedRounded);
  let grid = laws.meetingGrids.get(key);
  if (!grid) {
    if (laws.meetingGrids.size >= 6) {
      const oldest = laws.meetingGrids.keys().next().value;
      if (oldest !== undefined) laws.meetingGrids.delete(oldest);
    }
    grid = buildMeetingParcelGrid(laws.meeting, moment);
    laws.meetingGrids.set(key, grid);
  }
  return grid;
}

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

  // source: Orlando & Strong 2013 MNRAS 436 2127 & Beck 2015 A&ARv 24 4 — Milky Way at R0=8.2 kpc has B_reg=3 uG, B_rand=5 uG, scaling as Sigma_SFR^0.3
  const mwSfrSurf = 1.65 / (Math.PI * (2 * 2.6) ** 2);
  const galSfrSurf = Math.max(1e-5, laws.record.causes.sfrMsunPerYr) / (Math.PI * (2 * rdKpc) ** 2);
  const bScale = clamp((galSfrSurf / mwSfrSurf) ** 0.3, 0.12, 4.5);
  const rRegScale = Math.max(4, 5.5 * rdKpc);
  const rRandScale = Math.max(5, 8.5 * rdKpc);
  const regularMicroG =
    3.0 *
    bScale *
    Math.exp((8.2 * (rdKpc / 2.6) - rKpc) / rRegScale) *
    Math.exp(-Math.abs(heightAboveWarpKpc) / 1.4) *
    (1 + 0.35 * armRidge * laws.record.shape.armStrength);
  const randomMicroG =
    5.0 *
    bScale *
    Math.exp((8.2 * (rdKpc / 2.6) - rKpc) / rRandScale) *
    Math.exp(-Math.abs(heightAboveWarpKpc) / 3.6) *
    (1 + 0.45 * armRidge);
  const totalMicroG = Math.hypot(regularMicroG, randomMicroG);
  const pitchRad = (laws.record.shape.pitchDeg * Math.PI) / 180;
  const bAzimuth = spinSign * Math.cos(pitchRad);
  const bRadial = Math.sin(pitchRad) * winding;
  const bxMicroG = regularMicroG * (-bAzimuth * sinPhi + bRadial * cosPhi);
  const byMicroG = regularMicroG * (bAzimuth * cosPhi + bRadial * sinPhi);
  const bzMicroG = 0.08 * regularMicroG * Math.tanh(heightAboveWarpKpc / 0.8);
  // source: magnetic energy density B^2 / (8 pi) in CGS: (1 uG)^2 / (8 pi) = 3.9789e-14 erg/cm^3 = 0.024834 eV/cm^3
  const magEvCm3 = 0.024834 * totalMicroG * totalMicroG;

  const magneticField: MagneticFieldPlaceState = {
    vectorMicroG: [bxMicroG, byMicroG, bzMicroG],
    regularMicroG,
    randomMicroG,
    totalMicroG,
    energyDensityEvCm3: magEvCm3,
  };

  // source: Strong et al. 2010 ApJ 722 L58 & Bisschoff et al. 2019 ApJ 878 59 — CR diffusion halo H_CR=4 kpc, radial scale ~6 kpc at MW Rd=2.6 kpc
  const crGalScale = clamp((galSfrSurf / mwSfrSurf) ** 0.72, 0.02, 18);
  const r0Scaled = 8.2 * (rdKpc / 2.6);
  const rCrScale = Math.max(2.5, 2.3 * rdKpc);
  const radialCr = Math.exp((r0Scaled - Math.max(rKpc, 1.5 * rdKpc)) / rCrScale);
  const haloHeightCrKpc = Math.max(2.5, 4.0 * (rdKpc / 2.6) ** 0.5);
  const vertCr = Math.max(0.01, 1 - Math.min(0.99, Math.abs(heightAboveWarpKpc) / (1.35 * haloHeightCrKpc)));
  const fluxScaleSolar = crGalScale * radialCr * vertCr * (1 + 0.25 * armRidge);
  // source: Padovani, Galli & Glassgold 2009 A&A 501 619 primary H2 CR ionisation ~2e-16 s^-1 at Solar LIS, attenuated in dense cores
  const coreShield = 1 / (1 + (gas.molecularMsunPc3 / 8) ** 0.35);

  const cosmicRays: CosmicRayPlaceState = {
    fluxScaleSolar,
    energyDensityEvCm3: 0.96 * fluxScaleSolar,
    protonFlux1GevM2SSrGev: PROTON_1GEV_LIS * fluxScaleSolar,
    electronFlux1GevM2SSrGev: ELECTRON_1GEV_LIS * fluxScaleSolar,
    ionisationRatePerS: 2.1e-16 * fluxScaleSolar * coreShield,
  };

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

function computeStarsAtPlace(
  laws: GalaxyLaws,
  rKpc: number,
  zKpc: number,
  heightAboveWarpKpc: number,
  armRidge: number,
  unevenStarFactor: number,
  chem: { oxygenOh12: number; ironDex: number; alphaDex: number },
  deltaGyr: number,
): StarsPlaceState {
  const rd = Math.max(0.25, laws.record.shape.discScaleKpc);
  const hzOld = Math.max(0.12, laws.record.shape.discHeightKpc);
  const bulgeShareTotal = laws.record.causes.bulgeShare;
  const totalStellarMass = laws.record.causes.stellarMassMsun;
  const discMassTotal = totalStellarMass * (1 - bulgeShareTotal);
  const bulgeMassTotal = totalStellarMass * bulgeShareTotal;
  const sfrNow = laws.record.causes.sfrMsunPerYr * clamp(Math.exp(-deltaGyr / 6), 0.05, 3);

  const barBoost = 1 + 0.55 * laws.record.shape.barStrength * Math.exp(-((rKpc / Math.max(0.3, laws.record.shape.barLengthKpc)) ** 2));

  // source: vertical sech^2 profiles: young stars h_z ~ 45 pc, 10-100 Myr ~ 95 pc, 0.1-1 Gyr ~ 190 pc, >1 Gyr thin+thick disc ~ hzOld
  const sech2Profile = (zKpc: number, hKpc: number) => {
    const u = Math.min(25, Math.abs(zKpc) / hKpc);
    const ch = 0.5 * (Math.exp(u) + Math.exp(-u));
    return 1 / (2 * hKpc * 1000 * ch * ch);
  };

  const radialDiscSurface = (scaleKpc: number, totalMsun: number) =>
    (totalMsun / (2 * Math.PI * (scaleKpc * 1000) ** 2)) * Math.exp(-rKpc / scaleKpc);

  const massUnder10Total = sfrNow * 1e7;
  const mass10To100Total = sfrNow * 9e7 * 0.92;
  const mass100To1000Total = Math.min(0.25 * discMassTotal, sfrNow * 9e8 * 0.85);
  const massOver1GyrDiscTotal = Math.max(0, discMassTotal - massUnder10Total - mass10To100Total - mass100To1000Total);

  const armMod0 = 0.35 + 2.4 * armRidge * laws.record.shape.armStrength;
  const armMod1 = 0.55 + 1.35 * armRidge * laws.record.shape.armStrength;
  const armMod2 = 0.8 + 0.45 * armRidge * laws.record.shape.armStrength;
  const armMod3 = (0.9 + 0.22 * armRidge * laws.record.shape.armStrength) * unevenStarFactor * barBoost;

  const rho0 = radialDiscSurface(1.05 * rd, massUnder10Total) * sech2Profile(heightAboveWarpKpc, 0.048) * armMod0;
  const rho1 = radialDiscSurface(1.02 * rd, mass10To100Total) * sech2Profile(heightAboveWarpKpc, 0.095) * armMod1;
  const rho2 = radialDiscSurface(0.98 * rd, mass100To1000Total) * sech2Profile(heightAboveWarpKpc, Math.min(hzOld, 0.21)) * armMod2;
  const rho3Disc =
    radialDiscSurface(rd, 0.82 * massOver1GyrDiscTotal) * sech2Profile(heightAboveWarpKpc, hzOld) * armMod3 +
    radialDiscSurface(1.15 * rd, 0.18 * massOver1GyrDiscTotal) * sech2Profile(heightAboveWarpKpc, 2.4 * hzOld);

  // source: Hernquist 1990 ApJ 356 359 spheroid density M a / (2 pi r (r + a)^3) with axis flattening q
  const qBulge = Math.max(0.38, laws.record.shape.bulgeAxisRatio);
  const aBulgeKpc = Math.max(0.08, laws.record.shape.bulgeRadiusKpc / 1.8153);
  const mBulgeR = Math.max(0.03, Math.hypot(rKpc, zKpc / qBulge));
  const rhoBulge =
    ((bulgeMassTotal * aBulgeKpc) / (2 * Math.PI * qBulge * mBulgeR * (mBulgeR + aBulgeKpc) ** 3)) * 1e-9;

  // source: Bland-Hawthorn & Gerhard 2016 ARA&A 54 529 stellar halo ~1-2% of stellar mass with r^-3.2 power-law falloff
  const haloStarMass = 0.015 * totalStellarMass;
  const aHaloStarKpc = 2.8 * rd;
  const rHaloStar = Math.max(0.2, Math.hypot(rKpc, zKpc / 0.75));
  const rhoStellarHalo =
    ((haloStarMass * aHaloStarKpc) / (2 * Math.PI * 0.75 * rHaloStar * (rHaloStar + aHaloStarKpc) ** 3)) * 1e-9;

  const rho3 = rho3Disc + rhoBulge + rhoStellarHalo;

  const ml0 = Math.max(0.03, stellarML(6.6, chem.ironDex));
  const ml1 = Math.max(0.08, stellarML(7.55, chem.ironDex));
  const ml2 = Math.max(0.25, stellarML(8.55, chem.ironDex));
  const ml3 = Math.max(0.9, stellarML(Math.min(10.1, 9.75 + 0.25 * (rhoBulge / Math.max(1e-18, rho3))), chem.ironDex - 0.15));

  const under10Myr: StellarAgeBandState = {
    label: 'under-10-myr',
    massMsunPc3: rho0,
    lightLsunPc3: rho0 / ml0,
    logAgeYr: 6.6,
    ironDex: chem.ironDex,
    alphaDex: chem.alphaDex,
  };
  const from10To100Myr: StellarAgeBandState = {
    label: '10-to-100-myr',
    massMsunPc3: rho1,
    lightLsunPc3: rho1 / ml1,
    logAgeYr: 7.55,
    ironDex: chem.ironDex,
    alphaDex: chem.alphaDex,
  };
  const from100MyrTo1Gyr: StellarAgeBandState = {
    label: '100-myr-to-1-gyr',
    massMsunPc3: rho2,
    lightLsunPc3: rho2 / ml2,
    logAgeYr: 8.55,
    ironDex: chem.ironDex - 0.05,
    alphaDex: chem.alphaDex + 0.03,
  };
  const oldAgeGyr = clamp(laws.record.causes.meanStellarAgeGyr + deltaGyr, 1.2, 13.6);
  const oldIron = (rho3Disc * (chem.ironDex - 0.12) + rhoBulge * (chem.ironDex - 0.05) + rhoStellarHalo * -1.35) / Math.max(1e-18, rho3);
  const oldAlpha = (rho3Disc * (chem.alphaDex + 0.08) + rhoBulge * 0.25 + rhoStellarHalo * 0.35) / Math.max(1e-18, rho3);
  const over1Gyr: StellarAgeBandState = {
    label: 'over-1-gyr',
    massMsunPc3: rho3,
    lightLsunPc3: rho3 / ml3,
    logAgeYr: Math.log10(oldAgeGyr * 1e9),
    ironDex: oldIron,
    alphaDex: oldAlpha,
  };

  const totalMass = rho0 + rho1 + rho2 + rho3;
  const totalLight = under10Myr.lightLsunPc3 + from10To100Myr.lightLsunPc3 + from100MyrTo1Gyr.lightLsunPc3 + over1Gyr.lightLsunPc3;
  const safeTotal = Math.max(1e-20, totalMass);
  const meanAgeGyr =
    (rho0 * 0.004 + rho1 * 0.038 + rho2 * 0.42 + rho3 * oldAgeGyr) / safeTotal;
  const meanIronDex =
    (rho0 * under10Myr.ironDex + rho1 * from10To100Myr.ironDex + rho2 * from100MyrTo1Gyr.ironDex + rho3 * over1Gyr.ironDex) / safeTotal;
  const meanAlphaDex =
    (rho0 * under10Myr.alphaDex + rho1 * from10To100Myr.alphaDex + rho2 * from100MyrTo1Gyr.alphaDex + rho3 * over1Gyr.alphaDex) / safeTotal;

  // source: Kroupa 2001 MNRAS 322 231 mean stellar+remnant system mass ~0.5 Msun -> 2 stars/Msun (matching scene/crowd.ts)
  const numberPerPc3 = totalMass * 2;

  return {
    under10Myr,
    from10To100Myr,
    from100MyrTo1Gyr,
    over1Gyr,
    bulgeShareHere: rhoBulge / safeTotal,
    haloShareHere: rhoStellarHalo / safeTotal,
    massMsunPc3: totalMass,
    lightLsunPc3: totalLight,
    numberPerPc3,
    meanAgeGyr,
    meanIronDex,
    meanAlphaDex,
  };
}

export function gasLevelsMatterAt(
  laws: GalaxyLaws,
  pointKpc: Vec3Kpc,
  moment: Moment = laws.record.referenceMoment,
): Result<GasLevelsMatterVector, GalaxyLawsError> {
  const res = galaxyAt(laws, pointKpc, moment);
  if (!res.ok) return res;
  const s = res.value;
  const atomic = s.gas.atomicMsunPc3 * KG_M3_PER_MSUN_PC3;
  const molecular = s.gas.molecularMsunPc3 * KG_M3_PER_MSUN_PC3;
  const ionised = s.gas.ionisedMsunPc3 * KG_M3_PER_MSUN_PC3;
  const vsDust = s.dust.verySmallMsunPc3 * KG_M3_PER_MSUN_PC3;
  const sDust = s.dust.smallMsunPc3 * KG_M3_PER_MSUN_PC3;
  const lDust = s.dust.largeMsunPc3 * KG_M3_PER_MSUN_PC3;
  const total = atomic + molecular + ionised + vsDust + sDust + lDust;
  const metals = Math.min(total, (atomic + molecular + ionised) * s.elements.metalsMassShare + vsDust + sDust + lDust);
  return succeeded([atomic, molecular, ionised, vsDust, sDust, lDust, metals, total]);
}

export function starTreePopulationAt(
  laws: GalaxyLaws,
  pointKpc: Vec3Kpc,
  moment: Moment = laws.record.referenceMoment,
): Result<StarTreePlaceSample, GalaxyLawsError> {
  const res = galaxyAt(laws, pointKpc, moment);
  if (!res.ok) return res;
  const s = res.value;
  return succeeded({
    stellarMassMsunPc3: s.stars.massMsunPc3,
    lightLsunPc3: s.stars.lightLsunPc3,
    starsPerPc3: s.stars.numberPerPc3,
    meanAgeGyr: s.stars.meanAgeGyr,
    meanIronDex: s.stars.meanIronDex,
    meanAlphaDex: s.stars.meanAlphaDex,
    elements: s.elements.inventory,
    bands: [
      s.stars.under10Myr,
      s.stars.from10To100Myr,
      s.stars.from100MyrTo1Gyr,
      s.stars.over1Gyr,
    ],
  });
}
