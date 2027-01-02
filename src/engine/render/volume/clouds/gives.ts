import type { Vector3 } from '../../../../core/math/vec';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import type { Incident } from '../../../../makers/shared/light/gives';
import type { Answer, Box, Spot } from '../../../../universe/address/faces';
import type { Moment } from '../../../../universe/time/clock';
import type { VolumeBoundRecord } from '../march/layout';

export interface AtmosphericBox extends Box {
  readonly radiusM?: number;
  readonly giant?: boolean;
}

export interface CloudBrick {
  readonly cells: readonly [number, number, number];
  readonly waterKgM3: Float32Array;
  readonly iceShare: Float32Array;
  readonly extinctionPerKm: Float32Array;
  readonly dustOpticalDepth: Float32Array;
  readonly rainPerKm: Float32Array;
  readonly radiusUm: Float32Array;
  readonly refractiveIndex: Float32Array;
  readonly cover: Float32Array;
}

export type Medium = { readonly [K in Exclude<keyof CloudBrick, 'cells'>]: number };

export interface CloudLight extends Incident {
  readonly surroundings?: { groundNmgy: Vector3 };
  readonly internalNmgySr?: Vector3;
  readonly echoes?: number;
}

export interface CloudColumn {
  readonly surfaceReflection?: number;
  readonly varying?: boolean;
  readonly fogDepthM?: number;
  readonly up: Vector3;
  readonly surfaceM: number;
  readonly topM: number;
  readonly cellM: number;
  readonly boundariesM: readonly number[];
  floorM?(spot: Spot): Answer<number>;
  nearby?(spot: Spot): Answer<CloudColumn>;
  empty?(lowM: number, highM: number): boolean;
  sample(lowM: number, highM: number, direction?: Vector3, widthM?: number): Medium;
  incident(heightM: number, bands: Bands, eyeM?: Vector3): Answer<CloudLight>;
}

export interface SkySeen {
  readonly up: Vector3;
  readonly ahead: Vector3;
  readonly set: number;
  readonly sharp: number;
  readonly roomy?: boolean;
  // source: sky/plan.ts, no cell of this sky is laid finer, for no pixel shows it; not given where its room is the limit
  readonly texelKm?: number;
}

export interface SkyBand {
  readonly first: number;
  readonly end: number;
  readonly words: Uint32Array<ArrayBuffer>;
  readonly limits: Float32Array<ArrayBuffer>;
}

export interface SkyAssembly {
  readonly pages: readonly { readonly size: number; readonly bands: readonly SkyBand[] }[];
  readonly flowKmH: Vector3;
}

export interface SkyClimate {
  readonly hours: number;
  readonly spinRadS: number;
  readonly gravityMS2: number;
}

export interface SkyAirStrip {
  readonly row: number;
  readonly radiusM: number;
  readonly pressuresPa: Float64Array;
  readonly surface: Float32Array;
  readonly fields: Float32Array;
  readonly land: Float32Array;
}

export interface Clouds {
  // source: OURS, the weather of a whole globe is one for every eye over it, so it is read in strips beside one another and handed to each sky
  skyAir?(strip: number): Generator<void, Answer<SkyAirStrip & SkyClimate>>;
  // source: OURS, what every sky of this hand needs and no other hand can give is made while others read the air
  skyReady?(): Generator<void, Answer<void>>;
  sky?(seen: SkySeen, air?: readonly SkyAirStrip[], assembly?: SkyAssembly): Generator<void, Answer<VolumeBoundRecord | undefined>>;
  readonly finestM?: number;
  readonly widestM?: number;
  // source: OURS, the one box that gives all of a small cloud; what it gave before stands until the next has come, in whatever box that is
  holds?(centreM: Vector3, reachM: number): boolean;
  readonly moment?: Moment;
  brick(box: AtmosphericBox, cellM: number): Answer<CloudBrick>;
  column(spot: Spot): Answer<CloudColumn>;
  volume?(box: AtmosphericBox, eyeM: Vector3, bands: Bands, cellM: number): Answer<VolumeBoundRecord | undefined>;
}

declare module '../../../../universe/address/faces' {
  interface Faces { readonly clouds: Face<Clouds> }
}
