import type { SystemAtMoment } from './types';

declare module '../address/faces' {
  interface Faces { readonly births: Face<SystemAtMoment> }
}
