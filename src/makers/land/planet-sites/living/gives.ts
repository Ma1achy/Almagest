import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { Answer, Spot } from '../../../../universe/address/faces';

export type PlateEdge = 'none' | 'spreading' | 'sinking' | 'sliding' | 'meeting';
export interface CrustPlace { readonly edge: PlateEdge; readonly edgeM: number; readonly heatWm2: number; readonly crustMyr: number; readonly continental: boolean; readonly driftMS: Vec3; readonly nearVent: boolean }
export interface SurfaceRecipe {
  readonly land: import('../land/ground/relief').Land;
  readonly radiusM: number;
  readonly weathering: import('../../terrain/history/world').World;
}
export interface Crust { readonly surface?: SurfaceRecipe; at(spot: Spot): Answer<CrustPlace> }

declare module '../../../../universe/address/faces' {
  interface Faces { readonly crust: Face<Crust> }
}
