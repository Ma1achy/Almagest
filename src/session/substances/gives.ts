import type { Stuff } from '../../core/physics/matter/substances/tables/numbers';
import type { MaterialRow } from '../../core/physics/matter/types';
import type { Answer } from '../../universe/address/faces';

export interface StuffAsked { readonly id: string; readonly temperatureK?: number; readonly pressurePa?: number }
export interface Substances {
  stuff(asked: StuffAsked): Answer<Stuff>;
  material(name: string): Answer<MaterialRow>;
}

declare module '../../universe/address/faces' {
  interface Faces { readonly substances: Face<Substances> }
}
