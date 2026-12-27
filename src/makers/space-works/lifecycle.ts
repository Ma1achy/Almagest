import type { Moment } from '../../universe/time/clock';
import { findMaterialById } from './design/materials';
import type { SpaceWorkRecord, WorkPart } from './design/parts';
import {
  FULL_TURN_RAD,
  SOLAR_LUMINOSITY_W,
  STEFAN_BOLTZMANN,
  clampRange,
  clampRatio,
  elapsedYearsBetweenMoments,
  momentAfterYears,
  type Kelvin,
  type Kilograms,
  type Metres,
  type Pascals,
  type RadiansPerSecond,
  type Ratio,
  type Watts,
  type Years,
} from './units';

export type WorkLifecycleStage =
  | 'not-yet-begun'
  | 'building'
  | 'kept'
  | 'depressurized'
  | 'derelict'
  | 'breaking-up'
  | 'fallen';

export interface WorkLifecycleSnapshot {
  readonly moment: Moment;
  readonly ageYears: Years;
  readonly stage: WorkLifecycleStage;
  readonly builtShare: Ratio;
  readonly intactShare: Ratio;
  readonly activeParts: readonly WorkPart[];
  readonly fragmentCount: number;
  readonly currentMassKg: Kilograms;
  readonly currentPressurePa: Pascals;
  readonly currentSpinOmegaRadS: RadiansPerSecond;
  readonly currentAltitudeM: Metres;
  readonly currentOrbitalRadiusM: Metres;
  readonly activePowerW: Watts;
  readonly activeHeatOutW: Watts;
  readonly passiveEquilibriumTempK: Kelvin;
  readonly decayLifetimeYears: Years;
  readonly why: string;
}

export interface WorkTimelineEvent {
  readonly moment: Moment;
  readonly offsetYears: Years;
  readonly stage: WorkLifecycleStage;
  readonly label: string;
  readonly reason: string;
  readonly builtShare: Ratio;
  readonly intactShare: Ratio;
  readonly altitudeM: Metres;
}

// source: King-Hele 1987 Satellite Orbits in an Atmosphere a round orbit falls as da/dt = -rho B n a^2 with B = Cd A / m and Cd = 2.2, so it lasts H / (rho B n a^2)
export function orbitalDecayLifetimeYears(work: SpaceWorkRecord): Years {
  const rho = work.placement.airDensityAtOrbitKgM3;
  const scaleH = work.placement.scaleHeightM;
  if (!(rho > 1e-19 && scaleH > 0)) return 1.0e10;
  const crossSectionM2 = Math.max(
    4,
    work.thermal.collectorAreaM2 * 0.45 + work.thermal.radiatorAreaM2 * 0.25 + work.boundingBoxM[0] * work.boundingBoxM[2] * 0.35,
  );
  const ballisticB = (2.2 * crossSectionM2) / Math.max(100, work.totalDryMassKg);
  const meanMotionRadS = FULL_TURN_RAD / Math.max(60, work.placement.periodS);
  const decaySeconds = scaleH / Math.max(1e-30, meanMotionRadS * work.placement.orbitalRadiusM ** 2 * ballisticB * rho);
  return Math.min(decaySeconds / 31557600, 1.0e10);
}

function passiveSolarTemperatureK(starFluxWm2: number): Kelvin {
  const effectiveFlux = Math.max(1, starFluxWm2 * 0.65);
  return clampRange(Math.pow(effectiveFlux / (4 * STEFAN_BOLTZMANN), 0.25), 35, 950);
}

// source: OURS, how long seals, cells, spin and joints last unkept; nobody has left a town in space so long
function workDurabilityScales(work: SpaceWorkRecord): {
  readonly sealHalfLifeYears: Years;
  readonly powerDecayYears: Years;
  readonly spinHalfLifeYears: Years;
  readonly breakupOnsetYears: Years;
} {
  const primaryMat = findMaterialById(work.parts[0]?.materialId ?? 'aluminium-alloy');
  const strengthFactor = primaryMat ? clampRange(Math.log10(primaryMat.workingStressPa / 1e7), 0.8, 4.2) : 1.2;
  const envHarshness = clampRange(work.thermal.starFluxWm2 / 1361, 0.25, 4.5);
  return {
    sealHalfLifeYears: (14 * strengthFactor) / Math.sqrt(envHarshness),
    powerDecayYears: 18 * strengthFactor,
    spinHalfLifeYears: 48000 * strengthFactor,
    breakupOnsetYears: (850 * strengthFactor * strengthFactor) / Math.sqrt(envHarshness),
  };
}

export function evaluateWorkLifecycleAt(
  work: SpaceWorkRecord,
  atMoment: Moment,
): WorkLifecycleSnapshot {
  const ageYears = elapsedYearsBetweenMoments(work.foundedMoment, atMoment);
  const decayLifetimeYears = orbitalDecayLifetimeYears(work);
  const passiveTempK = passiveSolarTemperatureK(
    work.thermal.starFluxWm2 > 0 ? work.thermal.starFluxWm2 : SOLAR_LUMINOSITY_W / (4 * Math.PI * 1.5e11 ** 2),
  );
  const hostBodyRadiusM = Math.max(0, work.placement.orbitalRadiusM - work.placement.altitudeM);

  if (ageYears < 0) {
    return {
      moment: atMoment,
      ageYears,
      stage: 'not-yet-begun',
      builtShare: 0,
      intactShare: 0,
      activeParts: [],
      fragmentCount: 0,
      currentMassKg: 0,
      currentPressurePa: 0,
      currentSpinOmegaRadS: 0,
      currentAltitudeM: work.placement.altitudeM,
      currentOrbitalRadiusM: work.placement.orbitalRadiusM,
      activePowerW: 0,
      activeHeatOutW: 0,
      passiveEquilibriumTempK: passiveTempK,
      decayLifetimeYears,
      why: `not yet founded (${Math.abs(ageYears).toFixed(1)} yr before first piece)`,
    };
  }

  const orderedParts = [...work.parts].sort((a, b) => a.addedAtYears - b.addedAtYears || a.installedOrder - b.installedOrder);

  if (ageYears < work.buildDurationYears) {
    const builtShare = clampRatio(ageYears / Math.max(1e-3, work.buildDurationYears));
    const installed = orderedParts.filter(p => p.addedAtYears <= ageYears + 1e-6);
    const activeParts = installed.length > 0 ? installed : orderedParts.slice(0, 1);
    let currentMassKg = 0;
    let powerW = 0;
    let heatW = 0;
    for (const part of activeParts) {
      currentMassKg += part.massKg;
      powerW += part.powerOutW;
      heatW += part.heatOutW;
    }
    const spinReady = activeParts.some(p => p.kind === 'spin-ring');
    return {
      moment: atMoment,
      ageYears,
      stage: 'building',
      builtShare,
      intactShare: 1,
      activeParts,
      fragmentCount: 1,
      currentMassKg: currentMassKg * (0.35 + 0.65 * builtShare),
      currentPressurePa: builtShare > 0.55 ? work.internalPressurePa : 0,
      currentSpinOmegaRadS: spinReady && work.spin ? work.spin.omegaRadS * builtShare : 0,
      currentAltitudeM: work.placement.altitudeM,
      currentOrbitalRadiusM: work.placement.orbitalRadiusM,
      activePowerW: powerW * builtShare,
      activeHeatOutW: heatW * builtShare,
      passiveEquilibriumTempK: passiveTempK,
      decayLifetimeYears,
      why: `under construction (${activeParts.length}/${work.parts.length} modules fitted, ${(builtShare * 100).toFixed(0)}% complete)`,
    };
  }

  const abandonedAt = work.abandonedAfterYears;
  if (abandonedAt === undefined || ageYears <= abandonedAt) {
    return {
      moment: atMoment,
      ageYears,
      stage: 'kept',
      builtShare: 1,
      intactShare: 1,
      activeParts: orderedParts,
      fragmentCount: 1,
      currentMassKg: work.totalWetMassKg,
      currentPressurePa: work.internalPressurePa,
      currentSpinOmegaRadS: work.spin?.omegaRadS ?? 0,
      currentAltitudeM: work.placement.altitudeM,
      currentOrbitalRadiusM: work.placement.orbitalRadiusM,
      activePowerW: work.powerGeneratedW,
      activeHeatOutW: work.heatOutW,
      passiveEquilibriumTempK: passiveTempK,
      decayLifetimeYears,
      why: `kept in service (${ageYears.toFixed(1)} yr since founding, station-keeping and seals maintained)`,
    };
  }

  const yearsSinceLeft = ageYears - abandonedAt;
  if (yearsSinceLeft >= decayLifetimeYears) {
    return {
      moment: atMoment,
      ageYears,
      stage: 'fallen',
      builtShare: 1,
      intactShare: 0,
      activeParts: [],
      fragmentCount: 0,
      currentMassKg: 0,
      currentPressurePa: 0,
      currentSpinOmegaRadS: 0,
      currentAltitudeM: 0,
      currentOrbitalRadiusM: hostBodyRadiusM,
      activePowerW: 0,
      activeHeatOutW: 0,
      passiveEquilibriumTempK: passiveTempK,
      decayLifetimeYears,
      why: `orbit decayed into atmosphere ${yearsSinceLeft.toFixed(1)} yr after abandonment (lifetime ${decayLifetimeYears.toFixed(1)} yr)`,
    };
  }

  const scaleH = Math.max(1000, work.placement.scaleHeightM);
  const altitudeDropM =
    decayLifetimeYears < 1e9
      ? -scaleH * Math.log(Math.max(1e-6, 1 - yearsSinceLeft / decayLifetimeYears))
      : 0;
  const currentAltitudeM = Math.max(1000, work.placement.altitudeM - altitudeDropM);
  const currentOrbitalRadiusM = hostBodyRadiusM + currentAltitudeM;

  const scales = workDurabilityScales(work);
  const pressurePa =
    work.internalPressurePa > 0
      ? work.internalPressurePa * Math.exp((-Math.LN2 * yearsSinceLeft) / scales.sealHalfLifeYears)
      : 0;
  const powerFactor = Math.exp(-yearsSinceLeft / scales.powerDecayYears);
  const spinOmega =
    work.spin !== undefined
      ? work.spin.omegaRadS * Math.exp((-Math.LN2 * yearsSinceLeft) / scales.spinHalfLifeYears)
      : 0;

  if (yearsSinceLeft >= scales.breakupOnsetYears) {
    const breakupRatio = yearsSinceLeft / scales.breakupOnsetYears;
    const intactShare = clampRange(Math.exp(-0.35 * (breakupRatio - 1)), 0.08, 0.92);
    const keepCount = Math.max(1, Math.round(orderedParts.length * intactShare));
    const surviving = orderedParts.filter(p => p.kind === 'truss' || p.kind === 'spin-ring' || p.kind === 'hull' || p.kind === 'shield').slice(0, keepCount);
    const activeParts = surviving.length > 0 ? surviving : orderedParts.slice(0, keepCount);
    let massLeftKg = 0;
    for (const part of activeParts) massLeftKg += part.massKg;
    const fragmentCount = 2 + Math.min(24, Math.floor(2.5 * Math.log1p(breakupRatio)));
    return {
      moment: atMoment,
      ageYears,
      stage: 'breaking-up',
      builtShare: 1,
      intactShare,
      activeParts,
      fragmentCount,
      currentMassKg: massLeftKg * intactShare,
      currentPressurePa: 0,
      currentSpinOmegaRadS: spinOmega * intactShare,
      currentAltitudeM,
      currentOrbitalRadiusM,
      activePowerW: 0,
      activeHeatOutW: 0,
      passiveEquilibriumTempK: passiveTempK,
      decayLifetimeYears,
      why: `thermal swings and dust hits parted joints after ${Math.round(yearsSinceLeft)} yr unkept (${fragmentCount} drifting fragments)`,
    };
  }

  if (powerFactor < 0.05) {
    return {
      moment: atMoment,
      ageYears,
      stage: 'derelict',
      builtShare: 1,
      intactShare: 0.96,
      activeParts: orderedParts,
      fragmentCount: 1,
      currentMassKg: work.totalDryMassKg,
      currentPressurePa: pressurePa < 50 ? 0 : pressurePa,
      currentSpinOmegaRadS: spinOmega,
      currentAltitudeM,
      currentOrbitalRadiusM,
      activePowerW: 0,
      activeHeatOutW: 0,
      passiveEquilibriumTempK: passiveTempK,
      decayLifetimeYears,
      why: work.spin
        ? `cold derelict ${Math.round(yearsSinceLeft)} yr after abandonment; spin still holds at ${((spinOmega * 60) / FULL_TURN_RAD).toFixed(2)} rpm`
        : `cold silent derelict ${Math.round(yearsSinceLeft)} yr after abandonment at ${Math.round(passiveTempK)} K`,
    };
  }

  return {
    moment: atMoment,
    ageYears,
    stage: 'depressurized',
    builtShare: 1,
    intactShare: 0.99,
    activeParts: orderedParts,
    fragmentCount: 1,
    currentMassKg: work.totalDryMassKg,
    currentPressurePa: pressurePa,
    currentSpinOmegaRadS: spinOmega,
    currentAltitudeM,
    currentOrbitalRadiusM,
    activePowerW: work.powerGeneratedW * powerFactor,
    activeHeatOutW: work.heatOutW * powerFactor,
    passiveEquilibriumTempK: passiveTempK,
    decayLifetimeYears,
    why: `left ${yearsSinceLeft.toFixed(1)} yr ago; seals leaking (${Math.round(pressurePa / 1000)} kPa left) and reserve power fading`,
  };
}

export function workTimeline(work: SpaceWorkRecord): readonly WorkTimelineEvent[] {
  const events: WorkTimelineEvent[] = [];
  const orderedParts = [...work.parts].sort((a, b) => a.addedAtYears - b.addedAtYears || a.installedOrder - b.installedOrder);

  events.push({
    moment: work.foundedMoment,
    offsetYears: 0,
    stage: 'building',
    label: 'First piece laid',
    reason: `spine frame placed in ${work.placement.orbitUse} orbit around ${work.placement.hostBodyId}`,
    builtShare: 0.05,
    intactShare: 1,
    altitudeM: work.placement.altitudeM,
  });

  for (const part of orderedParts) {
    if (part.addedAtYears > 0.01 && part.addedAtYears < work.buildDurationYears) {
      const m = momentAfterYears(work.foundedMoment, part.addedAtYears);
      events.push({
        moment: m,
        offsetYears: part.addedAtYears,
        stage: 'building',
        label: `Added ${part.label}`,
        reason: part.reason,
        builtShare: clampRatio(part.addedAtYears / Math.max(0.01, work.buildDurationYears)),
        intactShare: 1,
        altitudeM: work.placement.altitudeM,
      });
    }
  }

  const completedMoment = momentAfterYears(work.foundedMoment, work.buildDurationYears);
  events.push({
    moment: completedMoment,
    offsetYears: work.buildDurationYears,
    stage: 'kept',
    label: 'Commissioned whole',
    reason: `all ${work.parts.length} parts balanced at ${Math.round(work.powerGeneratedW / 1000)} kW`,
    builtShare: 1,
    intactShare: 1,
    altitudeM: work.placement.altitudeM,
  });

  const unkeptStartYears = work.abandonedAfterYears ?? work.buildDurationYears + work.designLifeYears * 4;
  const hipotheticWork: SpaceWorkRecord =
    work.abandonedAfterYears !== undefined
      ? work
      : { ...work, keptByPeople: false, abandonedAfterYears: unkeptStartYears };

  const scales = workDurabilityScales(hipotheticWork);
  const decayYears = orbitalDecayLifetimeYears(hipotheticWork);
  const postOffsets = [
    { deltaYr: 0.01, title: work.abandonedAfterYears !== undefined ? 'Left unkept' : 'If left unkept after service' },
    { deltaYr: scales.sealHalfLifeYears * 2.5, title: 'Seals lose pressure' },
    { deltaYr: scales.powerDecayYears * 3.2, title: 'Radiators go cold' },
    { deltaYr: scales.breakupOnsetYears * 1.15, title: 'Joints part into drifting wreck' },
  ];

  for (const step of postOffsets) {
    if (step.deltaYr >= decayYears) continue;
    const totalYr = unkeptStartYears + step.deltaYr;
    const m = momentAfterYears(work.foundedMoment, totalYr);
    const snap = evaluateWorkLifecycleAt(hipotheticWork, m);
    events.push({
      moment: m,
      offsetYears: totalYr,
      stage: snap.stage,
      label: step.title,
      reason: snap.why,
      builtShare: snap.builtShare,
      intactShare: snap.intactShare,
      altitudeM: snap.currentAltitudeM,
    });
  }

  if (decayYears < 1e8) {
    const fallYr = unkeptStartYears + decayYears + 0.01;
    const m = momentAfterYears(work.foundedMoment, fallYr);
    const snap = evaluateWorkLifecycleAt(hipotheticWork, m);
    events.push({
      moment: m,
      offsetYears: fallYr,
      stage: 'fallen',
      label: 'Orbital fall',
      reason: snap.why,
      builtShare: 1,
      intactShare: 0,
      altitudeM: 0,
    });
  } else {
    const ruinYr = unkeptStartYears + Math.max(1e6, scales.breakupOnsetYears * 4);
    const m = momentAfterYears(work.foundedMoment, ruinYr);
    const snap = evaluateWorkLifecycleAt(hipotheticWork, m);
    events.push({
      moment: m,
      offsetYears: ruinYr,
      stage: snap.stage,
      label: 'Million-year vacuum ruin',
      reason: snap.why,
      builtShare: snap.builtShare,
      intactShare: snap.intactShare,
      altitudeM: snap.currentAltitudeM,
    });
  }

  return events.sort((a, b) => a.offsetYears - b.offsetYears);
}
