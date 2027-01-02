import type { WorldPast, WorldState } from './past/record';
import type { Answer } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';
import type { InsideProfile } from './records';

export interface AddressedWorldPast extends WorldPast {
  stateAt(moment: Moment): Answer<WorldState>;
}

declare module '../../../universe/address/faces' {
  interface Faces { readonly interior: Face<InsideProfile>; readonly worldPast: Face<AddressedWorldPast> }
}
