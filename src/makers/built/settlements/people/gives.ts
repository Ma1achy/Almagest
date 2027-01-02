import type { Goods } from '../../goods/shape';
import type { StarAnswer } from './polities';
import type { Dwellers } from './dweller-face';

declare module '../../../../universe/address/faces' {
  interface Faces { readonly civilisations: Face<StarAnswer>; readonly goods: Face<Goods>; readonly dwellers: Face<Dwellers> }
}
