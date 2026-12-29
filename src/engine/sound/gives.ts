import type { SoundWorld } from './world';
import type { SoundRecord } from '../../makers/shared/sound/records/form';
import type { Vec3 } from '../../core/physics/frames/coordinates';
import type { Answer, Spot } from '../../universe/address/faces';

export interface SoundSource { readonly address: string; readonly record: SoundRecord; readonly atM: Vec3; readonly powerW: number }
export interface Sound { readonly world: SoundWorld; sources(spot: Spot, radiusM: number, most: number): Answer<readonly SoundSource[]> }

declare module '../../universe/address/faces' {
  interface Faces { readonly sound: Face<Sound> }
}
