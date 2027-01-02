import type { Vec3 } from '../../core/physics/frames/coordinates';
import type { Answer, AnswerFault, Spot } from '../../universe/address/faces';
import type { PlaceKey } from '../../universe/address/place-key';
import type { Moment } from '../../universe/time/clock';

export type StandKind = 'shore' | 'rim' | 'floor' | 'overlook' | 'ridge' | 'pass' | 'plain' | 'water-edge';
export type LensKind = 'wide' | 'normal' | 'medium' | 'telephoto';
export type DayPart = 'dawn' | 'morning' | 'midday' | 'afternoon' | 'golden-hour' | 'dusk' | 'twilight' | 'night';

export type RareEventKind =
  | 'eclipse'
  | 'double-sun'
  | 'giant-in-sky'
  | 'golden-hour'
  | 'raking-light'
  | 'lightning'
  | 'storm-front'
  | 'lenticular-cloud'
  | 'valley-fog'
  | 'rainbow-light'
  | 'upper-clouds'
  | 'dust-wall'
  | 'water-mirror'
  | 'breaking-surf'
  | 'rapids-falls'
  | 'ice-edge'
  | 'rock-passage'
  | 'young-world'
  | 'dying-star';

export interface ViewStand {
  readonly kind: StandKind;
  readonly eyeM: Vec3;
  readonly groundHeightM: number;
  readonly heightAboveGroundM: number;
  readonly forward: Vec3;
  readonly up: Vec3;
  readonly bearingDeg: number;
  readonly pitchDeg: number;
  readonly targetM: Vec3;
  readonly targetDistanceM: number;
}

export interface ViewLens {
  readonly kind: LensKind;
  readonly fovYDeg: number;
  readonly focalLengthMm: number;
  readonly subjectFillShare: number;
  readonly fitScore: number;
}

export interface ViewHour {
  readonly moment: Moment;
  readonly offsetS: number;
  readonly localSolarHour: number | null;
  readonly solarElevationDeg: number | null;
  readonly crossLightDeg: number | null;
  readonly dayPart: DayPart | 'unknown';
}

export interface ScoreBreakdown {
  readonly total: number;
  readonly light: number | null;
  readonly depth: number;
  readonly shape: number;
  readonly rare: number;
  readonly liked: boolean;
}

export interface ViewCause {
  readonly factor: 'light' | 'depth' | 'shape' | 'rare' | 'stand' | 'lens';
  readonly score: number | null;
  readonly reading: string;
  readonly detail: string;
}

export interface RareEvent {
  readonly kind: RareEventKind;
  readonly strength: number;
  readonly label: string;
  readonly detail: string;
}

export interface ViewUnavailable {
  readonly face: string;
  readonly fault: AnswerFault;
}

export interface ViewMark {
  readonly id: string;
  readonly address: PlaceKey;
  readonly worldAddress: PlaceKey;
  readonly direction: Vec3;
  readonly latitudeDeg: number;
  readonly longitudeDeg: number;
  readonly cellM: number;
  readonly stand: ViewStand;
  readonly lens: ViewLens;
  readonly hour: ViewHour;
  readonly score: ScoreBreakdown;
  readonly events: readonly RareEvent[];
  readonly causes: readonly ViewCause[];
  readonly reason: string;
}

export interface ViewHourReading {
  readonly hour: ViewHour;
  readonly score: ScoreBreakdown;
  readonly events: readonly RareEvent[];
}

export interface ViewOfferQuery {
  readonly most?: number;
  readonly cellM?: number;
  readonly around?: Spot;
  readonly radiusM?: number;
  readonly spanHours?: number;
}

export interface ViewSpotQuery extends Spot {
  readonly forward?: Vec3;
  readonly bearingDeg?: number;
  readonly fovYDeg?: number;
  readonly eyeHeightM?: number;
  readonly spanHours?: number;
}

export interface GoodViews {
  readonly address: PlaceKey;
  readonly radiusM: number;
  readonly dayS: number;
  readonly unavailable: readonly ViewUnavailable[];
  offers(query?: ViewOfferQuery): Promise<Answer<readonly ViewMark[]>>;
  at(spot: ViewSpotQuery): Promise<Answer<ViewMark>>;
  scoreNow(spot: Spot): Answer<number>;
  hoursAt(spot: ViewSpotQuery): Promise<Answer<readonly ViewHourReading[]>>;
}

declare module '../../universe/address/faces' {
  interface Faces { readonly 'good-views': Face<GoodViews> }
}
