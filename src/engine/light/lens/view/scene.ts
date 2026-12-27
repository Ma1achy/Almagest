import type { Moment } from '../../../../universe/time/clock';
import type { Vector3 } from '../path';
import type { ClusterId } from '../mass/cluster';
import type { Switches } from './flight';

export type Bent =
  | { kind: 'path'; holes: { ball: string; suns: number;   spin?: Vector3 }[]; group?: number; /** How far apart two of them stand, GM/c^2 of both. */ apart?: number; balls: string[];   at?: string;   off?: boolean }
  | { kind: 'cluster'; id: ClusterId; mass: number }
  | { kind: 'flight'; beta: Vector3; left?: number; on?: Partial<Switches>;   world?: string;
    /** The old study's space station beside the way: where the eye is from its middle, 10 m, along the flight, to the left of it and up, at this moment; the light on it comes from `sun`, on the same axes. */ station?: { eye: Vector3; sun: Vector3 } }
  | { kind: 'warp'; way: Vector3; speed: number }
  /** The eye falls from rest far off into a hole of so many suns, `above` degrees from its pole; now at the radius r, GM/c^2, at the moment `at` of the clock. `still`: without what its own motion does. The system's x is outward, z the pole. */
  | { kind: 'fall'; suns: number; spin: number; r: number; above: number; at?: string; still?: boolean }
  | { kind: 'space'; id: string; r: number; above: number; fall?: boolean;
        beside?: { spin: number; stand: 'rest' | 'carried' | 'turning' | 'fall' } };
export const readsSky = (b: Bent | undefined): boolean => !!b && b.kind !== 'cluster';
export interface BentPlace { id: string; name: string; kind: string;   note?: string }
export const SUN_KM = 1.476625;
export const secondsOf = (suns: number) => suns * SUN_KM / 299792.458;
export type { Moment };
