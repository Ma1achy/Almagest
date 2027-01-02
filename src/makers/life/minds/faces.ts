import type { Moment } from '../../../universe/time/clock';
import type { Vec3M } from './math';

export interface ClimateReading {
  readonly kelvin: number;
  readonly rainMmPerDay: number;
  readonly daylightShare: number;
  readonly yieldKgCm2Yr: number;
}

export interface PlaceClimate {
  readonly daySteps: bigint;
  readonly yearSteps: bigint;
  at(xM: number, yM: number, time: Moment): ClimateReading;
}

export interface PlaceGround {
  readonly sideM: number;
  readonly openShare: number;
  heightM(xM: number, yM: number): number;
  foodShare(xM: number, yM: number): number;
  /** All open ground feeds alike: its food share is one. */
  readonly feedsEvenly?: true;
  openAt(xM: number, yM: number): boolean;
  drinkingPlaces?(homeM: Vec3M, reachM: number, time: Moment): readonly DrinkingPlace[];
}

export interface DrinkingPlace {
  readonly name: string;
  readonly bankM: readonly [number, number];
}

export interface Blocked { readonly placeM: readonly [number, number]; readonly radiusM: number }

export interface PlaceWay {
  readonly lengthM: number;
  readAtDistanceM(distanceM: number): { readonly positionM: Vec3M; readonly direction: Vec3M };
}

export interface PlaceWays { between(fromM: Vec3M, toM: Vec3M, blocked: readonly Blocked[]): PlaceWay }

export type HappeningKind = 'storm' | 'frost' | 'bloom' | 'danger';

export interface PlaceHappening {
  readonly id: string;
  readonly kind: HappeningKind;
  readonly start: Moment;
  readonly end: Moment;
  readonly placeM: readonly [number, number];
  readonly radiusM: number;
  readonly strength: number;
  readonly label: string;
}

export interface HappeningsFace { between(start: Moment, end: Moment): readonly PlaceHappening[] }

export interface PlaceFaces {
  readonly climate: PlaceClimate;
  readonly ground: PlaceGround;
  readonly ways: PlaceWays;
  readonly happenings: HappeningsFace;
}
