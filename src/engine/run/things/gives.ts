import type { Item } from '../../../makers/shared/records/things';
import type { Answer, Spot } from '../../../universe/address/faces';

export interface ThingHere { readonly address: string; readonly kind: string; readonly heightM: number; readonly item: Item<object, object> }
export interface Things { near(spot: Spot, radiusM: number, most: number): Answer<readonly ThingHere[]> }

declare module '../../../universe/address/faces' {
  interface Faces { readonly things: Face<Things> }
}
