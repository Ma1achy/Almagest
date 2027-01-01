import type { FileFault } from '../../../../core/loading/held-file';
import { BoundedMap } from '../../../../core/memory/cache';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import type { BallLight } from '../../../simulate/light/ball-reflection';
import type { FlatSpace } from '../../debug-picture/scene';
import type { NamedRows } from '../../picture/named-rows';

export interface BallLook {
  readonly known: string;
  readonly inv: number;
  readonly haze: number;
  readonly fault?: FileFault;
  light(bands: Bands, kelvin: number): BallLight | undefined;
}
// source: ESTIMATE, planets with rings that an eye sees at once
export const ballLooks = new BoundedMap<string, BallLook>(16);

export interface RingSheet {
  readonly address: string;
  readonly innerRadii: number;
  readonly outerRadii: number;
  readonly rows: NamedRows;
}
export interface RingedSpace extends FlatSpace {
  rings?: { readonly radiusM: number; readonly sheets: readonly RingSheet[] };
}
