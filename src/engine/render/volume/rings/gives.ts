import type { Vector3 } from '../../../../core/math/vec';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import type { Sends } from '../../../simulate/light/visible-bands';
import type { FlatSpace } from '../../debug-picture/scene';
import type { VolumeBlock } from '../../picture/volume-store';

export interface BallLook {
  readonly known: string;
  readonly inv: number;
  readonly haze: number;
  sends(bands: Bands, kelvin: number): Sends;
}
export interface RingSheet {
  readonly address: string;
  readonly innerRadii: number;
  readonly outerRadii: number;
  readonly kept: readonly VolumeBlock[];
  rows(first: (key: string) => number | undefined): VolumeBlock;
}
export interface PlanetRings {
  readonly radiusM: number;
  sheets(wm2PerNmgy: Vector3, look: BallLook | undefined): readonly RingSheet[];
}
export interface RingedSpace extends FlatSpace {
  ballLook?: BallLook;
  rings?: PlanetRings;
}
