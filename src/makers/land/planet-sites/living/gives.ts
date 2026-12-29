import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { Answer, Spot } from '../../../../universe/address/faces';

export type PlateEdge = 'none' | 'spreading' | 'sinking' | 'sliding' | 'meeting';
export interface CrustPlace { readonly edge: PlateEdge; readonly edgeM: number; readonly heatWm2: number; readonly crustMyr: number; readonly continental: boolean; readonly driftMS: Vec3; readonly nearVent: boolean }
export interface Crust { at(spot: Spot): Answer<CrustPlace> }

declare module '../../../../universe/address/faces' {
  interface Faces { readonly crust: Face<Crust> }
}
