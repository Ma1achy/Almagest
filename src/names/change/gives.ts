import type { ChangeRecord, ChangeValue } from './record';
import type { GroundTileDiff } from '../place/ground-tile';

export const AS_MADE = 'as made';

export interface Changes { readonly version: number; readonly state: string; readonly tileDates?: readonly (bigint | undefined)[]; readonly placements?: readonly ChangeRecord[]; readonly records: readonly ChangeRecord[]; value(key: string): ChangeValue | undefined; tile(face: number, level: number, i: number, j: number): GroundTileDiff | undefined }

declare module '../../universe/address/faces' {
  interface Faces { readonly changes: Face<Changes> }
}
