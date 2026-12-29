import type { StarAnswer } from './polities';

declare module '../../../../universe/address/faces' {
  interface Faces { readonly civilisations: Face<StarAnswer> }
}
