import { exitanceWm2 } from '../../../../core/physics/light/stellar';
import type { Result } from '../../../../core/result';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import type { Moment } from '../../../../universe/time/clock';
import { gravityM3KgS2 as G } from '../../../../core/physics/orbits/period';
import { SUN_M } from '../../../../universe/systems/record';
import type { InsideProfile } from '../../interiors/records';
import { buildFieldModel } from '../dynamo';
import { rotateZ } from '../../../../core/physics/dynamics/harmonics';
import type { FieldFault, FieldLine, FieldModel, StarActivitySummary, StarSpotReading, StarSurfaceReading } from '../records';
import { fieldAtPoint, fieldOnGround } from '../sample';
import { traceFieldLine } from '../trace';
import { studyStarAt } from './model';
import type { Pair } from './sun-groups';

const unit3 = (v: Vector3): Vector3 => {
  const length = Math.hypot(v[0], v[1], v[2]);
  return length > 1e-12 ? [v[0] / length, v[1] / length, v[2] / length] : [0, 0, 1];
};
const dot3 = (a: Vector3, b: Vector3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const angleBetween = (a: Vector3, b: Vector3): number => Math.acos(Math.max(-1, Math.min(1, dot3(a, b))));

function spotOf(pair: Pair, radiusM: number, bpeakG: number): StarSpotReading {
  const plusDir = unit3(pair.plus), minusDir = unit3(pair.minus);
  return {
    uid: pair.uid,
    centerDir: unit3([pair.plus[0] + pair.minus[0], pair.plus[1] + pair.minus[1], pair.plus[2] + pair.minus[2]]),
    plusDir,
    minusDir,
    // source: sun-spots.ts, the radius of one of the two spots of a pair
    angularRadiusRad: Math.sqrt(2 * pair.area),
    areaShare: pair.area,
    // source: half of a pole's flux 4 pi q leaves the surface just above it; q in G R^2, 1 G = 1e-4 T
    fluxWeber: 2 * Math.PI * pair.q * 1e-4 * radiusM ** 2,
    peakFieldT: bpeakG * 1e-4,
    ageDays: pair.age,
    lifetimeDays: pair.life,
  };
}

export function starActivityAt(profile: InsideProfile, moment: Moment = 0n, fieldModel?: FieldModel): StarActivitySummary {
  const model = fieldModel ?? buildFieldModel(profile, moment);
  const eqT = model.surfaceEquatorialDipoleT;
  const axis = rotateZ(model.dipoleAxis, -model.rotationAngleRad);
  const dipoleFieldT: Vector3 = [axis[0] * eqT, axis[1] * eqT, axis[2] * eqT];
  if (!model.star) {
    return { moment, cyclePeriodDays: 0, cyclePhase01: 0, halePolarity: 1, spotCoverShare: 0, quietTemperatureK: profile.surfaceWarmthK, dipoleFieldT, flareActivity: eqT > 1e-3 ? 0.05 : 0, spots: [] };
  }
  const { now } = studyStarAt(profile, moment);
  const spots = now.pairs.map(pair => spotOf(pair, profile.shape.meanRadiusM, now.laws.bpeak));
  const spotCoverShare = spots.reduce((sum, spot) => sum + spot.areaShare, 0);
  // source: chosen here, how lively the wind's outbursts are, 1 for a star with the Sun's usual .0015 under spots.
  const flareActivity = Math.min(1e4, Math.max(1e-3, (spotCoverShare / 0.0015) * Math.sqrt(profile.shape.meanRadiusM / SUN_M)));
  return {
    moment,
    cyclePeriodDays: now.laws.cycle,
    cyclePhase01: model.reversal.cyclePhase01,
    halePolarity: model.reversal.polaritySign,
    spotCoverShare,
    quietTemperatureK: now.t0,
    dipoleFieldT,
    flareActivity,
    spots,
  };
}

export function starSurfaceAt(
  profile: InsideProfile,
  directionOnStar: Vector3,
  moment: Moment = 0n,
  precomputed?: { readonly field?: FieldModel; readonly activity?: StarActivitySummary },
): StarSurfaceReading {
  const direction = unit3(directionOnStar);
  const radiusM = profile.shape.meanRadiusM;
  const field = precomputed?.field ?? buildFieldModel(profile, moment);
  const activity = precomputed?.activity ?? starActivityAt(profile, moment, field);
  const laws = field.star ? studyStarAt(profile, moment).now.laws : null;

  let feature: StarSurfaceReading['feature'] = 'quiet';
  let temperatureK = activity.quietTemperatureK;
  for (const spot of activity.spots) {
    for (const pole of [spot.plusDir, spot.minusDir]) {
      const angle = angleBetween(direction, pole);
      // source: maps/bodies.ts, the umbra is about a fifth of a spot's face
      if (angle < Math.sqrt(0.22) * spot.angularRadiusRad) {
        feature = 'umbra';
        temperatureK = Math.min(temperatureK, laws!.tu);
      } else if (angle < spot.angularRadiusRad && feature !== 'umbra') {
        feature = 'penumbra';
        temperatureK = Math.min(temperatureK, laws!.tp);
      }
    }
  }

  const sample = fieldOnGround(field, direction);
  const magneticVectorT: Vector3 = sample.ok ? sample.value.vectorT : [0, 0, 0];

  const above = rotateZ(direction, field.rotationAngleRad);
  const line = traceFieldLine(field, [above[0] * radiusM * 1.002, above[1] * radiusM * 1.002, above[2] * radiusM * 1.002], {
    maxRadiusM: Number.isFinite(field.outerBoundaryRadiusM) ? field.outerBoundaryRadiusM * 1.04 : 2.5 * radiusM,
    maxSteps: 180,
  });
  const open = !line.ok || line.value.topology !== 'closed';
  let conjugateFootDir: Vector3 | null = null;
  if (line.ok && !open && line.value.northFootDir && line.value.southFootDir) {
    const north = rotateZ(line.value.northFootDir, -field.rotationAngleRad), south = rotateZ(line.value.southFootDir, -field.rotationAngleRad);
    conjugateFootDir = dot3(north, direction) < dot3(south, direction) ? north : south;
  }

  return {
    direction,
    feature,
    temperatureK,
    photospherePressurePa: profile.surfacePressurePa,
    bolometricFluxWm2: exitanceWm2(temperatureK),
    magneticVectorT,
    radialFieldT: sample.ok ? sample.value.radialT : 0,
    // source: 1 T = 1e4 G
    horizontalFieldG: (sample.ok ? sample.value.horizontalT : 0) * 1e4,
    grain: laws
      ? { sizeM: laws.gran * radiusM, contrastShare: laws.granRms, lifeS: laws.granLife * 3600, superSizeM: laws.super * radiusM }
      : null,
    convectiveFlowMs: profile.grid.flowMs[profile.grid.count - 1] ?? 0,
    loop: {
      open,
      lengthM: line.ok && !open ? line.value.lengthM : 0,
      apexHeightM: line.ok && !open ? Math.max(0, line.value.apexRadiusM - radiusM) : 0,
      conjugateFootDir,
    },
    windFootSpeedKmS: open ? windFootSpeed(field, line.ok ? line.value.pointsM : [], sample.ok ? sample.value.magnitudeT : 0, Math.sqrt((2 * G * profile.massKg) / radiusM) / 1e3) : null,
  };
}

// source: Wang & Sheeley 1990 ApJ 355, 726, faster wind from flux tubes that widen less; the numbers after Arge & Pizzo 2000, scaled by the speed of escape against the Sun's 617.7 km/s
function windFootSpeed(field: FieldModel, points: readonly Vector3[], footT: number, escapeKmS: number): number {
  const radiusM = field.radiusM, end = points[points.length - 1];
  const endSample = end ? fieldAtPoint(field, end) : null;
  const sourceRadiusM = Number.isFinite(field.outerBoundaryRadiusM) ? field.outerBoundaryRadiusM : 2.5 * radiusM;
  const endT = endSample?.ok && endSample.value.magnitudeT > 0 ? endSample.value.magnitudeT : footT * (radiusM / sourceRadiusM) ** 2;
  const widening = endT > 0 ? Math.max(1, (footT / endT) * (radiusM / sourceRadiusM) ** 2) : 1;
  return (280 + 520 / widening ** 0.42) * (escapeKmS / 617.7);
}

export function traceStarFieldLine(profile: InsideProfile, startPointM: Vector3, moment: Moment = 0n, maxRadiusM?: number): Result<FieldLine, FieldFault> {
  const model = buildFieldModel(profile, moment);
  const outerM = maxRadiusM ?? Math.max(3 * model.radiusM, model.outerBoundaryRadiusM * 1.4);
  return traceFieldLine(model, startPointM, { maxRadiusM: outerM, maxSteps: outerM > 10 * model.radiusM ? 900 : 420 });
}
