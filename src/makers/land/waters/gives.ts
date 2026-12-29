import type { WaterReading } from './face';
import type { Answer, Spot } from '../../../universe/address/faces';

export interface Waters { at(spot: Spot): Answer<WaterReading> }

declare module '../../../universe/address/faces' {
  interface Faces { readonly waters: Face<Waters> }
}
