import { BoundedMap } from '../../../../../core/memory/cache';
import { byName, draw } from '../../../../../core/random/chain';
import { unhandled } from '../../../../../core/result';
import { seconds, steps, window, words, type Moment } from '../../../../../universe/time/clock';
import { BASALT, cool, crustOf, skinT, type Cooling } from '../../../../land/terrain/planet-lava/thermal';
import { datedShare } from '../../sources/travel';
import type { EmitterDrivers, TimeCourse } from './record';

export interface CourseState {
  readonly powerScale: number;
  readonly temperatureScale: number;
  readonly surfaceTemperatureK?: number;
  readonly crustThicknessM?: number;
  readonly crackShare?: number;
  readonly active: boolean;
}

const COOLING_CACHE = new BoundedMap<string, Cooling>(16);

export function coolingCurve(eruptK: number, solidusK: number, ambientK: number, transferWm2K: number): Cooling {
  const key = `${Math.round(eruptK)}:${Math.round(solidusK)}:${Math.round(ambientK)}:${Math.round(transferWm2K)}`;
  return COOLING_CACHE.getOrMake(key, () =>
    cool({ ...BASALT, erupt: eruptK, solidus: Math.min(solidusK, eruptK - 50) }, ambientK, transferWm2K),
  );
}

export function coolingSkinAt(
  ageS: number,
  eruptK = BASALT.erupt,
  solidusK = BASALT.solidus,
  ambientK = 295,
  transferWm2K = 50,
): { readonly temperatureK: number; readonly crustThicknessM: number } {
  if (!(ageS > 0)) return { temperatureK: eruptK, crustThicknessM: 0 };
  const curve = coolingCurve(eruptK, solidusK, ambientK, transferWm2K);
  return {
    temperatureK: skinT(curve, ageS),
    crustThicknessM: crustOf(curve, ageS),
  };
}

function strokeEnvelope(
  elapsedS: number,
  strokeCount: number,
  relativePower: number,
  key: number,
): number {
  // source: whole-weather lightning stroke train decay (makers/land/weather/sky/storms/lightning.ts flashLightAt).
  if (elapsedS < 0 || elapsedS > 1.2) return 0;
  let light = 0;
  let strokeAtS = 0;
  for (let k = 0; k < strokeCount; k++) {
    const r = draw(key, 'emit.stroke', k);
    const dt = elapsedS - strokeAtS;
    if (dt >= 0) {
      const amp = k === 0 ? 1 : 0.35 + 0.5 * r;
      light += relativePower * amp * (Math.exp(-dt / 0.0009) + 0.06 * Math.exp(-dt / 0.04));
    }
    strokeAtS += 0.03 + 0.06 * r;
  }
  return light;
}

export function evaluateCourse(
  course: TimeCourse | undefined,
  moment: Moment,
  seed = 1,
  drivers: EmitterDrivers = {},
): CourseState {
  if (!course || course.form === 'steady') {
    return { powerScale: 1, temperatureScale: 1, active: true };
  }

  switch (course.form) {
    case 'dated-window': {
      const share = datedShare(moment, course.dated);
      return { powerScale: share, temperatureScale: 1, active: share > 0 };
    }
    case 'cooling': {
      const ageS = drivers.ageS ?? seconds(moment - course.startMoment);
      if (ageS < 0) return { powerScale: 0, temperatureScale: 1, active: false };
      const solidusK = course.solidusK ?? Math.min(BASALT.solidus, course.eruptK - 180);
      const ambientK = drivers.ambientTemperatureK ?? course.ambientK;
      const effectiveAgeS = course.overturnPeriodS && course.overturnPeriodS > 0
        ? ageS % course.overturnPeriodS
        : ageS;
      const { temperatureK, crustThicknessM } = coolingSkinAt(
        Math.max(0.05, effectiveAgeS),
        course.eruptK,
        solidusK,
        ambientK,
        course.transferWm2K,
      );
      const initialCrack = 1 - Math.min(1, Math.max(0, course.crustShareAtStart ?? 0));
      // source: Exposed molten crack share shrinks as crust thickens and reopens during overturn cycles.
      const crustDamp = 1 / (1 + Math.max(0, crustThicknessM) / 0.04);
      const crackShare = Math.min(1, Math.max(0.005 * crustDamp, initialCrack * crustDamp));
      return {
        powerScale: 1,
        temperatureScale: 1,
        surfaceTemperatureK: temperatureK,
        crustThicknessM,
        crackShare,
        active: true,
      };
    }
    case 'flicker': {
      const spanTicks = steps(Math.max(0.02, course.periodS));
      const win = window(moment, spanTicks);
      const [lo0, hi0] = words(win.number);
      const [lo1, hi1] = words(win.number + 1n);
      const s0 = byName(seed ^ lo0 ^ hi0, 'part', 'flicker');
      const s1 = byName(seed ^ lo1 ^ hi1, 'part', 'flicker');
      const u0 = draw(s0, 'emit.flicker');
      const u1 = draw(s1, 'emit.flicker');
      const smooth = win.share * win.share * (3 - 2 * win.share);
      const noise = (u0 + (u1 - u0) * smooth) * 2 - 1;
      const windBoost = 1 + (course.windSensitivity ?? 0) * Math.max(0, drivers.windMS ?? 0) / 10;
      const amp = Math.min(0.85, Math.max(0, course.amplitude) * windBoost);
      const powerScale = Math.max(0.1, 1 + amp * noise);
      return { powerScale, temperatureScale: Math.pow(powerScale, 0.08), active: true };
    }
    case 'pulse-train': {
      const tempK = drivers.ambientTemperatureK ?? course.referenceTempK ?? 293;
      const q10 = course.temperatureQ10 ?? 1;
      const rateScale = q10 > 0 ? Math.pow(q10, (tempK - (course.referenceTempK ?? 293)) / 10) : 1;
      const periodS = Math.max(0.05, course.periodS / Math.max(0.1, rateScale));
      const phaseOffsetS = draw(seed, 'emit.phase') * periodS;
      const t = seconds(moment) + phaseOffsetS;
      const cyclePos = ((t % periodS) + periodS) % periodS;
      const pulses = Math.max(1, Math.round(course.pulsesPerBurst ?? 1));
      const gapS = course.burstGapS ?? course.pulseDurationS * 1.5;
      let env = course.baselineShare ?? 0;
      for (let i = 0; i < pulses; i++) {
        const dt = cyclePos - i * (course.pulseDurationS + gapS);
        if (dt >= 0) {
          if (dt <= course.pulseDurationS) {
            const rise = Math.sin((Math.PI * dt) / Math.max(1e-4, course.pulseDurationS));
            env = Math.max(env, rise);
          } else if (course.decayS > 0) {
            const tail = Math.exp(-(dt - course.pulseDurationS) / course.decayS);
            env = Math.max(env, 0.25 * tail);
          }
        }
      }
      return { powerScale: env, temperatureScale: 1, active: env > 1e-6 };
    }
    case 'strokes': {
      const elapsedS = seconds(moment - course.flashMoment);
      const env = strokeEnvelope(elapsedS, course.strokeCount, course.relativePower, course.key);
      return { powerScale: env, temperatureScale: 1, active: env > 1e-6 };
    }
    case 'composite': {
      let powerScale = 1;
      let temperatureScale = 1;
      let surfaceTemperatureK: number | undefined;
      let crustThicknessM: number | undefined;
      let crackShare: number | undefined;
      let active = true;
      for (const item of course.courses) {
        const sub = evaluateCourse(item, moment, seed, drivers);
        powerScale *= sub.powerScale;
        temperatureScale *= sub.temperatureScale;
        if (sub.surfaceTemperatureK !== undefined) surfaceTemperatureK = sub.surfaceTemperatureK;
        if (sub.crustThicknessM !== undefined) crustThicknessM = sub.crustThicknessM;
        if (sub.crackShare !== undefined) crackShare = sub.crackShare;
        active = active && sub.active;
      }
      return {
        powerScale,
        temperatureScale,
        ...(surfaceTemperatureK !== undefined && { surfaceTemperatureK }),
        ...(crustThicknessM !== undefined && { crustThicknessM }),
        ...(crackShare !== undefined && { crackShare }),
        active: active && powerScale > 0,
      };
    }
    default:
      return unhandled(course);
  }
}
