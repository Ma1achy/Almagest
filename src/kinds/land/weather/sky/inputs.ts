import type { Answer } from '../../../../universe/address/faces';
import type { Vector3 } from '../../../../core/math/vec';
import type { ReservedSky } from '../../../../engine/render/volume/clouds/reserve';
import type { Storm } from '../core';
import type { SheetAt, VolAt } from '../march/sky';
import type { Grown } from '../columns/pages';

export interface SkyInputs extends ReservedSky {
  readonly fine: Float32Array;
  readonly land: Float32Array;
  readonly fineWide: number;
  readonly landWide: number;
  readonly hours: number;
  readonly radiusKm: number;
  readonly storms: readonly Storm[];
  readonly grown: Grown;
  readonly windows: readonly { page: number; x: number; y: number; cyclones: Float32Array<ArrayBuffer> }[];
  readonly sheets: readonly SheetAt[];
  readonly vols: readonly VolAt[];
  readonly eye: Vector3;
  readonly star: Vector3;
}

declare module '../../../../engine/render/volume/clouds/gives' {
  interface Clouds {
    skyInputs?(seen: SkySeen, air?: readonly SkyAirStrip[]): Generator<void, Answer<SkyInputs>>;
  }
}
