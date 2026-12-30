import type { Sources } from './deposits';
import type { Stuff } from '../../core/physics/matter/substances/tables/numbers';
import type { SurfaceRecipe } from '../../engine/simulate/matter/patterns';
import type { RoughSolid } from '../../engine/simulate/matter/surface/solid';
import type { Answer, PlaceAsked, Spot } from '../../universe/address/faces';

export interface StuffAsked { readonly id: string; readonly temperatureK?: number; readonly pressurePa?: number }
export interface GroundSample {
  readonly recipe: SurfaceRecipe;
  readonly grainM?: number;
  readonly sound: RoughSolid;
  readonly wet: number;
  readonly kelvin: number;
  readonly age: number;
  readonly why: string;
  readonly waterReturn?: readonly [number, number, number];
  readonly minerals: Readonly<Record<string, number>>;
}
export interface Substances {
  readonly evidence?: Sources['evidence'];
  readonly deposits?: Sources['deposits'];
  readonly missingEdits?: string;
  arrange?(row: SurfaceRecipe): SurfaceRecipe;
  at(spot: Spot): Answer<GroundSample>;
  stuff(asked: StuffAsked): Answer<Stuff>;
  material(name: string): Answer<SurfaceRecipe>;
  atDeposits?(asked: PlaceAsked): Promise<Answer<Substances>>;
  withEdits?(asked: PlaceAsked): Promise<Answer<Substances>>;
}

declare module '../../universe/address/faces' {
  interface Faces { readonly substances: Face<Substances> }
}
