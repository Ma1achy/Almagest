import type { Moment } from '../time/clock';
import type { AgeState, Dated } from './face';

export interface History {
  between(from: Moment, to: Moment): readonly Dated[];
  readonly dates?: readonly Dated[];
  readonly missing?: readonly { readonly kind: 'part-not-in-yet'; readonly what: string }[];
}

declare module '../address/faces' {
  interface Faces { readonly ages: Face<AgeState>; readonly history: Face<History> }
}
