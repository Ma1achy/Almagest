import type { CompiledBody } from './record';
import type { MotionWay } from './way';
import type { Answer } from '../../../universe/address/faces';

export interface BodyMotion { readonly body: CompiledBody; readonly way: MotionWay }
export interface Motion { of(individual: string): Answer<BodyMotion> }

declare module '../../../universe/address/faces' {
  interface Faces { readonly motion: Face<Motion> }
}
