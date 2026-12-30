import { Table } from '../../../../core/memory/table';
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

export const SparkRows = new Table('SPARK', {
  right: ['x', 'y', 'z', 'focal'],
  up: ['x', 'y', 'z', 'wide'],
  ahead: ['x', 'y', 'z', 'high'],
  flow: ['x', 'y', 'z', 'hour'],
  crowd: ['thick', 'pad0', 'pad1', 'inside'],
  look: ['light', 'fall', 'open', 'focus'],
  count: ['many', 'each', 'gather', 'still'],
  boxes: 8,
} as const);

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
  const packedFloats = SparkRows.write({
    right: { x: rows[0][0], y: rows[0][1], z: rows[0][2], focal: focalPx },
    up: { x: rows[1][0], y: rows[1][1], z: rows[1][2], wide: widthPx },
    ahead: { x: rows[2][0], y: rows[2][1], z: rows[2][2], high: heightPx },
    flow: { x: flowDir[0], y: flowDir[1], z: flowDir[2], hour: hourPhase01 },
    crowd: { thick: SPARK.thick, pad0: 0, pad1: 0, inside: inside01 },
    look: { light: SPARK.light, fall: SPARK.fall, open: SPARK.open, focus: SPARK.focus },
    count: { many: BOXES.many, each: BOXES.each, gather: SPARK.gather, still: stillExposure01 },
    boxes,
  });
  return { hourPhase01, stillExposure01, inside01, boxes, packedFloats };
}

export function insideAt(nearRadii: number, wayFraction: number): number {
  const streamHalfWidthRadii = 0.05 + 2.6 * (4 * wayFraction * (1 - wayFraction)) ** 0.85;
  return Math.exp(-((nearRadii / streamHalfWidthRadii) ** 2));
}
