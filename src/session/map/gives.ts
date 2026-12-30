import type { Vec3 } from '../../core/physics/frames/coordinates';
import type { Answer, AnswerFault } from '../../universe/address/faces';
import type { PlaceKey } from '../../universe/address/place-key';
import type { AddressedJourney, JourneyOrder } from '../../journey/ship/gives';
import type { MapCamera } from './camera';
import type { TripOrder } from '../../journey/trip/order';
import type { itinerary } from '../../journey/trip/itinerary';

export interface MapViewport { readonly widthPx: number; readonly heightPx: number; readonly most: number }
export interface MapMark {
  readonly address: PlaceKey;
  readonly name: string;
  readonly kind: string;
  readonly brightness: number;
  readonly positionM: Vec3;
  readonly xPx: number;
  readonly yPx: number;
  readonly radiusPx: number;
  readonly depthM: number;
}
export interface MapPath { readonly address: PlaceKey; readonly pointsM: readonly Vec3[] }
export interface MapRoute { readonly itinerary: ReturnType<typeof itinerary>; readonly path: MapPath }
export interface MapCourse { readonly journey: AddressedJourney; readonly path: MapPath }
export interface MapPicture {
  readonly address: PlaceKey;
  readonly camera: MapCamera;
  readonly ruler: { readonly lengthM: number; readonly px: number };
  readonly marks: readonly MapMark[];
  readonly paths: readonly MapPath[];
  readonly missing: readonly AnswerFault[];
  readonly coming: readonly string[];
}
export interface MapOf {
  view(viewport: MapViewport, camera?: MapCamera, overlay?: readonly MapPath[]): Answer<MapPicture>;
  settle(viewport: MapViewport, camera?: MapCamera): Promise<Answer<MapPicture>>;
  pick(viewport: MapViewport, xPx: number, yPx: number, camera?: MapCamera): Answer<MapMark | null>;
  course(from: PlaceKey, order: JourneyOrder, most: number): Promise<Answer<MapCourse>>;
  route(order: TripOrder, most: number): Promise<Answer<MapRoute>>;
}

declare module '../../universe/address/faces' {
  interface Faces { readonly map: Face<MapOf> }
}
