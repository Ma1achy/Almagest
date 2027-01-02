import type { BodyAsked } from '../../life/creatures/gives';
import type { CompiledBody, EnvironmentSpec } from './record';
import type { MotionWay } from './way';
import type { WindField } from './wind';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { Answer } from '../../../universe/address/faces';

export interface BodyMotion { readonly body: CompiledBody; readonly way: MotionWay }
export interface MotionFrame {
  readonly originM: Vec3;
  readonly axes: readonly [Vec3, Vec3, Vec3];
}
export interface MotionInAir extends BodyMotion {
  readonly frame: MotionFrame;
  readonly environment: EnvironmentSpec;
  readonly wind: WindField;
}
export interface MotionOnGround extends MotionInAir { heightAt(xM: number, yM: number): Answer<number> }
export interface Motion {
  of(individual: string): Answer<MotionInAir>;
  at(individual: BodyAsked, way: MotionWay): Promise<Answer<MotionOnGround>>;
  posed(individual: string): Promise<Answer<MotionOnGround>>;
}

declare module '../../../universe/address/faces' {
  interface Faces { readonly motion: Face<Motion> }
}
