import { phase, rate, type Moment } from '../../../../universe/time/clock';
import { clamp, noise, sat, smooth } from '../../terrain-processes/noise';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { boilingWarmthK, freezingWarmthK, type LiquidRecord } from '../liquids';
import type { WildSeaZone } from '../depth';

export type SeaUninhabitableReason =
  | 'no-sea'
  | 'frozen'
  | 'boiled'
  | 'too-hot-for-molecules'
  | 'no-light-and-no-vents'
  | 'non-aqueous-without-imagined';

export type SeaHabitability =
  | { readonly habitable: true; readonly growsImagined: boolean }
  | { readonly habitable: false; readonly growsImagined: false; readonly reason: SeaUninhabitableReason };

// source: src/makers/life/alien-seas/rust/planet-ocean/src/alien/plan.rs Sea JSON contract for life-core/sea.ts
export interface GrownSeaConditions {
  readonly seed: number;
  readonly light: number;
  readonly best: number;
  readonly see: number;
  readonly depth: number;
  readonly clear: number;
  readonly bar: number;
  readonly T: number;
  readonly oxygen: number;
  readonly lime: number;
  readonly grown: number;
  readonly spring: number;
  readonly shelter: number;
  readonly roof: boolean;
}

export interface CrustSeamAtPlace {
  readonly heatWm2: number;
  readonly boundaryKind: 'none' | 'parting' | 'meeting' | 'sliding';
  readonly boundaryDistanceKm: number;
  readonly boundarySpeedMmYr: number;
  readonly ventDistanceKm?: number;
}

export interface VentReading {
  readonly active: boolean;
  readonly strength: number;
  readonly fluidWarmthK: number;
  readonly plumeWarmingK: number;
}

// source: daily vertical migration tracking isolume keep = 3e-6 at max swim speed 0.055 m/s, src/makers/life/alien-seas/rust/planet-ocean/src/alien/daily.rs
export function dailyClimbingLayerDepthM(
  dayS: number,
  lockedToStar: boolean,
  attenuationPerM: number,
  totalDepthM: number,
  iceThicknessM: number,
  at: Moment,
): number | null {
  if (lockedToStar || !(dayS > 60 && Number.isFinite(dayS)) || totalDepthM < 45 || iceThicknessM > 2.5 || attenuationPerM > 2) {
    return null;
  }
  const k = Math.max(attenuationPerM, 0.008);
  const topM = 10;
  const deepM = Math.min(totalDepthM - 4, 750);
  if (deepM <= topM + 5) return null;

  const keepShare = 3e-6;
  const paceMS = 0.055;
  const noonSin = 0.87;
  const hourNow = 24 * phase(at, rate(dayS));

  const lightAbove = (hour24: number): number => {
    const h = noonSin * Math.sin(((hour24 / 24) - 0.25) * 2 * Math.PI);
    const deg = Math.asin(clamp(h, -1, 1)) * 180 / Math.PI;
    return Math.max(1e-8, deg > 0 ? 1.6e-3 + 0.95 * h : 1.6e-3 * Math.pow(10, deg / 3.6));
  };
  const targetDepth = (hour24: number): number => clamp(Math.log(lightAbove(hour24) / keepShare) / k, topM, deepM);

  const dtHours = 1 / 12;
  const maxStepM = paceMS * (dayS / 24) * dtHours;
  const startHour = -24;
  const stepsCount = Math.floor((hourNow - startHour) / dtHours);
  let z = targetDepth(12);
  let prev = z;
  for (let i = 1; i <= stepsCount + 1; i++) {
    prev = z;
    const hWrapped = (((startHour + i * dtHours) % 24) + 24) % 24;
    const want = targetDepth(hWrapped);
    z += clamp(want - z, -maxStepM, maxStepM);
  }
  const frac = ((hourNow - startHour) / dtHours) - stepsCount;
  return prev + (z - prev) * frac;
}

export function ventAtCrustSeam(
  dir: Vector3,
  totalDepthM: number,
  queryDepthM: number,
  crust: CrustSeamAtPlace | undefined,
  sealed: boolean,
  seed: number,
): VentReading {
  if (sealed || totalDepthM < 15 || !crust) {
    return { active: false, strength: 0, fluidWarmthK: 0, plumeWarmingK: 0 };
  }
  let seamProximity = 0;
  let speedFactor = 0.4;
  const heatWm2 = crust.heatWm2;

  if (crust.boundaryKind === 'parting') {
    seamProximity = smooth(45, 4, crust.boundaryDistanceKm);
    speedFactor = clamp(crust.boundarySpeedMmYr / 45, 0.25, 2.5);
  } else if (crust.boundaryKind === 'meeting') {
    seamProximity = 0.55 * smooth(120, 35, Math.abs(crust.boundaryDistanceKm - 110));
    speedFactor = clamp(crust.boundarySpeedMmYr / 60, 0.2, 2.0);
  }
  if (crust.ventDistanceKm !== undefined) {
    seamProximity = Math.max(seamProximity, smooth(18, 1.5, crust.ventDistanceKm));
  }

  const ventPatch = 0.5 + 0.5 * noise(dir[0] * 180, dir[1] * 180, dir[2] * 180, seed + 1207);
  const rawStrength = seamProximity * speedFactor * smooth(0.45, 0.85, ventPatch) * clamp(3.0 * heatWm2 / 0.087, 0.2, 6.0);
  const strength = rawStrength * smooth(0.04, 0.14, rawStrength) * smooth(15, 35, totalDepthM);
  if (strength <= 0) {
    return { active: false, strength: 0, fluidWarmthK: 0, plumeWarmingK: 0 };
  }
  const heightAboveFloorM = Math.max(0, totalDepthM - queryDepthM);
  const fluidWarmthK = 350 + 270 * sat(strength / 3.0);
  const plumeWarmingK = 18 * sat(strength / 2.5) * Math.exp(-heightAboveFloorM / 45);
  return {
    active: strength >= 0.05,
    strength,
    fluidWarmthK,
    plumeWarmingK,
  };
}

// source: src/makers/life/alien-seas/rust/planet-ocean/src/alien/world.rs World::habitable & grows
export function seaHabitability(
  liquid: LiquidRecord,
  totalDepthM: number,
  surfaceWarmthK: number,
  surfacePressurePa: number,
  saltGKg: number,
  iceThicknessM: number,
  starFluxWm2: number,
  geothermalHeatWm2: number,
  sealedByHighPressureIce: boolean,
  imaginedLife: boolean,
): SeaHabitability {
  if (totalDepthM <= 0) return { habitable: false, growsImagined: false, reason: 'no-sea' };
  if (liquid.kind === 'lava') return { habitable: false, growsImagined: false, reason: 'too-hot-for-molecules' };
  if (liquid.kind === 'methane' && !imaginedLife) {
    return { habitable: false, growsImagined: false, reason: 'non-aqueous-without-imagined' };
  }
  const freezeK = freezingWarmthK(liquid, saltGKg);
  const boilK = boilingWarmthK(liquid, Math.max(surfacePressurePa, liquid.triplePressurePa));
  if (iceThicknessM <= 0 && surfaceWarmthK < freezeK - 0.5) {
    return { habitable: false, growsImagined: false, reason: 'frozen' };
  }
  if (surfacePressurePa >= liquid.triplePressurePa && surfaceWarmthK >= boilK) {
    return { habitable: false, growsImagined: false, reason: 'boiled' };
  }
  if (surfaceWarmthK > 395) return { habitable: false, growsImagined: false, reason: 'too-hot-for-molecules' };
  const enoughLight = iceThicknessM < 3.0 && starFluxWm2 > 5.0;
  const enoughVents = geothermalHeatWm2 > 0.02 && !sealedByHighPressureIce;
  if (!enoughLight && !enoughVents) {
    return { habitable: false, growsImagined: false, reason: 'no-light-and-no-vents' };
  }
  return { habitable: true, growsImagined: imaginedLife };
}

export function wildSeaZone(
  habitability: SeaHabitability,
  conditions: GrownSeaConditions,
  surfacePh: number,
  hasOxygen: boolean,
  hasBrinePool: boolean,
  climbingDepthM: number | null,
): WildSeaZone {
  if (!habitability.habitable) return 'none';
  if (conditions.roof && conditions.depth < 60) return 'ice';
  if (conditions.spring > 0.4 && conditions.clear < 50) return 'vents';
  if (hasBrinePool && conditions.clear < 25) return 'brine';
  if (surfacePh >= 9.2 && conditions.depth < 45) return 'soda';
  if (!hasOxygen && conditions.light > 1e-3 && conditions.depth < 45) return 'purple';
  if (conditions.depth < 3.5 && conditions.clear > 15) return 'skin';
  if (conditions.depth < 14 && conditions.clear < 14) return 'shallows';
  if (conditions.depth < 38 && conditions.clear < 25 && conditions.light > 0.02) return 'stalks';
  if (conditions.depth < 25 && conditions.clear >= 25 && conditions.shelter > 0.25) return 'rafts';
  if (climbingDepthM !== null && Math.abs(conditions.depth - climbingDepthM) < 45) return 'climb';
  if (conditions.light >= 1e-4) return conditions.clear < 35 ? 'twilight' : 'open';
  return 'dark';
}
