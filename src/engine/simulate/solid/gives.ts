import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { Cave, Group } from './space';
import type { Answer } from '../../../universe/address/faces';

export interface Stopped { readonly atM: Vec3; readonly normal: Vec3; readonly what: string; readonly stuffId: string }
export interface Contact {
  near(atM: Vec3, radiusM: number): Answer<{ readonly groups: readonly Group[]; readonly caves: readonly Cave[] }>;
  sweep(atM: Vec3, wayM: Vec3, radiusM: number): Answer<Stopped | null>;
}

declare module '../../../universe/address/faces' {
  interface Faces { readonly contact: Face<Contact> }
}
