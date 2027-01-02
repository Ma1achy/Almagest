import { failed, succeeded } from '../../../../core/result';
import type { Answer, PlaceAsked, Spot } from '../../../../universe/address/faces';
import { placeKey, type PlaceParts } from '../../../../universe/address/place-key';
import { read, type Moment } from '../../../../universe/time/clock';
import type { BurialReach } from '../../../land/minerals/gives';
import { RESOURCE_SURVEY_LEVEL, surfaceCells } from '../fields';
import type { PlaceWeb } from '../web';
import type { Fuels } from './fuels';

interface GrowingLand {
  readonly landM2: number;
  readonly woodsM2: number;
  readonly rainM3Yr: number;
}

interface FuelRegion extends GrowingLand {
  readonly address: string;
  readonly areaM2: number;
  readonly buriedKgC: number;
  readonly fossilFuelKgC: number;
  readonly why: string;
  readonly recoverableFuel: Answer<FuelRecovery>;
}

interface FuelRecovery {
  readonly kilogramsC: number;
  readonly energyJ: number;
  readonly causes: readonly string[];
}

type BurialRecovery = (spot: Spot, buriedAt: Moment) => Answer<BurialReach>;

export interface FuelSurvey {
  readonly address: string;
  readonly moment: string;
  readonly regions: readonly FuelRegion[];
  readonly fossilFuelKgC: number;
  readonly buriedKgC: number;
  readonly woodShare: number;
  readonly rainMYr: number;
  readonly why: string;
  readonly fuelForPeopleJ: Answer<number>;
}

export function fuelCause(fossilFuelKgC: number, buriedKgC: number): string {
  return fossilFuelKgC > 0 ? 'Old life left buried carbon that survived long enough to mature'
    : buriedKgC > 0 ? 'Buried life has left peat or mud so far'
      : 'No organic burial survives in the surveyed habitats';
}

export function matureFuelKgC(fuel: Fuels, areaM2: number): number {
  return fuel.beds.reduce((sum, bed) => sum + (mature(bed) ? bed.kgCM2 * areaM2 : 0), 0);
}

const mature = ({ now }: Fuels['beds'][number]): boolean => now !== 'mud' && now !== 'peat';

export const fuelRecoveryGap = { kind: 'part-not-in-yet', what: 'recoverable fuel from mature buried carbon' } as const;

function fuelRecovery(fuel: Fuels, spot: Spot, areaM2: number, reach?: BurialRecovery): Answer<FuelRecovery> {
  let kilogramsC = 0, energyJ = 0;
  const causes: string[] = [];
  for (const bed of fuel.beds) {
    if (!mature(bed)) continue;
    if (!reach) return failed(fuelRecoveryGap);
    const date = read(bed.buriedAt);
    if (!date.ok) return failed({ kind: 'outside-law', law: 'fuel burial', says: date.error.message });
    const recovery = reach(spot, date.value);
    if (!recovery.ok) return recovery;
    const { recoverableShare, heatJPerKgC, why } = recovery.value;
    if (!(recoverableShare >= 0 && recoverableShare <= 1 && Number.isFinite(heatJPerKgC) && heatJPerKgC >= 0)) {
      return failed({ kind: 'outside-law', law: 'fuel recovery', says: 'Give a recovery share from 0 to 1 and nonnegative heat per kilogram of carbon' });
    }
    const bedKgC = bed.kgCM2 * areaM2 * recoverableShare;
    kilogramsC += bedKgC;
    energyJ += bedKgC * heatJPerKgC;
    causes.push(why);
  }
  return succeeded({ kilogramsC, energyJ, causes });
}

function worldFuelForPeople(regions: readonly FuelRegion[]): Answer<number> {
  let energyJ = 0;
  for (const { recoverableFuel } of regions) {
    if (!recoverableFuel.ok) return recoverableFuel;
    energyJ += recoverableFuel.value.energyJ;
  }
  return succeeded(energyJ);
}

function growingLand({ place, cover }: PlaceWeb, areaM2: number): GrowingLand {
  const landM2 = place.landShare * areaM2;
  return { landM2, woodsM2: cover.share * landM2, rainM3Yr: place.dry ? place.dry.rainMmYr / 1000 * landM2 : 0 };
}

function growingTotals(regions: readonly GrowingLand[]): Pick<FuelSurvey, 'woodShare' | 'rainMYr'> {
  let landM2 = 0, woodsM2 = 0, rainM3Yr = 0;
  for (const region of regions) {
    landM2 += region.landM2;
    woodsM2 += region.woodsM2;
    rainM3Yr += region.rainM3Yr;
  }
  return { woodShare: landM2 > 0 ? woodsM2 / landM2 : 0, rainMYr: landM2 > 0 ? rainM3Yr / landM2 : 0 };
}

export function surveyGrowingLand(radiusM: number, webAt: (spot: Spot) => Answer<PlaceWeb>): Answer<ReturnType<typeof growingTotals>> {
  const regions: GrowingLand[] = [];
  for (const { spot, areaM2 } of surfaceCells(radiusM, RESOURCE_SURVEY_LEVEL)) {
    const web = webAt(spot);
    if (!web.ok) return web;
    regions.push(growingLand(web.value, areaM2));
  }
  return succeeded(growingTotals(regions));
}

export function surveyFuel(
  asked: PlaceAsked, parts: PlaceParts, radiusM: number, webAt: (spot: Spot) => Answer<PlaceWeb>, fuelAt: (spot: Spot) => Answer<Fuels>,
  reach?: BurialRecovery,
): Answer<FuelSurvey> {
  const regions: FuelRegion[] = [];
  for (const { cell, spot, areaM2 } of surfaceCells(radiusM, RESOURCE_SURVEY_LEVEL)) {
    const web = webAt(spot);
    if (!web.ok) return web;
    const fuel = fuelAt(spot);
    if (!fuel.ok) return fuel;
    const fossilFuelKgC = matureFuelKgC(fuel.value, areaM2), buriedKgC = fuel.value.buriedKgCM2 * areaM2;
    regions.push({
      address: placeKey({ ...parts, ground: cell }), areaM2, ...growingLand(web.value, areaM2),
      buriedKgC, fossilFuelKgC,
      why: fuelCause(fossilFuelKgC, buriedKgC),
      recoverableFuel: fuelRecovery(fuel.value, spot, areaM2, reach),
    });
  }
  const total = (of: (region: FuelRegion) => number) => regions.reduce((sum, region) => sum + of(region), 0);
  const fossilFuelKgC = total(region => region.fossilFuelKgC);
  const buriedKgC = total(region => region.buriedKgC);
  return succeeded({
    address: asked.address, moment: String(asked.moment), regions, fossilFuelKgC, buriedKgC,
    ...growingTotals(regions),
    why: fuelCause(fossilFuelKgC, buriedKgC),
    fuelForPeopleJ: worldFuelForPeople(regions),
  });
}

// source: NIST Chemistry WebBook, standard enthalpy of formation of CO₂(g), 393.51 kJ/mol, divided by 12.011 g/mol of carbon.
const CARBON_COMBUSTION_JKG = 32.76e6;
export const carbonFuelEnergyJ = (fuelKgC: number): number => fuelKgC * CARBON_COMBUSTION_JKG;
