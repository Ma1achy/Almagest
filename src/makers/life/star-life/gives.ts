import type { StarLifeFace } from './face';

declare module '../../../universe/address/faces' {
  interface Faces { readonly 'star-life': Face<StarLifeFace> }
}
