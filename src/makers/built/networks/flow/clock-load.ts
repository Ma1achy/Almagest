import { clamp } from '../../../../core/math/vec';
import { phase, rate, YEAR_S } from '../../../../universe/time/clock';
import type { PeopleBaseRecord } from '../../settlements/records';
import type { Moment, Ratio, UnitDir3 } from '../../settlements/units';
import type { NetKindRecord } from '../types';

// source: Earth mean solar day 86400 s; principal lunar semidiurnal M2 tide period 44714 s (12.4206 h).
const DEFAULT_DAY_PERIOD_S = 86400;
const DEFAULT_TIDE_PERIOD_S = 44714;

export interface ClockCycleEnvironment {
  readonly moment: Moment;
  readonly centreDir: UnitDir3;
  readonly dayPeriodS?: number;
  readonly yearPeriodS?: number;
  readonly tidePeriodS?: number;
  readonly people?: PeopleBaseRecord;
}

export interface NetClockLoad {
  readonly dayPhase: Ratio;
  readonly tidePhase: Ratio;
  readonly yearPhase: Ratio;
  readonly localHour: number;
  readonly isNight: boolean;
  readonly solarSupplyFactor: Ratio;
  readonly tideSupplyFactor: number;
  readonly demandMultiplier: number;
  readonly harvestMultiplier: number;
  readonly winterMultiplier: number;
}

export function evaluateNetClockLoad(
  kindRecord: NetKindRecord,
  env: ClockCycleEnvironment,
): NetClockLoad {
  const dayS = Math.max(60, env.dayPeriodS ?? DEFAULT_DAY_PERIOD_S);
  const yearS = Math.max(dayS * 2, env.yearPeriodS ?? YEAR_S);
  const tideS = Math.max(300, env.tidePeriodS ?? DEFAULT_TIDE_PERIOD_S);

  const longitudeTurn = Math.atan2(env.centreDir[1], env.centreDir[0]) / (2 * Math.PI);
  const rawDay = (phase(env.moment, rate(dayS)) + longitudeTurn + 1) % 1;
  const localHour = rawDay * 24;

  const hemisphereOffset = env.centreDir[2] >= 0 ? 0 : 0.5;
  const yearPhase = (phase(env.moment, rate(yearS)) + hemisphereOffset) % 1;
  const tidePhase = (phase(env.moment, rate(tideS)) + longitudeTurn * 2 + 2) % 1;

  const sunElevationWave = Math.sin((rawDay - 0.25) * 2 * Math.PI);
  const isNight = sunElevationWave < 0;
  const solarSupplyFactor = clamp(Math.max(0, sunElevationWave) * 1.15, 0, 1);

  const sightless = env.people !== undefined && env.people.senses.sight <= 0.01;
  const eveningBell = Math.exp(-(((localHour - 19.5) / 2.6) ** 2)) + 0.45 * Math.exp(-(((localHour - 7.5) / 2.0) ** 2));
  const nightSleepDip = Math.exp(-(((localHour - 2.5) / 2.8) ** 2));

  const effectiveEveningPeak =
    sightless && (kindRecord.id === 'power' || kindRecord.id === 'light')
      ? 1.04
      : kindRecord.eveningPeakFactor;

  const diurnalFactor = Math.max(
    0.35,
    1 + (effectiveEveningPeak - 1) * eveningBell - 0.28 * nightSleepDip,
  );

  // source: northern/local autumn harvest peak around 0.68 of tropical year, mid-winter around 0.0 / 1.0.
  const harvestWave = Math.exp(-(((yearPhase - 0.68) / 0.14) ** 2));
  const winterDist = Math.min(yearPhase, 1 - yearPhase);
  const winterWave = Math.exp(-((winterDist / 0.16) ** 2));

  const harvestMultiplier = 1 + (kindRecord.harvestPeakFactor - 1) * harvestWave;
  const winterMultiplier = 1 + (kindRecord.winterPeakFactor - 1) * winterWave;

  const tideWave = Math.cos(tidePhase * 2 * Math.PI);
  const tideSupplyFactor = Math.max(0.25, 1 + kindRecord.tideSensitivity * tideWave);

  const demandMultiplier = Math.max(0.2, diurnalFactor * harvestMultiplier * winterMultiplier);

  return {
    dayPhase: rawDay,
    tidePhase,
    yearPhase,
    localHour,
    isNight,
    solarSupplyFactor,
    tideSupplyFactor,
    demandMultiplier,
    harvestMultiplier,
    winterMultiplier,
  };
}
