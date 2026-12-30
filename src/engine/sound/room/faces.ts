import type { FramePosition } from '../../../core/physics/frames/coordinates';
import type { Bands8 } from '../../../makers/shared/sound/wave/bands';
import type { Numbers } from '../../../makers/shared/sound/making';
import type { SoundEvent } from '../../../makers/shared/sound/events';
import type { SoundRecord } from '../../../makers/shared/sound/records/form';
import type { GroundState } from '../../simulate/matter/surface/solid';
import type { Stuffs } from '../hear';
import type { SoundMedium } from '../../../makers/shared/sound/wave/medium';

export { BAND_HZ } from '../../../makers/shared/sound/wave/bands';
export type { SoundMedium };
export type Bands = Bands8;
export type Metres = number;
export type Seconds = number;
export type Hertz = number;
export type Pascals = number;
export type Decibels = number;
export type Vec3Mps = readonly [number, number, number];
export type UnitVec3 = readonly [number, number, number];

export const SOUND_KINDS = ['interface', 'craft', 'weather', 'animals', 'music', 'voices'] as const;
export type SoundKind = typeof SOUND_KINDS[number];
export interface SoundMake {
  law: string;
  numbers: Numbers;
  seed: number;
  stuffs?: Stuffs;
  ground?: GroundState;
  gravityMs2?: number;
  events?: readonly SoundEvent[];
  record?: SoundRecord;
  count?: number;
  pressureScale?: number;
}
export interface Source { address: string; kind: SoundKind; place: FramePosition; velocity: Vec3Mps; reach: Metres; power: Bands; facing?: UnitVec3; make: SoundMake }

export type PathWay = 'straight' | 'edge' | 'bent' | 'through' | 'bounce';
export interface Path { from: Source['address']; delay: Seconds; gain: Bands; direction: UnitVec3; shift: number; order: number; way?: PathWay; distanceM?: Metres }
export interface Tail { energy: readonly Bands[]; stepS: Seconds; directionShare: number; direction?: UnitVec3; size: Metres }

export interface Facing { forward: UnitVec3; up: UnitVec3 }
export interface PinnaShape { scale: number; depth: number; fold: number }
export interface EarBody { headRadiusM: Metres; earDistanceM: Metres; earBackRad?: number; shoulder?: number; pinna?: PinnaShape }
export interface Ears { place: FramePosition; velocity: Vec3Mps; facing: Facing; body: EarBody }

export type OutputMode = 'stereo' | 'mono' | 'headphones';
export interface SoundScene { sources: readonly Source[]; paths?: readonly Path[]; tail?: Tail | null; ears: Ears; medium: SoundMedium | null }
export interface SoundSpeed { readonly soundMps: number }
