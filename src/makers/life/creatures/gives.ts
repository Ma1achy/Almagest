import type { GrownBody } from './growth/types';
import type { Answer, Spot } from '../../../universe/address/faces';

export interface BodyAsked { readonly species: string; readonly individual: number; readonly ageShare: number; readonly spot: Spot }
export interface Bodies { grown(asked: BodyAsked): Answer<GrownBody> }

declare module '../../../universe/address/faces' {
  interface Faces { readonly bodies: Face<Bodies> }
}
