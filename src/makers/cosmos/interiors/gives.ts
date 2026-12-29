import type { InsideProfile } from './records';

declare module '../../../universe/address/faces' {
  interface Faces { readonly interior: Face<InsideProfile> }
}
