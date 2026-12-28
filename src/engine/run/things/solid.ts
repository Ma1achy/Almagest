import type { Stuff } from '../../../core/physics/matter/types';

export type Rows = readonly number[];
export interface Faces { p: Float32Array; f: Uint32Array; parts?: Uint32Array; cones?: Float32Array }

export interface Solid<R = object, P = object> {
  estimateMs: number;
  keep?: string;
  of?(r: R): object | null;
  faces(q: object): Faces;
  stuff?(r: R): Stuff;
  at?(p: P, r: R): { rows: Rows; part?: number } | null }
