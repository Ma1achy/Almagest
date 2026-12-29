import type { Vec3 } from '../../core/physics/frames/coordinates';
import type { StarPlace } from '../address';
import type { Moment } from '../time/clock';
import type { AgeState, Dated } from './face';

export interface CatalogueStar {
  readonly address: string;
  readonly place: StarPlace;
  readonly atPc: Vec3;
  readonly massSun: number;
  readonly ageGyr: number;
  readonly ironDex: number;
  readonly lightLsunR: number;
  readonly progenitorMassSun?: number;
}

export interface History {
  between(from: Moment, to: Moment): readonly Dated[];
  readonly dates?: readonly Dated[];
  readonly missing?: readonly { readonly kind: 'part-not-in-yet'; readonly what: string }[];
}

declare module '../address/faces' {
  interface Faces { readonly ages: Face<AgeState>; readonly history: Face<History> }
}
