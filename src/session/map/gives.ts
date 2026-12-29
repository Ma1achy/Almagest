import type { Vec3 } from '../../core/physics/frames/coordinates';
import type { Answer, AnswerFault } from '../../universe/address/faces';
import type { PlaceKey } from '../../universe/address/place-key';
import type { AddressedJourney, JourneyOrder } from '../../journey/ship/gives';

export interface MapSign { readonly address: string; readonly name: string; readonly kind: string; readonly brightness: number }
export interface MapViewport { readonly widthPx: number; readonly heightPx: number; readonly most: number }
export interface MapMark extends MapSign {
  readonly positionM: Vec3;
  readonly xPx: number;
  readonly yPx: number;
  readonly radiusPx: number;
  readonly depthM: number;
}
export interface MapPath { readonly address: PlaceKey; readonly pointsM: readonly Vec3[] }
export interface MapCourse { readonly journey: AddressedJourney; readonly path: MapPath }
export interface MapPicture {
  readonly address: PlaceKey;
  readonly marks: readonly MapMark[];
  readonly paths: readonly MapPath[];
  readonly missing: readonly AnswerFault[];
}
export interface MapOf {
  signs(most: number): readonly MapSign[];
  view(viewport: MapViewport): Answer<MapPicture>;
  pick(viewport: MapViewport, xPx: number, yPx: number): Answer<MapMark | null>;
  course(from: PlaceKey, order: JourneyOrder, most: number): Promise<Answer<MapCourse>>;
}

declare module '../../universe/address/faces' {
  interface Faces { readonly map: Face<MapOf> }
}
