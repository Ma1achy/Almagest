import type { FootContactState } from './footholds';
import type { WindField } from '../../../makers/shared/motion/wind';
import { PI } from '../../../makers/shared/motion/det';
import type { CompiledBody } from '../../../makers/shared/motion/record';
import type { GaitState } from '../../../makers/shared/motion/gait';

export type MotionLevel = 'mark' | 'coarse' | 'full';

export type Unreached =
  | { kind: 'foot' | 'grasp'; chainId: string; shortM: number }
  | { kind: 'look'; chainId: string; offRad: number }
  | { kind: 'wheel'; chainId: string; gapM: number };

export interface LevelChoice {
  level: MotionLevel;
  errorM: number;
  errorPx: number;
  detailBlend: number;
}

export interface PosedJoint {
  index: number;
  id: string;
  parentIndex: number;
  worldPosM: [number, number, number];
  worldEndM: [number, number, number];
  worldRot: [number, number, number, number];
  localRot: [number, number, number, number];
  radiusM: number;
  limitMarginRad: number;
}

export interface SolvedFoot extends FootContactState {
  solvedWorldPosM: [number, number, number];
  ikShortfallM: number;
}

export interface MotionTarget {
  key: string;
  role: 'look' | 'grasp' | 'landing';
  worldPosM: [number, number, number];
  originWorldM: [number, number, number];
}

export interface MotionCost {
  jointsSolved: number;
  ikIterations: number;
  groundSamples: number;
  oscillatorModes: number;
  windowSteps: number;
  bytes: number;
}

export interface PoseOptions {
  level?: MotionLevel;
  distanceM?: number;
  focalPx?: number;
  maxErrorPx?: number;
  wind?: WindField;
}

export interface SurfaceGridState {
  readonly id: string;
  readonly level: MotionLevel;
  readonly cols: number;
  readonly rows: number;
  readonly positionsM: Float32Array;
  readonly normals: Float32Array;
  readonly workVertices: number;
  readonly errorM: number;
}

export const UNREACHED_M = 1e-3;
export const UNREACHED_RAD = 0.02;

export function unreachedText(u: Unreached): string {
  switch (u.kind) {
    case 'foot':
    case 'grasp': return `${u.kind} ${u.chainId} is ${(u.shortM * 1000).toFixed(1)} mm short`;
    case 'look': return `${u.chainId} looks ${((u.offRad * 180) / PI).toFixed(0)} deg off`;
    case 'wheel': return `${u.chainId} stands ${(u.gapM * 1000).toFixed(1)} mm off the ground`;
  }
}

export const gaitReason = (body: CompiledBody, gait: GaitState, gravityMps2: number): string =>
  `Froude ${gait.froude.toFixed(3)} (v=${gait.speedMps.toFixed(2)} m/s, h=${body.hipHeightM.toFixed(2)} m, ` +
  `g=${gravityMps2.toFixed(2)} m/s^2) -> '${gait.name}', stride ${gait.strideM.toFixed(2)} m, duty ${gait.duty.toFixed(2)}`;
