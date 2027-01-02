import type { Gear } from './gear';
import type { Answer, Spot } from '../universe/address/faces';
import type { SpectralBand } from '../core/physics/light/spectrum/bands';
import type { PlaceKey } from '../universe/address/place-key';
import type { LinearLightPicture } from '../engine/render/camera/capture/input';
import type { CapturedPicture, CaptureOptions } from '../engine/render/camera/capture/meter';
import type { InstrumentListing } from '../engine/render/camera/capture/presets';
import type { InstrumentRecord } from '../engine/render/camera/capture/records';
import type { DirectionalSky, DirectionalSkyQuery, ObservingPlanQuery, ObservingPlanResult } from './planner';
import type { NearbyTreeStars } from './scene';
import type { ObservingWeather } from './weather';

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
export interface CaptureRequest {
  readonly picture: LinearLightPicture;
  readonly instrument: InstrumentRecord | string;
  readonly spot?: Spot;
  readonly options?: CaptureOptions;
}
export interface Instruments {
  expose(asked: Exposure): Answer<Exposed>;
  counts(asked: Exposure): Answer<Counts>;
  compare(asked: Comparison): Answer<readonly Counts[]>;
  capture?(asked: CaptureRequest): Promise<Answer<CapturedPicture>>;
  weather?(spot: Spot): Promise<Answer<ObservingWeather>>;
  sky?(asked: DirectionalSkyQuery): Answer<DirectionalSky>;
  plan?(asked: ObservingPlanQuery): Answer<ObservingPlanResult>;
  catalogue?(): readonly InstrumentListing[];
  nearbyStars?(middlePc: readonly [number, number, number], radiusPc: number, most?: number): Promise<Answer<NearbyTreeStars>>;
}
declare module '../universe/address/faces' {
  interface Faces { readonly instruments: Face<Instruments> }
}

declare module '../makers/shared/light/gives' {
  interface LightOf {
    backgroundWm2Sr?(band: SpectralBand, target: PlaceKey, footprintSr: number, spot?: Spot): Answer<number>;
  }
}
