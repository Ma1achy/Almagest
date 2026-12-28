import { lightSpeedMS } from '../../../../core/physics/constants';
import type { SubsurfaceDipole } from '../../../../core/physics/dynamics/harmonics';
import { childOf, draw } from '../../../../core/random/chain';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { seconds, type Moment } from '../../../../universe/time/clock';
import { spinOf } from '../../../../universe/systems/stars/compact';
import { DAY, gravity, SUN_K, SUN_KG, SUN_M } from '../../../../universe/systems/record';
import type { InsideProfile } from '../../interiors/records';
import { rotateZ } from '../../../../core/physics/dynamics/harmonics';
import type { FieldContext, FieldModel, MagneticRegime } from '../records';
import { groupsClock, starNow } from './poles';
import { SOURCE, sunLaws, type SunNow, type SunStar } from './sun-rows';

const LIGHT_C = lightSpeedMS;

function unit3(v: Vector3): Vector3 {
  const len = Math.hypot(v[0], v[1], v[2]);
  return len > 1e-12 ? [v[0] / len, v[1] / len, v[2] / len] : [0, 0, 1];
}

export function studyStarOf(profile: InsideProfile): SunStar {
  const radius = profile.shape.meanRadiusM / SUN_M;
  const teff = profile.surfaceWarmthK;
  return {
    seed: profile.faceSeed,
    teff,
    logg: Math.log10(100 * gravity({ mass: profile.massKg, radius: profile.shape.meanRadiusM })),
    radius,
    lum: radius ** 2 * (teff / SUN_K) ** 4,
    period: Math.abs(profile.spinPeriodS) / DAY,
  };
}

export function studyStarAt(profile: InsideProfile, moment: Moment): { readonly now: SunNow; readonly days: number } {
  const star = studyStarOf(profile);
  const groups = groupsClock(moment, sunLaws(star), profile.kept);
  return { now: starNow(star, groups), days: seconds(groups) / DAY };
}

export function magneticStarModel(
  profile: InsideProfile,
  moment: Moment,
  rotationAngleRad: number,
  context: FieldContext,
): FieldModel {
  const rM = profile.shape.meanRadiusM;
  const { now, days } = studyStarAt(profile, moment);
  // source: 1 G = 1e-4 T; the dipole m is the field at the equator
  const eqT = Math.hypot(now.m[0], now.m[1], now.m[2]) * 1e-4;
  const axisBody = unit3(now.m);
  const axisRot = rotateZ(axisBody, rotationAngleRad);
  const cycles = days / now.laws.cycle;
  const windKmS = context.windSpeedKmS ?? Math.max(250, 430 * Math.sqrt((profile.massKg / SUN_KG) / (rM / SUN_M)));
  return {
    bodyId: profile.id,
    seed: profile.seed,
    moment,
    radiusM: rM,
    spinPeriodS: profile.spinPeriodS,
    rotationAngleRad,
    regime: 'stellar-cycle',
    scalarStrengthT: eqT,
    surfaceEquatorialDipoleT: eqT,
    // source: sun-rows.ts bpeak, the peak field of a spot
    surfaceMaxT: Math.max(2 * eqT, now.poles.length > 0 ? now.laws.bpeak * 1e-4 : 0),
    dipoleAxis: axisRot,
    dipoleTiltRad: Math.acos(Math.min(1, Math.abs(axisRot[2]))),
    dipoleMomentTm3: [axisRot[0] * eqT * rM ** 3, axisRot[1] * eqT * rM ** 3, axisRot[2] * eqT * rM ** 3],
    gaussG: [axisBody[2] * eqT * 1e9, axisBody[0] * eqT * 1e9],
    gaussH: [0, axisBody[1] * eqT * 1e9],
    subsurfaceDipoles: [],
    star: { m: now.m, rss: SOURCE, poles: now.poles },
    reversal: {
      polaritySign: now.m[2] >= 0 ? 1 : -1,
      dipoleScale01: Math.abs(Math.cos(Math.PI * (cycles - 0.4))),
      inTransition: Math.abs(Math.cos(Math.PI * (cycles - 0.4))) < 0.2,
      chronIndex: Math.floor(cycles),
      cyclePhase01: cycles - Math.floor(cycles),
    },
    outerBoundaryRadiusM: SOURCE * rM,
    outerBoundaryKind: 'source-surface',
    windSpeedKmS: windKmS,
    profile,
  };
}

export function compactStarFieldModel(
  profile: InsideProfile,
  moment: Moment,
  rotationAngleRad: number,
  absSpinS: number,
): FieldModel {
  const rM = profile.shape.meanRadiusM;
  const s = childOf(profile.seed, 'body', 5);
  const tilt = Math.acos(1 - 2 * draw(s, 'field.compact-lean'));
  const lon = 2 * Math.PI * draw(s, 'field.compact-lon');
  let polarFieldT: number;
  let regime: MagneticRegime;
  let outerBoundaryRadiusM = Infinity;
  let outerBoundaryKind: FieldModel['outerBoundaryKind'] = 'infinity';
  const buriedDipoles: SubsurfaceDipole[] = [];

  if (profile.bodyClass === 'neutron-star') {
    // source: compact.ts pulsar spin-down & polar field in Gauss -> Tesla (1 G = 1e-4 T)
    const coolingGyr = Math.max(1e-6, profile.ageGyr);
    const nsSpin = spinOf(profile.seed, coolingGyr);
    polarFieldT = nsSpin.field * 1e-4;
    regime = 'pulsar-magnetar';
    const spinS = absSpinS > 0 ? absSpinS : nsSpin.day;
    outerBoundaryRadiusM = Math.max(2 * rM, (LIGHT_C * spinS) / (2 * Math.PI));
    outerBoundaryKind = 'light-cylinder';
    if (polarFieldT > 1e8) {
      for (let i = 0; i < 6; i++) {
        const z = 2 * draw(s, 'field.crust-z', i) - 1;
        const az = 2 * Math.PI * draw(s, 'field.crust-az', i);
        const xy = Math.sqrt(Math.max(0, 1 - z * z));
        const dir: Vector3 = [xy * Math.cos(az), xy * Math.sin(az), z];
        const depth = 0.08 * rM;
        const mMag = 0.25 * polarFieldT * (depth ** 3);
        buriedDipoles.push({
          positionM: [dir[0] * (rM - depth), dir[1] * (rM - depth), dir[2] * (rM - depth)],
          momentTm3: [dir[0] * mMag, dir[1] * mMag, dir[2] * mMag],
          label: `neutron-crust-${i}`,
        });
      }
    }
  } else {
    // source: compact.ts 20% magnetic white dwarfs (1e6..1e9 G = 100..1e5 T), 80% <= 0.1 T
    const isMagneticWd = draw(s, 'field.wd-magnet') < 0.2;
    polarFieldT = isMagneticWd
      ? 10 ** (2 + 3 * draw(s, 'field.wd-strength'))
      : 10 ** (-3 + 2 * draw(s, 'field.wd-strength'));
    regime = 'fossil-compact';
  }

  const eqDipoleT = 0.5 * polarFieldT;
  const axisBody: Vector3 = [Math.sin(tilt) * Math.cos(lon), Math.sin(tilt) * Math.sin(lon), Math.cos(tilt)];
  const axisRot = rotateZ(axisBody, rotationAngleRad);
  const mScale = eqDipoleT * (rM ** 3);
  return {
    bodyId: profile.id,
    seed: profile.seed,
    moment,
    radiusM: rM,
    spinPeriodS: profile.spinPeriodS,
    rotationAngleRad,
    regime,
    scalarStrengthT: eqDipoleT,
    surfaceEquatorialDipoleT: eqDipoleT,
    surfaceMaxT: polarFieldT * (buriedDipoles.length ? 1.25 : 1),
    dipoleAxis: axisRot,
    dipoleTiltRad: Math.min(tilt, Math.PI - tilt),
    dipoleMomentTm3: [axisRot[0] * mScale, axisRot[1] * mScale, axisRot[2] * mScale],
    gaussG: [axisBody[2] * eqDipoleT * 1e9, axisBody[0] * eqDipoleT * 1e9],
    gaussH: [0, axisBody[1] * eqDipoleT * 1e9],
    subsurfaceDipoles: buriedDipoles,
    reversal: { polaritySign: 1, dipoleScale01: 1, inTransition: false, chronIndex: 0, cyclePhase01: 0 },
    outerBoundaryRadiusM,
    outerBoundaryKind,
    profile,
  };
}

export function radiativeStarFieldModel(
  profile: InsideProfile,
  moment: Moment,
  rotationAngleRad: number,
  context: FieldContext,
): FieldModel {
  const rM = profile.shape.meanRadiusM;
  // source: Wade et al. 2016 MNRAS 456, 2 MiMeS ~10% of radiative OB/A stars host strong fossil dipoles (0.03-0.3 T)
  const s = childOf(profile.seed, 'body', 6);
  const apStar = draw(s, 'field.ap-star') < 0.1;
  const eqT = apStar ? 0.04 + 0.25 * draw(s, 'field.ap-strength') : 1.5e-4;
  const tilt = Math.acos(1 - 2 * draw(s, 'field.ap-tilt'));
  const lon = 2 * Math.PI * draw(s, 'field.ap-lon');
  const axisBody: Vector3 = [Math.sin(tilt) * Math.cos(lon), Math.sin(tilt) * Math.sin(lon), Math.cos(tilt)];
  const axisRot = rotateZ(axisBody, rotationAngleRad);
  const mScale = eqT * (rM ** 3);
  return {
    bodyId: profile.id,
    seed: profile.seed,
    moment,
    radiusM: rM,
    spinPeriodS: profile.spinPeriodS,
    rotationAngleRad,
    regime: 'fossil-compact',
    scalarStrengthT: eqT,
    surfaceEquatorialDipoleT: eqT,
    surfaceMaxT: 2 * eqT,
    dipoleAxis: axisRot,
    dipoleTiltRad: Math.min(tilt, Math.PI - tilt),
    dipoleMomentTm3: [axisRot[0] * mScale, axisRot[1] * mScale, axisRot[2] * mScale],
    gaussG: [axisBody[2] * eqT * 1e9, axisBody[0] * eqT * 1e9],
    gaussH: [0, axisBody[1] * eqT * 1e9],
    subsurfaceDipoles: [],
    reversal: { polaritySign: 1, dipoleScale01: 1, inTransition: false, chronIndex: 0, cyclePhase01: 0 },
    outerBoundaryRadiusM: (context.sourceSurfaceRadii ?? 2.5) * rM,
    outerBoundaryKind: 'source-surface',
    windSpeedKmS: context.windSpeedKmS ?? 950,
    profile,
  };
}
