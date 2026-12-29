import type { Answer, Spot } from '../../../universe/address/faces';

export interface Machine { readonly design: string; readonly seed: number; readonly massKg: number; readonly powerW: number; readonly wear: number }
export interface Machines { near(spot: Spot, radiusM: number, most: number): Answer<readonly { readonly address: string; readonly machine: Machine }[]> }

declare module '../../../universe/address/faces' {
  interface Faces { readonly machines: Face<Machines> }
}
