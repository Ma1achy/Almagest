import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { Stuff } from '../../../core/physics/matter/types';
import type { Body, Cave, Group, Mover, Put } from './space';
import type { Answer, Spot } from '../../../universe/address/faces';
import type { WaterReading } from '../../../makers/land/waters/face';
import type { Relief } from './ground/triangles';
import type { Visitor, Wish } from './visitor';

export interface Stopped { readonly atM: Vec3; readonly normal: Vec3; readonly what: string; readonly stuffId: string; readonly stuff?: Stuff }
export interface LandContact { readonly groups: readonly Group[]; readonly caves: readonly Cave[]; readonly movers?: readonly Mover[] }
export interface ContactGround {
  readonly dry?: true;
  readonly relief: Relief;
  nearby(atM: Vec3, radiusM: number): Answer<LandContact>;
}
export interface Contact {
  readonly missing?: readonly string[];
  near(atM: Vec3, radiusM: number): Answer<LandContact & { readonly puts: readonly Put[] }>;
  sweep(atM: Vec3, wayM: Vec3, radiusM: number): Answer<Stopped | null>;
  sweepBody(atM: Vec3, wayM: Vec3, body: Body): Answer<Stopped | null>;
  step(who: Visitor, wish: Wish, gravityMS2: number, eyesM?: number): Answer<Visitor>;
  waterAt(spot: Spot): Answer<WaterReading>;
}

declare module '../../../universe/address/faces' {
  interface Faces { readonly contact: Face<Contact> }
}
