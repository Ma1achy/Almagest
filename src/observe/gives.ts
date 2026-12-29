import type { Gear } from './gear';
import type { Answer, Spot } from '../universe/address/faces';
import type { SpectralBand } from '../core/physics/light/spectrum/bands';
import type { PlaceKey } from '../universe/address/place-key';
export type { LensEvent, SkyEvents } from '../engine/simulate/light/lens/micro/gives';

export interface ApertureChannel {
  readonly pixels: number;
  readonly sourceShare: number;
  readonly peakShare: number;
}
export interface Readout {
  readonly channels: readonly ApertureChannel[];
  readonly detectorC?: number;
}
export interface Exposure { readonly target: PlaceKey; readonly gear: Gear; readonly exposureS: number; readonly spot?: Spot; readonly readout?: Readout }
export interface Exposed {
  readonly signalE: number;
  readonly skyE: number;
  readonly noiseE: number;
  readonly saturated: boolean;
  readonly darkE?: number;
  readonly readVarianceE2?: number;
}
export interface Counts {
  readonly target: string;
  readonly gear: string;
  readonly exposureS: number;
  readonly photons: number;
  readonly signalE: number;
  readonly shotNoiseE: number;
  readonly collectingAreaM2: number;
  readonly wavelengthRangeNm: readonly [number, number];
  readonly missing: readonly string[];
}
export interface Comparison {
  readonly targets: readonly string[];
  readonly gears: readonly Gear[];
  readonly exposureS: number;
  readonly spot?: Spot;
}
export interface Instruments {
  expose(asked: Exposure): Answer<Exposed>;
  counts(asked: Exposure): Answer<Counts>;
  compare(asked: Comparison): Answer<readonly Counts[]>;
}
declare module '../universe/address/faces' {
  interface Faces { readonly instruments: Face<Instruments> }
}

declare module '../makers/shared/light/gives' {
  interface LightOf {
    backgroundWm2Sr?(band: SpectralBand, target: PlaceKey, footprintSr: number, spot?: Spot): Answer<number>;
  }
}
