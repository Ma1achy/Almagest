import type { WorldPast } from './past/record';
import type { InsideProfile } from './records';

declare module '../../../universe/address/faces' {
  interface Faces { readonly interior: Face<InsideProfile>; readonly worldPast: Face<WorldPast> }
}
