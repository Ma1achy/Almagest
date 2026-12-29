import type { SystemSpaceWorks } from './levels';

declare module '../../../universe/address/faces' {
  interface Faces { readonly works: Face<SystemSpaceWorks> }
}
