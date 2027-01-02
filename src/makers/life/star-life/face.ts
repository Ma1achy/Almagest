import { succeeded, type Result } from '../../../core/result';
import { phase, rate, type Moment } from '../../../universe/time/clock';
import { ASTROPHAGE_CELL, PHYSICS, hungerFloatHeightRadii } from './constants';
import { lineIntensityWSr, transmittedAtWavelength, warmthRadiance } from './cell/light';
import { coverAtPlace, energyBudgetOf, seenCoverFromDirection, type StarLifeEnergyBudget } from './growth/cover';
import { DEFAULT_HUNTER_LETHAL_N2_BAR, atmosphericCarbonKg, evaluateHostSuitability, lawsWithDose, ruleStarOf, type HostSuitability, type StarHost } from './spread/host';
import { infection } from './spread/infection';
import type { Phase, Stage } from './rules';
import { spreadToStarAt, type SpreadArrival, type SpreadFault, type StarSpreadAsk } from './growth/spread';
import type { Vec3 } from './growth/surface-noise';
import type { Origin } from '../../../universe/web/origins';

export interface StarLifeOriginInfo { readonly originSeed: number; readonly fromStarSeed: number | null; readonly stepsFromOrigin: number; readonly isHomeBalance: boolean }
export interface StarLifeSourceWorldInfo { readonly index: number; readonly id: string; readonly orbitAu: number; readonly atmosphericCarbonKg: number }
export interface StarLifeHunterInfo { readonly present: boolean; readonly visited: boolean; readonly deckNitrogenBar: number; readonly survivalShare: number; readonly cause: Phase['cause'] }
export interface StarLifeArcSummary {
  readonly outboundCellsPerS: number;
  readonly inboundCellsPerS: number;
  readonly flightDurationS: number;
  readonly flightBackS: number;
  readonly fullnessOut: number;
  readonly fullnessBack: number;
  readonly petrovaPowerOutW: number;
  readonly petrovaPowerBackW: number;
  readonly petrovaWavelengthM: number;
  readonly shellTemperatureK: number;
  readonly driveAccelerationMps2: number;
}

export interface StarLifeFace {
  readonly stage: Stage;
  readonly coverMean: number;
  readonly orbitalPlaneCover: number;
  readonly polarCover: number;
  readonly rotationTurn01: number;
  readonly ageYears: number;
  readonly origin: StarLifeOriginInfo | null;
  readonly sourceWorld: StarLifeSourceWorldInfo | null;
  readonly hunter: StarLifeHunterInfo;
  readonly ancestors: { readonly present: boolean; readonly kinds: readonly string[] };
  readonly arc: StarLifeArcSummary;
  readonly lightShareLost: number;
  readonly dimmedLuminosityW: number;
  readonly energy: StarLifeEnergyBudget;
  readonly suitability: HostSuitability;
  coverAt(directionOnStar: Vec3): number;
  seenCoverFrom(observerDirection: Vec3): number;
  hungerHeightRadii(fullness01: number): number;
  transmittedLight(incidentFlux: number, wavelengthUm: number, observerDirection?: Vec3): number;
  warmthLight(wavelengthUm: number, observerDirection?: Vec3): number;
  lineLightWSr(fromDriveFaceCosine: number): number;
}

// source: STAR-LIFE.md part 3: loose plasma, helices, splitting, part shells, within one to three thousand million years; the years between are ours
const ANCESTORS_BY_AGE: readonly (readonly [leastAgeGyr: number, id: string])[] = [[1.0, 'loose-whirl'], [1.4, 'wound-helix'], [1.9, 'splitting-helix'], [2.5, 'soot-caged-helix']];

export function assembleStarLifeFace({ host, suitability, arrival, moment, lethalNitrogenBar = DEFAULT_HUNTER_LETHAL_N2_BAR }: {
  readonly host: StarHost;
  readonly suitability: HostSuitability;
  readonly arrival: SpreadArrival | undefined;
  readonly moment: Moment;
  readonly lethalNitrogenBar?: number;
}): StarLifeFace {
  const life = suitability.imaginedEnabled ? arrival : undefined, course = life?.course ?? null;
  const now = infection(ruleStarOf(host), course, life?.year ?? 0, lawsWithDose(lethalNitrogenBar));
  const kinds = suitability.imaginedEnabled && suitability.canHoldNakedAncestors ? ANCESTORS_BY_AGE.filter(([least]) => host.ageGyr >= least).map(([, id]) => id) : [];
  const turn = host.rotationPeriodS > 0 ? phase(moment, rate(host.rotationPeriodS)) : 0, pattern = ((course?.seed ?? 0) ^ host.starSeed) >>> 0;
  const seen = (from: Vec3) => seenCoverFromDirection(from, now.cover, turn, pattern), source = suitability.quarryWorld;
  return {
    stage: now.stage, coverMean: now.cover, orbitalPlaneCover: seen([1, 0, 0]), polarCover: seen([0, 0, 1]), rotationTurn01: turn, ageYears: now.age,
    origin: course && { originSeed: course.line, fromStarSeed: course.steps ? course.from : null, stepsFromOrigin: course.steps, isHomeBalance: course.home },
    sourceWorld: course && source ? { index: suitability.quarryWorldIndex, id: source.id, orbitAu: source.orbitAu, atmosphericCarbonKg: atmosphericCarbonKg(source) } : null,
    hunter: { present: now.predator, visited: course !== null && life !== undefined && (course.home || life.year >= course.visit), deckNitrogenBar: suitability.deckNitrogenBar, survivalShare: suitability.hunterSurvivalShare, cause: now.cause },
    ancestors: { present: kinds.length > 0, kinds },
    arc: {
      outboundCellsPerS: now.arc.out, inboundCellsPerS: now.arc.back, flightDurationS: now.arc.flight, flightBackS: now.arc.flightBack, fullnessOut: now.arc.fullOut, fullnessBack: now.arc.fullBack, petrovaPowerOutW: now.arc.powerOut, petrovaPowerBackW: now.arc.powerBack,
      petrovaWavelengthM: PHYSICS.petrovaWavelengthM, shellTemperatureK: ASTROPHAGE_CELL.shellTemperatureK, driveAccelerationMps2: now.arc.push,
    },
    lightShareLost: now.cover, dimmedLuminosityW: host.luminosityW * (1 - now.cover), energy: energyBudgetOf(host.luminosityW, host.radiusM, now.cover, now.arc.powerOut + now.arc.powerBack), suitability,
    coverAt: dir => coverAtPlace(dir, now.cover, turn, pattern),
    seenCoverFrom: seen,
    hungerHeightRadii: fullness01 => hungerFloatHeightRadii(host, fullness01, ASTROPHAGE_CELL),
    transmittedLight: (flux, wavelengthUm, from) => transmittedAtWavelength(flux, wavelengthUm, from ? seen(from) : now.cover),
    warmthLight: (wavelengthUm, from) => warmthRadiance(wavelengthUm, from ? seen(from) : now.cover),
    lineLightWSr: cosine => lineIntensityWSr(now.arc.powerOut + now.arc.powerBack, cosine),
  };
}

export function starLifeFaceAt(ask: StarSpreadAsk, origins?: readonly Origin[]): Result<StarLifeFace, SpreadFault> {
  const lethalNitrogenBar = ask.lethalNitrogenBar ?? DEFAULT_HUNTER_LETHAL_N2_BAR, arrival = spreadToStarAt({ ...ask, lethalNitrogenBar }, origins);
  if (!arrival.ok) return arrival;
  return succeeded(assembleStarLifeFace({ host: ask.host, suitability: evaluateHostSuitability(ask.host, ask.how, lethalNitrogenBar), arrival: arrival.value, moment: ask.moment, lethalNitrogenBar }));
}
