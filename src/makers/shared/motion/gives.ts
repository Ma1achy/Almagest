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
export interface MotionOnGround extends BodyMotion {
  readonly frame: MotionFrame;
  readonly environment: EnvironmentSpec;
  readonly wind: WindField;
  heightAt(xM: number, yM: number): Answer<number>;
}
export interface Motion {
  of(individual: string): Answer<BodyMotion>;
  at(individual: BodyAsked, way: MotionWay): Answer<MotionOnGround>;
  posed(individual: string): Answer<MotionOnGround>;
}

declare module '../../../universe/address/faces' {
  interface Faces { readonly motion: Face<Motion> }
}
