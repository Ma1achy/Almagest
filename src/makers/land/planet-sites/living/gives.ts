import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { Answer, Spot } from '../../../../universe/address/faces';
import type { SurfacePast } from '../../../cosmos/interiors/past/surface';
import type { Crust as CrustGrid } from './crust';
import type { Planet } from './record';

export type PlateEdge = 'none' | 'spreading' | 'sinking' | 'sliding' | 'meeting';
export interface CrustPlace { readonly edge: PlateEdge; readonly edgeM: number; readonly heatWm2: number; readonly crustMyr: number; readonly continental: boolean; readonly driftMS: Vec3; readonly nearVent: boolean }
export interface SurfaceRecipe {
  readonly land: import('../land/ground/relief').Land;
  readonly radiusM: number;
  readonly weathering: import('../../terrain/history/world').World;
  readonly past?: SurfacePast;
  readonly planet?: Planet;
}
export interface WorldLand {
  readonly recipe?: SurfaceRecipe;
  readonly past?: SurfacePast;
  readonly meanRadiusM: number;
}
// source: OURS, what a whole world sends back and where its surface lies, from the shares its own ground holds
export interface GroundMean {
  readonly heightM: number;
  readonly seaShare: number;
  // of the land alone, one in all
  readonly substances: readonly { readonly id: string; readonly share: number }[];
}
export interface Crust { readonly surface?: SurfaceRecipe; readonly grid?: CrustGrid; at(spot: Spot): Answer<CrustPlace> }

declare module '../../../../universe/address/faces' {
  interface Faces { readonly crust: Face<Crust>; readonly 'world-land': Face<WorldLand>; readonly 'ground-mean': Face<GroundMean> }
}
