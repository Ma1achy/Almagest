import type { PlaceMatterRecord } from './place';
import type { Answer, Spot } from '../../../universe/address/faces';

export interface Minerals { at(spot: Spot): Answer<PlaceMatterRecord> }

declare module '../../../universe/address/faces' {
  interface Faces { readonly minerals: Face<Minerals> }
}
