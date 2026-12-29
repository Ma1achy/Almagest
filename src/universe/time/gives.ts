import type { Moment } from './clock';
import type { TimeMode } from '../ages/seen';
import type { Answer } from '../address/faces';

export interface OneClock { readonly mode: TimeMode; seen(address: string): Answer<Moment> }

declare module '../address/faces' {
  interface Faces { readonly clock: Face<OneClock> }
}
