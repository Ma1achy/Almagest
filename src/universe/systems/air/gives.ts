import type { Body, StarSystem } from '../record';

export interface PlanetNow { readonly system: StarSystem; readonly body: Body; readonly gravityMS2: number; readonly airPa: number; readonly airShares: Readonly<Record<string, number>>; readonly meanK: number }

declare module '../../address/faces' {
  interface Faces { readonly planet: Face<PlanetNow> }
}
