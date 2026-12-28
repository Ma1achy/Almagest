import { solarRadiusM } from '../../../../core/physics/constants';
import { ASTROPHAGE_CELL, PHYSICS, cellMassKg, type CellKind } from '../constants';
import { Lines } from '../flight/field-lines';
import { clampRange, smoothStep } from '../random';
import type { ArcMagneticField, Vec3 } from './surface-noise';

// source: Parker 1958, ApJ 128, 664: interplanetary magnetic spiral angle tan(psi) = Omega (r - r_ss) sin(theta) / v_wind.
export function parkerSpiralAngleRad(
  distanceM: number,
  sourceSurfaceM: number,
  starRotationPeriodS: number,
  windSpeedMps: number,
  colatitudeRad = 0.5 * Math.PI,
): number {
  if (!(distanceM > sourceSurfaceM) || !(starRotationPeriodS > 0) || !(windSpeedMps > 0)) return 0;
  const omegaRadPerS = 2 * Math.PI / starRotationPeriodS;
  return Math.atan2(omegaRadPerS * (distanceM - sourceSurfaceM) * Math.sin(colatitudeRad), windSpeedMps);
}

// source: vacuum permittivity epsilon_0 = 8.8541878128e-12 F/m (CODATA 2018); checks Lorentz acceleration vs magnetic-dipole compass alignment torque.
const VACUUM_PERMITTIVITY_FM = 8.8541878128e-12;

export interface FieldHoldingDiagnosis {
  readonly photoChargeC: number;
  readonly lorentzAccelerationMps2: number;
  readonly gyroradiusM: number;
  readonly compassAlignmentTimeS: number;
  readonly passiveTrappingHolds: boolean;
  readonly mechanism: 'compass-torque-plus-thrust-steering';
}

export function diagnoseFieldHolding(options: {
  readonly fullness01?: number;
  readonly surfacePotentialV?: number;
  readonly coreMagneticMomentAm2?: number;
  readonly fieldTesla?: number;
  readonly speedMps?: number;
  readonly cell?: CellKind;
} = {}): FieldHoldingDiagnosis {
  const cell = options.cell ?? ASTROPHAGE_CELL;
  const massKg = cellMassKg(options.fullness01 ?? 0.5, cell);
  const potentialV = options.surfacePotentialV ?? 10;
  const coreMomentAm2 = options.coreMagneticMomentAm2 ?? 1e-10;
  const fieldT = Math.max(options.fieldTesla ?? 1e-8, 1e-15);
  const speedMps = Math.max(options.speedMps ?? 1e5, 1);
  const photoChargeC = 4 * Math.PI * VACUUM_PERMITTIVITY_FM * cell.radiusM * potentialV;
  const lorentzForceN = Math.abs(photoChargeC) * speedMps * fieldT;
  const lorentzAccelerationMps2 = lorentzForceN / massKg;
  const gyroradiusM = massKg * speedMps / Math.max(Math.abs(photoChargeC) * fieldT, 1e-30);
  const inertiaKgM2 = 0.4 * massKg * cell.radiusM * cell.radiusM;
  const compassAlignmentTimeS = Math.sqrt(inertiaKgM2 / Math.max(coreMomentAm2 * fieldT, 1e-30));
  return {
    photoChargeC,
    lorentzAccelerationMps2,
    gyroradiusM,
    compassAlignmentTimeS,
    passiveTrappingHolds: gyroradiusM < 1e6,
    mechanism: 'compass-torque-plus-thrust-steering',
  };
}

export type PlanetFieldEntry = 'polar-cusps' | 'dayside-drape-and-tail';

export interface WindSpiralAsk {
  readonly starField: ArcMagneticField;
  readonly starRadiusM: number;
  readonly starRotationPeriodS: number;
  readonly windSpeedMps: number;
  readonly windGustShare?: number;
  readonly planetOrbitM: number;
  readonly planetAngleRad: number;
  readonly planetRadiusM: number;
  readonly planetDipoleTesla: number;
  readonly startDirection: Vec3;
  readonly samples?: number;
}

export interface WindSpiralStrand {
  readonly pointsRadii: readonly Vec3[];
  readonly openFromStar: boolean;
  readonly reachesWorld: boolean;
  readonly spiralAngleAtPlanetRad: number;
  readonly co2CaptureRadiusRadii: number;
  readonly planetEntry: PlanetFieldEntry;
}

export function traceWindSpiralStrand(ask: WindSpiralAsk): WindSpiralStrand {
  const sampleCount = Math.max(16, ask.samples ?? 96);
  const tracer = new Lines(ask.starField);
  const innerLine = tracer.line(
    [ask.startDirection[0] * 1.0005, ask.startDirection[1] * 1.0005, ask.startDirection[2] * 1.0005],
    24,
  );
  const planetEntry: PlanetFieldEntry = ask.planetDipoleTesla > 1e-7 ? 'polar-cusps' : 'dayside-drape-and-tail';
  const sourceSurfaceM = ask.starField.rss * ask.starRadiusM;
  const spiralAngleAtPlanetRad = parkerSpiralAngleRad(
    ask.planetOrbitM,
    sourceSurfaceM,
    ask.starRotationPeriodS,
    ask.windSpeedMps,
  );
  const planetDistRadii = ask.planetOrbitM / ask.starRadiusM;
  const planetRadiusRadii = ask.planetRadiusM / ask.starRadiusM;
  const co2CaptureRadiusRadii = Math.max(planetRadiusRadii * 12, 0.08 * planetDistRadii);

  if (!innerLine.open) {
    return {
      pointsRadii: innerLine.at,
      openFromStar: false,
      reachesWorld: false,
      spiralAngleAtPlanetRad,
      co2CaptureRadiusRadii,
      planetEntry,
    };
  }

  const releasePt = innerLine.at[innerLine.at.length - 1]!;
  const releaseR = Math.hypot(releasePt[0], releasePt[1], releasePt[2]);
  const releaseAz = Math.atan2(releasePt[1], releasePt[0]);
  const releaseSinLat = clampRange(releasePt[2] / Math.max(releaseR, 1e-6), -1, 1);
  const planetPos: Vec3 = [
    planetDistRadii * Math.cos(ask.planetAngleRad),
    planetDistRadii * Math.sin(ask.planetAngleRad),
    0,
  ];
  const gustAmp = ask.windGustShare ?? 0.04;
  const outerCount = sampleCount - innerLine.at.length;
  const pointsRadii: Vec3[] = [...innerLine.at];

  for (let i = 1; i <= outerCount; i++) {
    const progress = i / outerCount;
    const radiusRadii = releaseR + (planetDistRadii - releaseR) * progress;
    const radiusM = radiusRadii * ask.starRadiusM;
    const omega = 2 * Math.PI / ask.starRotationPeriodS;
    const gustWave = 1 + gustAmp * Math.sin(14 * progress);
    const spiralLag = omega * Math.max(0, radiusM - sourceSurfaceM) / (ask.windSpeedMps * gustWave);
    const spiralAz = releaseAz - spiralLag;
    const flattenToEcliptic = 1 - smoothStep(0, 0.65, progress);
    const sinLat = releaseSinLat * flattenToEcliptic + 0.025 * gustAmp * Math.sin(23 * progress);
    const cosLat = Math.sqrt(Math.max(0, 1 - sinLat * sinLat));
    const spiralPt: Vec3 = [
      radiusRadii * cosLat * Math.cos(spiralAz),
      radiusRadii * cosLat * Math.sin(spiralAz),
      radiusRadii * sinLat,
    ];
    pointsRadii.push(spiralPt);
  }
  const last = pointsRadii.at(-1)!, missedBy = Math.hypot(planetPos[0] - last[0], planetPos[1] - last[1], planetPos[2] - last[2]), reachesWorld = missedBy < co2CaptureRadiusRadii;
  if (reachesWorld) {
    pointsRadii.push(planetEntry === 'polar-cusps'
      ? [planetPos[0], planetPos[1], (releaseSinLat >= 0 ? 1 : -1) * planetRadiusRadii * 1.15]
      : [planetPos[0] + planetRadiusRadii * 1.3 * Math.cos(ask.planetAngleRad), planetPos[1] + planetRadiusRadii * 1.3 * Math.sin(ask.planetAngleRad), 0]);
  }

  return {
    pointsRadii,
    openFromStar: true,
    reachesWorld,
    spiralAngleAtPlanetRad,
    co2CaptureRadiusRadii,
    planetEntry,
  };
}

export const solarParkerAngleAtAuRad = (au: number, windSpeedMps = 4e5, rotationDays = 25.4): number =>
  parkerSpiralAngleRad(
    au * PHYSICS.astronomicalUnitM,
    2.5 * solarRadiusM,
    rotationDays * PHYSICS.dayS,
    windSpeedMps,
  );
