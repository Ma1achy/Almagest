import { stellarPlace } from './stellar-place';
import { succeeded, type Result } from '../../../../../core/result';
import { type Moment } from '../../../../../universe/time/clock';
import { type Inventory } from '../../../../../universe/elements';
import { KG_M3_PER_MSUN_PC3, type GalaxyLawsError, type StellarAgeBandState, type Vec3Kpc } from '../types';
import { type GasLevelsMatterVector, type GalaxyLaws } from '../face';
import { galaxyAt } from '../place';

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
  const res = stellarPlace(laws, pointKpc, moment);
  if (!res.ok) return res;
  const s = res.value;
  return succeeded({
    stellarMassMsunPc3: s.stars.massMsunPc3,
    lightLsunPc3: s.stars.lightLsunPc3,
    starsPerPc3: s.stars.numberPerPc3,
    meanAgeGyr: s.stars.meanAgeGyr,
    meanIronDex: s.stars.meanIronDex,
    meanAlphaDex: s.stars.meanAlphaDex,
    elements: s.chem.inventory,
    bands: [
      s.stars.under10Myr,
      s.stars.from10To100Myr,
      s.stars.from100MyrTo1Gyr,
      s.stars.over1Gyr,
    ],
  });
}
