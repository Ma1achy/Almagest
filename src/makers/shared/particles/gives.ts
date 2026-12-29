import type { ParticleSourceRecord } from './types';
import type { Answer, Spot } from '../../../universe/address/faces';

export interface Particles { sources(spot: Spot, radiusM: number): Answer<readonly ParticleSourceRecord[]> }

declare module '../../../universe/address/faces' {
  interface Faces { readonly particles: Face<Particles> }
}
