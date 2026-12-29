import type { ClimateSample } from './sample';
import type { Answer, Spot } from '../../../universe/address/faces';

export interface Climate { at(spot: Spot): Answer<ClimateSample> }

declare module '../../../universe/address/faces' {
  interface Faces { readonly climate: Face<Climate> }
}
