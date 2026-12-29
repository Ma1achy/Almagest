import type { Stuff } from '../../../core/physics/matter/types';
import type { Vec3 } from '../../../core/physics/frames/coordinates';

export type Rows = readonly number[];
export interface Faces { p: Float32Array; f: Uint32Array; parts?: Uint32Array; cones?: Float32Array }
export interface Bodies extends Faces { box: Float64Array; begin: Uint32Array; first: Uint32Array; list: Uint32Array }
interface Posed { name: string; what: string; stuff?: Stuff; at: Vec3; r: number; rows: [Vec3, Vec3, Vec3]; part: number }
export interface SolidItemAt {
  readonly name: string;
  readonly what: string;
  readonly stuff?: Stuff;
  readonly atM: Vec3;
  readonly basis: [Vec3, Vec3, Vec3];
  readonly size: number;
  readonly mesh: Faces;
  readonly pieces: readonly { readonly name: string; readonly rows?: Rows; readonly part: number }[];
}
export interface Put extends Posed { bodies: Bodies }

export interface Solid<R = object, P = object> {
  estimateMs: number;
  keep?: string;
  of?(r: R): object | null;
  faces(q: object): Faces;
  stuff?(r: R): Stuff;
  at?(p: P, r: R): { rows: Rows; part?: number } | null }
