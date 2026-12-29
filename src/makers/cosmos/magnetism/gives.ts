import type { BodyEnvironment } from './face';

declare module '../../../universe/address/faces' {
  interface Faces { readonly magnetism: Face<BodyEnvironment> }
}
