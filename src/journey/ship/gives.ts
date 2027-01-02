import type { Moment } from '../../universe/time/clock';
import type { Frame, Vec3 } from '../../core/physics/frames/coordinates';
import type { Seconds } from '../../core/units';
import type { Answer, PlaceAsked } from '../../universe/address/faces';
import type { PlaceKey } from '../../universe/address/place-key';
import type { Journey, Place } from './record';
import type { TransferLeg } from '../../makers/built/space-works/ship';

export interface AddressedJourney extends Journey {
  readonly from: Place & { readonly address: PlaceKey };
  readonly to: Place & { readonly address: PlaceKey };
  readonly reference: PlaceKey;
}

export type JourneyOrder = { readonly to: PlaceKey } & (
  | { readonly mode: 'coast'; readonly land?: boolean; readonly eyeHeightM?: number }
  | { readonly mode: 'burn'; readonly accelerationMps2: number }
  | { readonly mode: 'warp'; readonly durationS: Seconds }
);

export interface PoweredEndpoints {
  readonly reference: PlaceKey;
  readonly fromM: Readonly<Vec3>;
  readonly toM: Readonly<Vec3>;
}
export type LocateCourse = (from: PlaceAsked, to: PlaceKey) => Promise<Answer<PoweredEndpoints>>;
export type FlightFramesAt = (asked: PlaceAsked) => Promise<Answer<{ readonly reference: Frame; readonly scene: Frame }>>;

export interface JourneyFix {
  readonly address: PlaceKey;
  readonly moment: string;
  readonly positionM: Vec3;
  readonly velocityMps: Vec3;
  readonly heading: Vec3;
  readonly look: Vec3;
  readonly up: Vec3;
  readonly outsideS: Seconds;
  readonly aboardS: Seconds;
  readonly piece: string;
}

export interface Journeys {
  readonly now: readonly Journey[];
  plan(order: JourneyOrder): Promise<Answer<AddressedJourney>>;
  at(journey: AddressedJourney, when: Moment): Answer<JourneyFix>;
  arc(journey: AddressedJourney, from: Moment, to: Moment, most: number): Answer<readonly Vec3[]>;
  arcM(journey: Journey, from: Moment, to: Moment, most: number): readonly Vec3[];
  transfer(to: PlaceKey): Promise<Answer<TransferLeg>>;
}

declare module '../../universe/address/faces' {
  interface Faces { readonly journeys: Face<Journeys> }
}
