import type { Stuff } from '../../../core/physics/matter/types';
import type { Moment } from '../../../universe/time/clock';
import type { Vec3 } from '../../../core/physics/frames/coordinates';

export type Rows = readonly number[];
export interface Faces { p: Float32Array; f: Uint32Array; parts?: Uint32Array; cones?: Float32Array }
export interface Bodies extends Faces { box: Float64Array; begin: Uint32Array; first: Uint32Array; list: Uint32Array }
interface Posed { name: string; what: string; stuff?: Stuff; at: Vec3; r: number; rows: [Vec3, Vec3, Vec3]; part: number }
interface SolidPose { readonly atM: Vec3; readonly basis: [Vec3, Vec3, Vec3] }

export interface SolidItemAt extends SolidPose {
  readonly name: string;
  readonly what: string;
  readonly stuff?: Stuff;
  readonly poseAt?: (moment: Moment) => SolidPose;
  readonly size: number;
  readonly mesh: Faces;
  readonly pieces: readonly { readonly name: string; readonly rows?: Rows; readonly part: number }[];
}
export interface Put extends Posed {
  readonly bodies: Bodies;
  readonly mover?: { readonly address: string; pose(step: number): { at: Vec3; turn: [Vec3, Vec3, Vec3] } };
}

export interface Solid<R = object, P = object> {
  estimateMs: number;
  keep?: string;
  of?(r: R): object | null;
  faces(q: object): Faces;
  scene?(q: object): string | undefined;
  opening?(q: object): Iterable<undefined>;
  stuff?(r: R): Stuff;
  at?(p: P, r: R): { rows: Rows; part?: number } | null }
