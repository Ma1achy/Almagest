import type { Answer, Spot } from '../../../../universe/address/faces';

export interface LandformHere { readonly id: string; readonly share: number; readonly seed: number; readonly why: string }
export interface Landforms { at(spot: Spot): Answer<readonly LandformHere[]> }

declare module '../../../../universe/address/faces' {
  interface Faces { readonly landforms: Face<Landforms> }
}
