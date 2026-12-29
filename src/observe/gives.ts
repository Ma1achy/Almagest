import type { FramePosition, Vec3 } from '../core/physics/frames/coordinates';
import type { Moment } from '../universe/time/clock';
import type { Gear } from './gear';
import type { Answer } from '../universe/address/faces';

export interface Exposure { readonly target: string; readonly gear: Gear; readonly exposureS: number }
export interface Exposed { readonly signalE: number; readonly skyE: number; readonly noiseE: number; readonly saturated: boolean }
export interface Instruments { expose(asked: Exposure): Answer<Exposed> }
export interface LensEvent { readonly id: string; readonly peak: Moment; readonly einsteinDays: number; readonly impact: number; readonly lensMassSun: number }
export interface SkyEvents { lensing(from: FramePosition, direction: Vec3, solidAngleSr: number, until: Moment): Answer<readonly LensEvent[]> }

declare module '../universe/address/faces' {
  interface Faces { readonly instruments: Face<Instruments>; readonly events: Face<SkyEvents> }
}
