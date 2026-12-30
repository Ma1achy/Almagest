import { clamp } from '../../../../core/math/vec';
import type { Metres, UnitInterval } from '../../../../core/units';
import type { RockFaceRecord } from './records';
import {
  rockBouldersEval,
  rockFacets,
  rockGolombekCover,
  rockNoise2,
  rockNoise3,
  rockSolidEval,
  rockSolidNormal,
  rockStratHeightM,
  rockSubpixelRoughness,
  rockSubpixelStoneCover,
  rockWetFilmAlbedo,
} from './solid.twin';

export {
  rockFacets,
  rockGolombekCover,
  rockNoise2,
  rockNoise3,
  rockStratHeightM,
  rockSubpixelRoughness,
  rockSubpixelStoneCover,
  rockWetFilmAlbedo,
};

export type RockFaceKind = 'bedrock' | 'column' | 'boulder' | 'snow';

export interface RockSolidEval {
  readonly distanceM: Metres;
  readonly safeStepM: Metres;
  readonly errorBoundM: Metres;
  readonly coarseLoweredDistanceM: Metres;
  readonly blockId: number;
  readonly bedId: number;
  readonly hardness: UnitInterval;
  readonly bedUp: UnitInterval;
  readonly edgeM: Metres;
  readonly bedThicknessM: Metres;
  readonly freshShare: UnitInterval;
  readonly columnFace: number;
  readonly faceKind: RockFaceKind;
}

export interface RockSolidSample extends RockSolidEval {
  readonly normal: readonly [number, number, number];
}

export interface RockBoulderEval {
  readonly distanceM: Metres;
  readonly safeStepM: Metres;
  readonly stoneId: number;
  readonly sizeM: Metres;
}

const packedCache = new WeakMap<RockFaceRecord, readonly number[]>();

// source: binary32 stores all 24-bit nonnegative integers exactly
export const rockSeed = (seed: number) => seed & 0xffffff;

export function packRockSolidRecord(record: RockFaceRecord): readonly number[] {
  const cached = packedCache.get(record);
  if (cached) return cached;
  const packed: readonly number[] = [
    rockSeed(record.seed),
    record.strata.bedThicknessM,
    record.strata.uneven,
    record.strata.massiveShare,
    record.joints.wideRatio,
    record.joints.longRatio,
    record.joints.strikeRad[0],
    record.joints.angleRad,
    record.joints.standVertical ? 1 : 0,
    record.strata.dipSlope,
    record.strata.dipAzimuthRad,
    record.strata.backM,
    record.strata.raggedM,
    0,
    record.columns.enabled ? record.columns.openM : record.joints.openM,
    record.columns.enabled ? record.columns.wearM : record.joints.wearM,
    record.facets.roughM,
    record.facets.freshFacets,
    record.columns.enabled ? record.columns.widthM : 0,
    record.columns.uneven,
    record.columns.pieceRatio,
    record.columns.tierHeightM,
    record.strata.foldAmpM,
    record.strata.foldWaveM,
    record.crag.share,
    record.crag.bigBlockM,
    record.crag.order,
    record.crag.keep,
    record.crag.luck,
    record.crag.calm,
    record.crag.chipShare,
    record.crag.benchScaleM,
  ];
  packedCache.set(record, packed);
  return packed;
}

function asPacked(recordOrPacked: RockFaceRecord | readonly number[]): readonly number[] {
  return Array.isArray(recordOrPacked) ? recordOrPacked : packRockSolidRecord(recordOrPacked as RockFaceRecord);
}

function faceKindOf(code: number): RockFaceKind {
  if (code >= 2.5) return 'snow';
  if (code >= 1.5) return 'boulder';
  if (code >= 0.5) return 'column';
  return 'bedrock';
}

// source: SEAMLESS.md coarse-under-fine rule
export function evalRockSolid(
  posM: readonly [number, number, number],
  outlineDistanceM: Metres,
  outlineGrad: readonly [number, number, number],
  pixelM: Metres,
  recordOrPacked: RockFaceRecord | readonly number[],
): RockSolidEval {
  const safePixelM = Math.max(pixelM, 0.0005);
  const packed = asPacked(recordOrPacked);
  const raw = rockSolidEval(posM, outlineDistanceM, outlineGrad, safePixelM, packed);
  const distanceM = raw[0]!;
  const safeStepM = raw[1]!;
  const errorBoundM = raw[2]!;
  return {
    distanceM,
    safeStepM,
    errorBoundM,
    coarseLoweredDistanceM: distanceM + errorBoundM,
    blockId: Math.trunc(raw[3]!) >>> 0,
    bedId: Math.trunc(raw[4]!) >>> 0,
    hardness: clamp(raw[5]!, 0, 1),
    bedUp: clamp(raw[6]!, 0, 1),
    edgeM: Math.max(0, raw[7]!),
    bedThicknessM: Math.max(0.02, raw[8]!),
    freshShare: clamp(raw[9]!, 0, 1),
    columnFace: Math.trunc(raw[10]!) >>> 0,
    faceKind: faceKindOf(raw[11]!),
  };
}

export function normalRockSolid(
  posM: readonly [number, number, number],
  outlineDistanceM: Metres,
  outlineGrad: readonly [number, number, number],
  pixelM: Metres,
  recordOrPacked: RockFaceRecord | readonly number[],
): [number, number, number] {
  const safePixelM = Math.max(pixelM, 0.0005);
  const n = rockSolidNormal(posM, outlineDistanceM, outlineGrad, safePixelM, asPacked(recordOrPacked));
  return [n[0]!, n[1]!, n[2]!];
}

export function sampleRockSolid(
  posM: readonly [number, number, number],
  outlineDistanceM: Metres,
  outlineGrad: readonly [number, number, number],
  pixelM: Metres,
  recordOrPacked: RockFaceRecord | readonly number[],
): RockSolidSample {
  const packed = asPacked(recordOrPacked);
  const evaluated = evalRockSolid(posM, outlineDistanceM, outlineGrad, pixelM, packed);
  const normal = normalRockSolid(posM, outlineDistanceM, outlineGrad, pixelM, packed);
  return { ...evaluated, normal };
}

export function evalRockBoulders(
  posM: readonly [number, number, number],
  groundHeightM: Metres,
  groundGradXY: readonly [number, number],
  pixelM: Metres,
  sizesM: readonly [Metres, Metres, Metres],
  covers: readonly [UnitInterval, UnitInterval, UnitInterval],
  wornShare: UnitInterval,
  roughShare: UnitInterval,
  seed: number,
): RockBoulderEval {
  const raw = rockBouldersEval(
    posM,
    groundHeightM,
    groundGradXY,
    Math.max(pixelM, 0.001),
    sizesM,
    covers,
    wornShare,
    roughShare,
    (seed >>> 0) & 0xffffff,
  );
  return {
    distanceM: raw[0]!,
    safeStepM: raw[1]!,
    stoneId: Math.trunc(raw[2]!) >>> 0,
    sizeM: raw[3]!,
  };
}
