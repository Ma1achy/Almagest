import type { Vec3 } from '../../../core/physics/frames/coordinates';

export interface Hole { readonly massSun: number; readonly spin: number; readonly axis: Vec3; readonly eddington: number; readonly torusCover: number; readonly jetPowerW: number; readonly jetLengthKpc: number }

declare module '../../../universe/address/faces' {
  interface Faces { readonly holes: Face<Hole> }
}
