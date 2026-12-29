import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { Answer } from '../../../../universe/address/faces';

export type Sense = 'echo' | 'warmth' | 'laser';
export interface Sensed { readonly atM: Vec3; readonly value: number; readonly unit: string; readonly delayS: number }
export interface Senses { along(sense: Sense, fromM: Vec3, direction: Vec3): Answer<Sensed | null> }

declare module '../../../../universe/address/faces' {
  interface Faces { readonly senses: Face<Senses> }
}
