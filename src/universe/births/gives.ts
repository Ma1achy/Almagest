import type { SystemAtMoment } from './types';
export type { RingOriginRecord, SystemAtMoment } from './types';

declare module '../address/faces' {
  interface Faces { readonly births: Face<SystemAtMoment> }
}
