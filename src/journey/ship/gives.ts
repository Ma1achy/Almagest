import type { Moment } from '../../universe/time/clock';
import type { Vec3 } from '../../core/physics/frames/coordinates';
import type { Journey } from './record';

export interface Journeys { readonly now: readonly Journey[]; arcM(journey: Journey, from: Moment, to: Moment, most: number): readonly Vec3[] }

declare module '../../universe/address/faces' {
  interface Faces { readonly journeys: Face<Journeys> }
}
