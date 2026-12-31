import type { Vector3 } from '../../../../core/physics/light/sunlight';
import {
  clamp01,
  dot3,
  eastNorthToTangent,
  greatCircleDistanceM,
  localEastNorth,
  smoothRange,
} from '../math';
import type { WeatherWorld } from '../records';
import type { StormRecord } from './storms';

export interface FrontalGeometry {
  readonly warmFrontAheadM: number;
  readonly coldFrontBehindM: number;
  readonly warmSector: number;
  readonly warmFrontLift: number;
  readonly coldFrontLift: number;
  readonly frontalLift: number;
  readonly stormWeight: number;
}

export function frontalGeometryAt(
  world: WeatherWorld,
  storm: StormRecord,
  dir: Vector3,
): FrontalGeometry {
  const empty: FrontalGeometry = {
    warmFrontAheadM: 9e6,
    coldFrontBehindM: -9e6,
    warmSector: 0,
    warmFrontLift: 0,
    coldFrontLift: 0,
    frontalLift: 0,
    stormWeight: 0,
  };
  if (storm.kind !== 'extratropical-low' || storm.frontStrength <= 0 || storm.strength <= 0.01) {
    return empty;
  }
  const distM = greatCircleDistanceM(dir, storm.centerDir, world.radiusM);
  const scale = storm.radiusM / 1.1e6;
  const maxReachM = 3.2e6 * scale;
  if (distM > maxReachM) return empty;

  const { east, north } = localEastNorth(storm.centerDir);
  const xM = world.sky.spinWay * world.radiusM * dot3(dir, east);
  const yM = world.radiusM * storm.hemisphereSign * dot3(dir, north);

  const stormWeight = storm.strength * storm.frontStrength
    * Math.exp(-(((xM - 1.5e5 * scale) / (1.5e6 * scale)) ** 2) - (((yM + 2.5e5 * scale) / (1.25e6 * scale)) ** 2));
  if (stormWeight < 0.01) return empty;

  // source: Bjerknes frontal cyclone model; whole-weather state.rs lows()
  const posX = Math.max(xM, 0);
  const yWarmM = -0.22 * posX - (1.1e-7 / Math.max(scale, 0.2)) * posX * posX;
  const rawWarmAheadM = (yM - yWarmM) * 0.93;
  const warmFrontAheadM = xM < 0 ? rawWarmAheadM + 0.55 * (-xM) : rawWarmAheadM;

  const xColdM = -0.12 * Math.abs(Math.min(yM, 0))
    - (2.4e-7 / Math.max(scale, 0.2)) * yM * yM
    + 4.2e5 * scale * storm.ageShare * smoothRange(0, -6e5 * scale, yM)
    - 6e4 * scale;
  const rawColdBehindM = (xColdM - xM) * 0.90;
  const coldFrontBehindM = yM > 0 ? Math.min(rawColdBehindM, 0) - yM : rawColdBehindM;

  const warmSector = smoothRange(4e4 * scale, -6e4 * scale, warmFrontAheadM)
    * smoothRange(4e4 * scale, -6e4 * scale, coldFrontBehindM);

  const warmFrontLift = smoothRange(1.25e6 * scale, 8.5e5 * scale, warmFrontAheadM)
    * smoothRange(-1.2e5 * scale, 6e4 * scale, warmFrontAheadM)
    * smoothRange(2e5 * scale, 4e4 * scale, coldFrontBehindM);

  const coldFrontLift = smoothRange(3.3e5 * scale, 1.3e5 * scale, coldFrontBehindM)
    * smoothRange(-7e4 * scale, 0, coldFrontBehindM);

  const frontalLift = smoothRange(0.05, 0.35, stormWeight) * Math.max(warmFrontLift, coldFrontLift);

  return {
    warmFrontAheadM,
    coldFrontBehindM,
    warmSector,
    warmFrontLift,
    coldFrontLift,
    frontalLift,
    stormWeight,
  };
}

export function dominantFrontAt(
  world: WeatherWorld,
  storms: readonly StormRecord[],
  dir: Vector3,
): { storm: StormRecord | null; front: FrontalGeometry } {
  let bestStorm: StormRecord | null = null;
  let bestFront: FrontalGeometry = {
    warmFrontAheadM: 9e6,
    coldFrontBehindM: -9e6,
    warmSector: 0,
    warmFrontLift: 0,
    coldFrontLift: 0,
    frontalLift: 0,
    stormWeight: 0,
  };
  let secondWeight = 0;

  for (let i = 0; i < storms.length; i++) {
    const storm = storms[i]!;
    if (storm.kind !== 'extratropical-low') continue;
    const front = frontalGeometryAt(world, storm, dir);
    if (front.stormWeight > bestFront.stormWeight) {
      secondWeight = bestFront.stormWeight;
      bestFront = front;
      bestStorm = storm;
    } else if (front.stormWeight > secondWeight) {
      secondWeight = front.stormWeight;
    }
  }

  if (bestStorm && secondWeight > 0) {
    const separation = smoothRange(0, 0.35, (bestFront.stormWeight - secondWeight) / Math.max(bestFront.stormWeight, 1e-6));
    bestFront = {
      ...bestFront,
      stormWeight: bestFront.stormWeight * separation,
      frontalLift: bestFront.frontalLift * separation,
    };
  }
  return { storm: bestStorm, front: bestFront };
}

export function stormVelocityAt(
  world: WeatherWorld,
  storms: readonly StormRecord[],
  dir: Vector3,
): {
  velocityTangentMS: Vector3;
  pressureAnomalyPa: number;
  anticycloneCalm: number;
  tropicalWetness: number;
  dustStormBoost: number;
  nearestStorm: StormRecord | null;
} {
  let vx = 0;
  let vy = 0;
  let vz = 0;
  let pressureAnomalyPa = 0;
  let anticycloneCalm = 0;
  let tropicalWetness = 0;
  let dustStormBoost = 0;
  let nearestStorm: StormRecord | null = null;
  let bestInfluence = 0;
  // source: OURS, pressure systems of the middle latitudes stand beside each other and do not add up: where several reach, each has its share, and none holds near the equator, where nothing turns the wind along its isobars
  const middle: [number, number, number] = [0, 0, 0];
  let reaching = 0;
  const spinSign = world.sky.spinWay;

  for (let i = 0; i < storms.length; i++) {
    const storm = storms[i]!;
    const distM = greatCircleDistanceM(dir, storm.centerDir, world.radiusM);
    const u = distM / Math.max(storm.radiusM, 1);
    const maxU = storm.kind === 'tropical-cyclone' ? 14 : 4.2;
    if (u > maxU) continue;

    if (storm.kind === 'dust-storm') {
      const influence = storm.strength * Math.exp(-0.5 * u * u);
      dustStormBoost = Math.max(dustStormBoost, influence);
      pressureAnomalyPa += storm.centralPressureAnomalyPa * Math.exp(-0.5 * u * u);
      const steer = eastNorthToTangent(dir, storm.steeringEastMS, storm.steeringNorthMS);
      const boost = 0.45 * influence;
      vx += steer[0] * boost;
      vy += steer[1] * boost;
      vz += steer[2] * boost;
      if (influence > bestInfluence) {
        bestInfluence = influence;
        nearestStorm = storm;
      }
      continue;
    }

    const isHigh = storm.kind === 'anticyclone';
    const turnSign = (isHigh ? -1 : 1) * storm.hemisphereSign * spinSign;
    let speedMS: number;
    let inflowRad: number;
    let influence: number;

    if (storm.kind === 'tropical-cyclone') {
      // source: Holland (1980) hurricane radial wind and pressure profile (B = 1.45)
      const hollandB = 1.45;
      const y = (1 / Math.max(u, 0.05)) ** hollandB;
      const outerTaper = smoothRange(14, 5, u);
      speedMS = storm.peakWindMS * Math.sqrt(y * Math.exp(1 - y)) * outerTaper;
      inflowRad = 0.34 * smoothRange(0.4, 1.4, u);
      pressureAnomalyPa += storm.centralPressureAnomalyPa * (1 - Math.exp(-y)) * outerTaper;
      tropicalWetness = Math.max(tropicalWetness, 0.85 * smoothRange(12, 2.5, u) * storm.strength);
      influence = smoothRange(12, 1.5, u) * storm.strength;
    } else {
      const gaussian = Math.exp(0.5 * (1 - u * u));
      speedMS = storm.peakWindMS * u * gaussian;
      inflowRad = isHigh ? -0.22 : 0.24;
      const pWeight = Math.exp(-0.5 * u * u);
      pressureAnomalyPa += storm.centralPressureAnomalyPa * pWeight;
      if (isHigh) anticycloneCalm = Math.max(anticycloneCalm, storm.strength * pWeight);
      influence = storm.strength * pWeight;
    }

    if (influence > bestInfluence) {
      bestInfluence = influence;
      nearestStorm = storm;
    }

    const tang = [
      storm.centerDir[1] * dir[2] - storm.centerDir[2] * dir[1],
      storm.centerDir[2] * dir[0] - storm.centerDir[0] * dir[2],
      storm.centerDir[0] * dir[1] - storm.centerDir[1] * dir[0],
    ] as Vector3;
    const tangLen = Math.hypot(tang[0], tang[1], tang[2]);
    if (tangLen < 1e-9) continue;

    const invT = 1 / tangLen;
    const tUnit: Vector3 = [tang[0] * invT, tang[1] * invT, tang[2] * invT];
    const radialOut: Vector3 = [
      dir[1] * tUnit[2] - dir[2] * tUnit[1],
      dir[2] * tUnit[0] - dir[0] * tUnit[2],
      dir[0] * tUnit[1] - dir[1] * tUnit[0],
    ];

    const cosIn = Math.cos(inflowRad), isMiddle = storm.kind !== 'tropical-cyclone';
    if (isMiddle) reaching += Math.exp(-0.5 * u * u);
    const sinIn = Math.sin(inflowRad);
    const blows = (i: 0 | 1 | 2) => speedMS * (turnSign * tUnit[i] * cosIn - radialOut[i] * sinIn);
    if (isMiddle) for (const i of [0, 1, 2] as const) middle[i] += blows(i);
    else {
      vx += blows(0);
      vy += blows(1);
      vz += blows(2);
    }
  }

  const share = smoothRange(0.09, 0.34, Math.abs(dir[2])) / Math.max(1, reaching);
  return {
    velocityTangentMS: [vx + share * middle[0], vy + share * middle[1], vz + share * middle[2]],
    pressureAnomalyPa,
    anticycloneCalm: clamp01(anticycloneCalm),
    tropicalWetness: clamp01(tropicalWetness),
    dustStormBoost: clamp01(dustStormBoost),
    nearestStorm,
  };
}
