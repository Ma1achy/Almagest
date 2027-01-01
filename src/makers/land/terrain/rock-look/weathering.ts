import { clamp } from '../../../../core/math/vec';
import type { Metres, UnitInterval } from '../../../../core/units';
import { fractalNoise3D, noise2D, sat, smooth } from '../patterns/lib.ts';
import type { RockFaceRecord } from './records';
import {
  evalRockSolid,
  normalRockSolid,
  packRockSolidRecord,
  rockNoise2,
  rockNoise3,
  type RockOutline,
  type RockSolidEval,
  type RockSolidSample,
} from './solid';

export type ShoreZone = 'submerged' | 'kelp' | 'black-tar' | 'grey-gold' | 'upland';

export interface RockWeatheringSample {
  readonly ochreRoofShare: UnitInterval;
  readonly overhangM: Metres;
  readonly wetShare: UnitInterval;
  readonly waterStreakShare: UnitInterval;
  readonly lichenShare: UnitInterval;
  readonly snowShare: UnitInterval;
  readonly shoreZone: ShoreZone;
}

export interface FaultScarpSample {
  readonly lowM: Metres;
  readonly highM: Metres;
  readonly wallDistanceM: Metres;
  readonly lean: number;
  readonly damageShare: UnitInterval;
  readonly talusShare: UnitInterval;
}

export interface RockWallSurfaceSample {
  readonly alongM: Metres;
  readonly heightM: Metres;
  readonly cellM: Metres;
  readonly outM: Metres;
  readonly coarseLoweredOutM: Metres;
  readonly errorBoundM: Metres;
  readonly normalLocal: readonly [number, number, number];
  readonly solid: RockSolidSample;
  readonly weathering: RockWeatheringSample;
  readonly cleftDepthM: Metres;
  readonly talusShare: UnitInterval;
}

// source: legacy crags/src/crag.rs Crag::paint overhead shelter, rain seepage, lichen, and snow shelves
export function rockWeatheringAt(
  record: RockFaceRecord,
  posM: readonly [number, number, number],
  normal: readonly [number, number, number],
  hit: RockSolidEval,
  solidDistanceAt: (xM: number, yM: number, zM: number, cellM: number) => number,
  pixelM: Metres,
): RockWeatheringSample {
  const { weathering, seed } = record;
  const safePixelM = Math.max(pixelM, 0.001);
  const lift = Math.max(1.5 * safePixelM, 0.25);
  const qx = posM[0] + normal[0] * lift;
  const qy = posM[1] + normal[1] * lift;
  const qz = posM[2] + normal[2] * lift;

  let shelter = 0;
  let overhangM = 0;
  const probes: readonly [Metres, number][] = [[1.6, 0.45], [5.0, 0.35], [13.0, 0.30]];
  for (const [upM, weight] of probes) {
    if (upM <= 1.5 * safePixelM) continue;
    const dAbove = solidDistanceAt(qx, qy, qz + upM, Math.max(upM * 0.25, safePixelM));
    const occ = smooth(0.35 * upM, -0.35 * upM, dAbove);
    shelter += weight * occ;
    if (dAbove < 0) {
      overhangM = Math.max(overhangM, -dAbove);
    }
  }
  const ochreRoofShare = sat((shelter + smooth(0.0, -0.45, normal[2]) * 0.42) * weathering.dryOchreStrength);
  const exposed = (1 - ochreRoofShare) * (1 - 0.8 * hit.freshShare);

  const worldHeightM = record.baseHeightM + posM[2];
  const aboveSeaM = worldHeightM - weathering.seaLevelM;
  let shoreZone: ShoreZone = 'upland';
  let shoreLichenBoost = 0;
  let shoreWetBoost = 0;
  if (weathering.shoreActive) {
    const waveWobbleM = 0.25 * rockNoise3(posM[0] / 1.4, posM[1] / 1.4, posM[2] / 0.8, seed + 263)
      + 0.12 * rockNoise3(posM[0] / 0.3, posM[1] / 0.3, posM[2] / 0.3, seed + 264);
    const tideUpM = aboveSeaM + waveWobbleM;
    const topM = Math.max(weathering.shoreWetHeightM, 0.8);
    if (tideUpM < 0) {
      shoreZone = 'submerged';
      shoreWetBoost = 1;
    } else if (tideUpM < 0.50 * topM) {
      shoreZone = 'kelp';
      shoreWetBoost = 0.95;
    } else if (tideUpM < 1.45 * topM) {
      shoreZone = 'black-tar';
      shoreWetBoost = smooth(1.0 * topM, 0.55 * topM, tideUpM) * 0.92;
      shoreLichenBoost = 0.65 * smooth(0.35 * topM, 0.70 * topM, tideUpM) * smooth(1.50 * topM, 1.05 * topM, tideUpM);
    } else if (tideUpM < 3.2 * topM) {
      shoreZone = 'grey-gold';
      shoreLichenBoost = 0.75 * smooth(1.30 * topM, 1.90 * topM, tideUpM);
    }
  }

  const seepBand = smooth(0.12, 0.55, rockNoise3(posM[0] / 9.0, posM[1] / 9.0, posM[2] / 90.0, seed + 431) + 0.32 * weathering.drainageShare);
  const fineStreak = smooth(0.0, 0.55,
    rockNoise3(posM[0] / 1.3, posM[1] / 1.3, posM[2] / 45.0, seed + 432)
    + 0.55 * rockNoise3(posM[0] / 3.6, posM[1] / 3.6, posM[2] / 70.0, seed + 433)
    + 0.40 * smooth(0.25, 0.08, safePixelM) * rockNoise3(posM[0] / 0.35, posM[1] / 0.35, posM[2] / 20.0, seed + 434));
  const waterStreakShare = sat(
    seepBand * fineStreak * smooth(0.75, 0.45, normal[2]) * exposed
    * (0.25 + 0.75 * smooth(0.15, 1.6, weathering.annualRainMYr + weathering.rainRateFactor)),
  );
  const wetShare = sat(Math.max(
    shoreWetBoost,
    weathering.wetShare * exposed * (0.45 + 0.55 * smooth(-0.2, 0.4, normal[2])),
    0.80 * waterStreakShare * (0.30 + 0.70 * weathering.rainRateFactor),
  ));

  const lichenPatch = smooth(-0.05, 0.45,
    fractalNoise3D(posM[0], posM[1], posM[2], 2.8, 0.7, safePixelM, seed + 429, 5)
    + 0.35 * (weathering.lichenAffinity - 0.45));
  const fineLichen = safePixelM < 0.14
    ? smooth(0.14, 0.03, safePixelM) * smooth(0.18, 0.35, fractalNoise3D(posM[0], posM[1], posM[2], 0.22, 0.66, safePixelM, seed + 430, 4))
    : 0;
  const lichenShare = sat(Math.max(
    shoreLichenBoost * exposed,
    weathering.lichenAffinity * exposed * (0.55 * lichenPatch + 0.45 * fineLichen)
      * smooth(0.08, 0.45, weathering.annualRainMYr + 0.25),
  ));

  const snowShare = weathering.snowShare > 0
    ? sat(
      weathering.snowShare
      * smooth(0.60, 0.84, normal[2] + 0.10 * rockNoise3(posM[0] / 3.5, posM[1] / 3.5, posM[2] / 3.5, seed + 450))
      * smooth(-0.25, 0.28, rockNoise3(posM[0] / 38.0, posM[1] / 38.0, posM[2] / 38.0, seed + 451) + 0.65 * weathering.snowShare - 0.2)
      * (1 - ochreRoofShare),
    )
    : 0;

  return {
    ochreRoofShare,
    overhangM,
    wetShare,
    waterStreakShare,
    lichenShare,
    snowShare,
    shoreZone,
  };
}

// source: legacy faults-and-fire/src/sheet.rs Breaks::lay, Hanks et al. (1984) scarp diffusion
export function faultScarpAt(
  record: RockFaceRecord,
  alongM: Metres,
  acrossM: Metres,
  cellM: Metres,
): FaultScarpSample {
  const { scarp, seed } = record;
  if (!scarp.active || !(scarp.throwM > 0)) {
    return { lowM: 0, highM: 0, wallDistanceM: acrossM, lean: 0, damageShare: 0, talusShare: 0 };
  }
  const halfLenM = Math.max(record.wallLengthM * 0.5, 20);
  const sNorm = clamp((alongM - scarp.alongOffsetM) / halfLenM, -1, 1);
  const envelope = Math.sqrt(Math.max(0, 1 - sNorm * sNorm));
  const throwM = scarp.throwM * envelope;
  const gapeM = scarp.gapeM * envelope;
  const farM = Math.max(4, 0.17 * record.wallLengthM);
  const elasticFlex = (distM: number) => {
    const decay = Math.exp(-Math.abs(distM) / farM) * smooth(0.4 * record.wallLengthM, 0.22 * record.wallLengthM, Math.abs(distM));
    return (distM > 0 ? -0.78 : 0.22) * throwM * decay;
  };
  const openGap = gapeM >= 1.6 * cellM;
  const wallDistanceM = openGap ? 0.5 * gapeM - Math.abs(acrossM) : acrossM;
  const lowSide = elasticFlex(Math.abs(acrossM));
  const highSide = elasticFlex(-Math.abs(acrossM));
  const jitterScaleM = Math.max(6, 0.7 * gapeM + 0.85 * throwM);
  const jitter = noise2D(alongM / jitterScaleM, acrossM / jitterScaleM, seed + 211);
  const cut = 1 / (1 + scarp.ageKyr / (0.8 + 40 * scarp.hardShare * Math.min(throwM, 12) / 4));
  let lowM: Metres;
  let highM: Metres;
  let lean = scarp.lean;
  if (openGap) {
    const depthM = Math.min(34, (1.2 * gapeM + 3.6 * Math.sqrt(gapeM)) * (0.45 + 0.55 * scarp.hardShare));
    lowM = Math.min(lowSide, highSide) - depthM + Math.min(1.2, 0.16 * gapeM) * jitter;
    highM = Math.max(lowSide, highSide);
    lean = 0.03;
  } else {
    const heapM = 0.55 * throwM * (1 - 0.75 * scarp.hardShare * cut) * (0.85 + 0.15 * jitter);
    const downM = Math.max(0, wallDistanceM);
    const upM = Math.min(0, wallDistanceM);
    lowM = lowSide + Math.max(0, heapM - 0.62 * downM) + 0.3 * heapM * Math.exp(-downM / (1.6 * throwM + 0.1));
    highM = highSide - (1 - scarp.hardShare) * (0.28 * throwM * Math.exp(upM / (0.9 * throwM + 0.05)));
  }
  const damageShare = sat(Math.exp(-Math.abs(acrossM) / Math.max(scarp.damageWidthM, 0.5)) * smooth(0.5, 4.0, throwM + gapeM));
  const talusShare = wallDistanceM > 0 ? sat(Math.exp(-wallDistanceM / (2.2 * Math.max(throwM, 1) * 0.6 + 0.3))) : 0;
  return { lowM, highM, wallDistanceM, lean, damageShare, talusShare };
}

// The front of a wall: how far it stands out at a place along it and a height.
function wallFront(record: RockFaceRecord) {
  const wallH = Math.max(record.wallHeightM, 4);
  const slopeRecess = record.weathering.shoreActive
    ? 0.06
    : 1 / Math.max(1.4, 2.2 + 2.0 * (1 - record.strata.eatenShare));
  const buttressSpan = Math.max(wallH * 1.1, 14);
  const stepM = Math.max(0.5, wallH * 0.01);
  const frontM = (ax: number, az: number): number => {
    let f = Math.min(wallH * 0.14, 26) * rockNoise2(ax / buttressSpan, 0.7, record.seed + 223)
      + Math.min(wallH * 0.06, 9) * rockNoise2(ax / (buttressSpan * 0.34), az / Math.max(wallH * 0.8, 12), record.seed + 227)
      - slopeRecess * az;
    if (record.weathering.shoreActive) {
      const notchH = Math.max(record.weathering.notchHeightM, 0.8);
      const dz = (record.baseHeightM + az) - (record.weathering.seaLevelM + 0.45 * notchH);
      f -= record.weathering.notchDepthM * Math.exp(-((dz / (0.55 * notchH)) ** 2));
    }
    return f;
  };
  // As on a page of the ground: the way the wall faces is taken at one place, and the front is asked wherever the rock looks.
  return (alongM: Metres, heightM: Metres): { outline: RockOutline; grad: [number, number, number] } => {
    const dfDx = (frontM(alongM + stepM, heightM) - frontM(alongM - stepM, heightM)) / (2 * stepM);
    const dfDz = (frontM(alongM, heightM + stepM) - frontM(alongM, heightM - stepM)) / (2 * stepM);
    const invLen = 1 / Math.hypot(-dfDx, 1, -dfDz);
    return { outline: ([x, y, z]) => (y! - frontM(x!, z!)) * invLen, grad: [-dfDx * invLen, invLen, -dfDz * invLen] };
  };
}

export function rockWallSurfaceSampleAt(
  record: RockFaceRecord,
  alongM: Metres,
  heightM: Metres,
  cellM: Metres,
  computeNormal = true,
): RockWallSurfaceSample {
  const safeCellM = Math.max(cellM, 0.002);
  const packed = packRockSolidRecord(record);
  const reachM = Math.max(12, record.strata.raggedM * 2 + record.strata.backM * 2 + record.crag.bigBlockM * 0.65);
  const facing = wallFront(record);
  const { outline, grad } = facing(alongM, heightM);
  let awayM = -outline([alongM, 0, heightM]) / Math.max(grad[1], 0.25);
  const tolM = Math.max(0.005, 0.35 * safeCellM);
  let lastEval = evalRockSolid([alongM, awayM, heightM], outline, safeCellM, packed);

  for (let step = 0; step < 10; step++) {
    lastEval = evalRockSolid([alongM, awayM, heightM], outline, safeCellM, packed);
    if (Math.abs(lastEval.distanceM) <= tolM) break;
    const moveM = clamp(lastEval.distanceM * 0.85, -reachM * 0.45, reachM * 0.45);
    awayM -= moveM / Math.max(grad[1], 0.25);
  }

  const normal: readonly [number, number, number] = computeNormal
    ? normalRockSolid([alongM, awayM, heightM], outline, safeCellM, packed)
    : grad;
  const solid: RockSolidSample = { ...lastEval, normal };
  const weathering = rockWeatheringAt(
    record,
    [alongM, awayM, heightM],
    solid.normal,
    solid,
    (xM, yM, zM, cM) => evalRockSolid([xM, yM, zM], facing(xM, zM).outline, cM, packed).distanceM,
    safeCellM,
  );
  const cleftDepthM = Math.max(0, -outline([alongM, awayM, heightM]) - solid.distanceM);
  const talusShare = sat(smooth(record.scree.apronHeightM * 1.15, record.scree.apronHeightM * 0.2, heightM) * smooth(-0.1, 0.45, solid.normal[2]));
  return {
    alongM,
    heightM,
    cellM: safeCellM,
    outM: awayM,
    coarseLoweredOutM: awayM - solid.errorBoundM,
    errorBoundM: solid.errorBoundM,
    normalLocal: solid.normal,
    solid,
    weathering,
    cleftDepthM,
    talusShare,
  };
}
