import { phase, rate, type Moment } from '../../../../universe/time/clock';
import type { Vec3 } from '../growth/surface-noise';

// source: cloud/star-life spark.ts nested repeating cubic octaves around co-moving observer inside the Petrova stream.
export const BOXES = {
  many: 8,
  each: 52000,
  side: 7,
  grow: 1.62,
  tile: 8,
} as const;

export const SPARK = {
  light: 120,
  fall: 1.12,
  open: 0.0125,
  focus: 40,
  most: 40,
  gather: 0.945,
  thick: 0.0075,
} as const;

const ONE_HOUR_RATE = rate(3600);

const wrapCoordinate = (coordM: number, periodM: number): number =>
  coordM - Math.floor(coordM / periodM) * periodM;

export interface SparkState {
  readonly hourPhase01: number;
  readonly stillExposure01: number;
  readonly inside01: number;
  readonly boxes: Float32Array<ArrayBuffer>;
  readonly packedFloats: Float32Array<ArrayBuffer>;
}

export function sparkStateAt(
  eyeM: Vec3,
  rows: readonly [Vec3, Vec3, Vec3],
  focalPx: number,
  widthPx: number,
  heightPx: number,
  flowDir: Vec3,
  inside01: number,
  now: Moment,
  exposureStepS = 0,
): SparkState {
  const boxes = new Float32Array(4 * BOXES.many);
  for (let level = 0; level < BOXES.many; level++) {
    const sideM = BOXES.side * BOXES.grow ** level;
    const tileM = BOXES.tile * sideM;
    boxes.set(
      [wrapCoordinate(eyeM[0], tileM), wrapCoordinate(eyeM[1], tileM), wrapCoordinate(eyeM[2], tileM), sideM],
      4 * level,
    );
  }
  const hourPhase01 = phase(now, ONE_HOUR_RATE);
  const stillExposure01 = 1 - Math.min(1, Math.max(0, (Math.abs(exposureStepS) - 0.2) / 1.8));
  const packedFloats = new Float32Array(4 * 15);
  packedFloats.set([rows[0][0], rows[0][1], rows[0][2], focalPx], 0);
  packedFloats.set([rows[1][0], rows[1][1], rows[1][2], widthPx], 4);
  packedFloats.set([rows[2][0], rows[2][1], rows[2][2], heightPx], 8);
  packedFloats.set([flowDir[0], flowDir[1], flowDir[2], hourPhase01], 12);
  packedFloats.set([SPARK.thick, 0, 0, inside01], 16);
  packedFloats.set([SPARK.light, SPARK.fall, SPARK.open, SPARK.focus], 20);
  packedFloats.set([BOXES.many, BOXES.each, SPARK.gather, stillExposure01], 24);
  packedFloats.set(boxes, 28);
  return { hourPhase01, stillExposure01, inside01, boxes, packedFloats };
}

export function insideAt(nearRadii: number, wayFraction: number): number {
  const streamHalfWidthRadii = 0.05 + 2.6 * (4 * wayFraction * (1 - wayFraction)) ** 0.85;
  return Math.exp(-((nearRadii / streamHalfWidthRadii) ** 2));
}
