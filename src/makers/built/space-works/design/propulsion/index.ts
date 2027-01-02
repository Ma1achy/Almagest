import { jetPowerW, reflectedPowerW, sailPressurePa } from '../../../kit/power';
import { faceFluxWm2, radiatorAreaM2 } from '../../../../../core/physics/light/panels';
import { failed, succeeded, type Result } from '../../../../../core/result';
import type { SpaceWorkFault } from '../../faults';
import type { DriveKind, DriveSpec } from './drives';
import {
  LIGHT_SPEED_MS,
  STANDARD_GRAVITY_MS2,
  clampRange,
  type CubicMetres,
  type Kelvin,
  type Kilograms,
  type MetersPerSecond,
  type Newtons,
  type Seconds,
  type SquareMetres,
  type Watts,
} from '../../units';

// source: Kopp & Lean 2011, sunlight at Earth
export const SUNLIGHT_WM2 = 1361;

// source: existing space-works drive-part estimates for hull fabrication and radiator areal mass.
export const rocketFittings = (techLevel: number) => ({
  hullTechFactor: clampRange(1.25 - 0.55 * techLevel, 0.55, 1.25),
  radiatorKgPerM2: 7.5,
});

export interface RocketTaskAsk {
  readonly payloadKg: Kilograms;
  readonly deltaVMs: MetersPerSecond;
  readonly burnDurationS: Seconds;
  readonly surfaceGravityMs2: number;
  readonly surfaceLaunch: boolean;
  readonly sinkTempK: Kelvin;
  readonly hullTechFactor: number;
  readonly radiatorKgPerM2: number;
  readonly stages: number;
  readonly starFluxWm2?: number;
}

export interface SolvedRocketBudget {
  readonly driveId: DriveKind;
  readonly stages: number;
  readonly payloadKg: Kilograms;
  readonly dryMassKg: Kilograms;
  readonly propellantMassKg: Kilograms;
  readonly startMassKg: Kilograms;
  readonly massRatio: number;
  readonly tankVolumeM3: CubicMetres;
  readonly engineMassKg: Kilograms;
  readonly tankMassKg: Kilograms;
  readonly thrustN: Newtons;
  readonly exhaustVelocityMs: MetersPerSecond;
  readonly deliveredMomentumNs: number;
  readonly jetPowerW: Watts;
  readonly wasteHeatW: Watts;
  readonly radiatorAreaM2: SquareMetres;
  readonly radiatorTempK: Kelvin;
}

// source: Tsiolkovsky 1903 rocket equation deltaV = ve * ln(m0 / mdry) and Stefan-Boltzmann radiator sizing
export function solveRocketBudget(
  drive: DriveSpec,
  ask: RocketTaskAsk,
  allowImagined: boolean,
): Result<SolvedRocketBudget, SpaceWorkFault> {
  if (drive.imagined && !allowImagined) {
    return failed({
      kind: 'imagined-disabled',
      id: drive.id,
      brokenRule: drive.brokenRule ?? 'imagined drive',
    });
  }
  if (ask.deltaVMs < 0 || !Number.isFinite(ask.deltaVMs)) {
    return failed({ kind: 'invalid-parameter', name: 'deltaVMs', value: ask.deltaVMs });
  }
  if (ask.payloadKg <= 0 || !Number.isFinite(ask.payloadKg)) {
    return failed({ kind: 'invalid-parameter', name: 'payloadKg', value: ask.payloadKg });
  }
  if (!(Number.isFinite(ask.burnDurationS) && ask.burnDurationS > 0)) {
    return failed({ kind: 'invalid-parameter', name: 'burnDurationS', value: ask.burnDurationS });
  }
  const exhaustMs = ask.surfaceLaunch && drive.seaExhaustMs > 0
    ? 0.35 * drive.seaExhaustMs + 0.65 * drive.vacExhaustMs
    : drive.vacExhaustMs;
  if (exhaustMs <= 0) {
    return failed({
      kind: 'cannot-close-rocket',
      deltaVMs: ask.deltaVMs,
      exhaustVelocityMs: 0,
      massRatio: Infinity,
    });
  }

  const radiatorK = Math.max(drive.radiatorTempK, ask.sinkTempK + 45);
  const oneFaceFluxWm2 = faceFluxWm2(radiatorK, ask.sinkTempK);
  if (oneFaceFluxWm2 <= 0) {
    return failed({ kind: 'sink-too-warm', radiatorK, sinkK: ask.sinkTempK });
  }

  const burnS = ask.burnDurationS;
  if (drive.propellantless) {
    const accelMs2 = ask.deltaVMs / burnS;
    const push = Math.max(accelMs2, ask.surfaceLaunch ? 1.3 * ask.surfaceGravityMs2 : 1e-5);
    // source: McInnes 1999, Solar Sailing: 2 F / c on a mirror that sends back 0.9 of the light; a film of 4 g/m2 with its booms
    const ownPush = drive.film
      ? sailPressurePa(ask.starFluxWm2 ?? SUNLIGHT_WM2, drive.film.reflectedShare) / drive.film.kgM2
      : drive.engineThrustToWeight * STANDARD_GRAVITY_MS2;
    if (push >= ownPush) {
      return failed({ kind: 'cannot-close-rocket', deltaVMs: ask.deltaVMs, exhaustVelocityMs: exhaustMs, massRatio: Infinity });
    }
    const dryMassKg = (1.04 * ask.payloadKg) / (1 - push / ownPush);
    const thrustN = dryMassKg * push, engineMassKg = thrustN / ownPush, wasteHeatW = 0, radiatorAreaM2 = 0;
    if (!Number.isFinite(dryMassKg) || dryMassKg > ask.payloadKg * 1e5) {
      return failed({ kind: 'cannot-close-rocket', deltaVMs: ask.deltaVMs, exhaustVelocityMs: exhaustMs, massRatio: Infinity });
    }
    return succeeded({
      driveId: drive.id,
      stages: 1,
      payloadKg: ask.payloadKg,
      dryMassKg,
      propellantMassKg: 0,
      startMassKg: dryMassKg,
      massRatio: 1,
      tankVolumeM3: 0,
      engineMassKg,
      tankMassKg: 0,
      thrustN,
      exhaustVelocityMs: exhaustMs,
      deliveredMomentumNs: thrustN * burnS,
      jetPowerW: reflectedPowerW(thrustN),
      wasteHeatW,
      radiatorAreaM2,
      radiatorTempK: radiatorK,
    });
  }

  const stageCount = Math.max(1, Math.min(4, Math.round(ask.stages)));
  if (ask.deltaVMs >= LIGHT_SPEED_MS) return failed({ kind: 'cannot-close-rocket', deltaVMs: ask.deltaVMs, exhaustVelocityMs: exhaustMs, massRatio: Infinity });
  // source: Ackeret 1946: near light speed ln(m0 / m1) = c / ve * artanh(deltaV / c)
  const wholeExponent = (LIGHT_SPEED_MS * Math.atanh(ask.deltaVMs / LIGHT_SPEED_MS)) / exhaustMs;
  const stageExponent = wholeExponent / stageCount;
  if (stageExponent > 11) {
    return failed({
      kind: 'cannot-close-rocket',
      deltaVMs: ask.deltaVMs,
      exhaustVelocityMs: exhaustMs,
      massRatio: Math.exp(wholeExponent),
    });
  }
  const stageRatio = Math.exp(stageExponent);
  const tankFactor = drive.tankMassPerPropKg * ask.hullTechFactor;

  let upperMassKg = ask.payloadKg;
  let totalPropKg = 0;
  let totalDryStructKg = 0;
  let totalTankKg = 0;
  let totalEngineKg = 0;
  let totalRadiatorM2 = 0;
  let firstStageThrustN = 0;
  let peakJetPowerW = 0;
  let peakWasteHeatW = 0;

  for (let stageIdx = stageCount - 1; stageIdx >= 0; stageIdx--) {
    const isFirst = stageIdx === 0;
    const stageBurnS = burnS / stageCount;
    let stageDryOnlyKg = upperMassKg * 0.12;
    let stagePropKg = 0;
    let stageTankKg = 0;
    let stageEngineKg = 0;
    let stageRadM2 = 0;
    let stageThrustN = 0;
    let stageJetW = 0;
    let stageHeatW = 0;

    for (let iter = 0; iter < 80; iter++) {
      const stageFinalKg = upperMassKg + stageDryOnlyKg;
      stagePropKg = stageFinalKg * (stageRatio - 1);
      const stageStartKg = stageFinalKg + stagePropKg;
      const minSurfaceThrustN = ask.surfaceLaunch && isFirst ? 1.32 * stageStartKg * ask.surfaceGravityMs2 : 0;
      const burnThrustN = (stagePropKg * exhaustMs) / stageBurnS;
      stageThrustN = Math.max(burnThrustN, minSurfaceThrustN);
      stageJetW = jetPowerW(stageThrustN, exhaustMs);
      stageEngineKg = Math.max(
        stageJetW / drive.enginePowerPerKgW,
        stageThrustN / (drive.engineThrustToWeight * STANDARD_GRAVITY_MS2),
      );
      stageHeatW = stageJetW * drive.wasteHeatShareOfJet;
      stageRadM2 = radiatorAreaM2(stageHeatW, radiatorK, ask.sinkTempK);
      stageTankKg = stagePropKg * tankFactor;
      const frameKg = 0.02 * (upperMassKg + stagePropKg) * ask.hullTechFactor;
      const wantedDryKg = stageTankKg + stageEngineKg * 1.35 + stageRadM2 * ask.radiatorKgPerM2 + frameKg;
      if (!Number.isFinite(wantedDryKg) || wantedDryKg > ask.payloadKg * 1e5) {
        return failed({
          kind: 'cannot-close-rocket',
          deltaVMs: ask.deltaVMs,
          exhaustVelocityMs: exhaustMs,
          massRatio: Math.exp(wholeExponent),
        });
      }
      stageDryOnlyKg = 0.5 * (stageDryOnlyKg + wantedDryKg);
    }

    const stageStartKg = upperMassKg + stageDryOnlyKg + stagePropKg;
    if (ask.surfaceLaunch && isFirst && stageThrustN < stageStartKg * ask.surfaceGravityMs2 * 1.05) {
      return failed({
        kind: 'insufficient-thrust',
        thrustN: stageThrustN,
        weightN: stageStartKg * ask.surfaceGravityMs2,
      });
    }
    if (isFirst) firstStageThrustN = stageThrustN;
    if (stageJetW > peakJetPowerW) peakJetPowerW = stageJetW;
    if (stageHeatW > peakWasteHeatW) peakWasteHeatW = stageHeatW;

    totalPropKg += stagePropKg;
    totalDryStructKg += stageDryOnlyKg;
    totalTankKg += stageTankKg;
    totalEngineKg += stageEngineKg;
    totalRadiatorM2 += stageRadM2;
    upperMassKg = stageStartKg;
  }

  const totalDryKg = ask.payloadKg + totalDryStructKg;
  const startMassKg = totalDryKg + totalPropKg;
  // source: Tsiolkovsky effective single-stage mass ratio when staging = exp(deltaV / ve)
  const effectiveRatio = stageCount === 1 ? startMassKg / totalDryKg : Math.exp(wholeExponent);
  if (startMassKg / ask.payloadKg > 2500) {
    return failed({
      kind: 'cannot-close-rocket',
      deltaVMs: ask.deltaVMs,
      exhaustVelocityMs: exhaustMs,
      massRatio: startMassKg / ask.payloadKg,
    });
  }
  // source: src/kinds/built/space-ship/work.ts 0.96 tank ullage packing factor
  const tankVolumeM3 = totalPropKg / (drive.propellantDensityKgM3 * 0.96);

  return succeeded({
    driveId: drive.id,
    stages: stageCount,
    payloadKg: ask.payloadKg,
    dryMassKg: totalDryKg,
    propellantMassKg: totalPropKg,
    startMassKg,
    massRatio: effectiveRatio,
    tankVolumeM3,
    engineMassKg: totalEngineKg,
    tankMassKg: totalTankKg,
    thrustN: firstStageThrustN,
    exhaustVelocityMs: exhaustMs,
    deliveredMomentumNs: totalPropKg * exhaustMs,
    jetPowerW: peakJetPowerW,
    wasteHeatW: peakWasteHeatW,
    radiatorAreaM2: totalRadiatorM2,
    radiatorTempK: radiatorK,
  });
}
