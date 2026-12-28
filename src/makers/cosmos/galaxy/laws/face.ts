import { ISM_OFFSET } from '../../../../core/physics/light/spectrum/abundances';
import { bellDraw, inSpace } from '../../../../core/random/chain';
import { MYR_PER_KPC_PER_KMS } from '../../../../core/physics/dynamics/units';
import type { Formation } from '../../../../universe/census/formation';
import type { Galaxy } from '../../../../universe/census/galaxy';
import type { Inventory } from '../../../../universe/elements';
import { alphaFePrior } from '../physics/abundances';
import { birthGas } from '../physics/birth-gas';
import { galaxyInput } from '../physics/galaxy-model';
import { oh12 } from '../physics/gas/light/metallicity';
import { concentration } from '../physics/halo';
import { ContractedHalo, GalaxyPotential } from '../physics/potential';
import { isComposed } from '../scene/galaxy-spec';
import { buildGalaxyStructureContext, type GalaxyStructureContext } from '../subsystems/galaxy-field';
import type { ProceduralGalaxyParams } from '../types';
import { openMeetingContext, type MeetingContext, type MeetingParcelGrid } from './structure/meetings';
import { proceduralParamsFromRecord } from './records';
import { type GalaxyLawRecord } from './types';
import { clamp, inventoryFrom } from './local/inventory';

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

export function buildLocalInventory(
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
