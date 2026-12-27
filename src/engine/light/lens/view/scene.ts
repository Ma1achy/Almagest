/** What bends or moves the light of a scene, beside its balls (engine/worlds/scene.ts, BodyScene.bent), and the ready scenes: the best pictures of the old studies, at their eye. Kept in links as they stand here. */
import type { Moment } from '../../../../universe/time/clock';
import type { V3 } from '../path';
import type { ClusterId } from '../mass/cluster';
import type { Switches } from './flight';

export type Bent =
  /** Holes with nothing of their own to see, and what stands behind them. `group`: closer together than this many times their mass they share one sphere (engine/light/lens/path/index.ts). `balls`: seen through the bent space, not straight. */
  | { kind: 'path'; holes: { ball: string; suns: number; /** a / m along its axis, system axes. */ spin?: V3 }[]; group?: number; /** How far apart two of them stand, GM/c^2 of both. */ apart?: number; balls: string[]; /** When what passes behind stood where it is first seen, on the clock. */ at?: string; /** Without bending, to compare. */ off?: boolean }
  /** A cluster or a galaxy far off as a lens; `mass`: times its own. The middle of the picture is its middle. */
  | { kind: 'cluster'; id: ClusterId; mass: number }
  /** An eye that moves so fast, of light's speed, on the system's axes. `left`: 1 - speed, where that is under a millionth. */
  | { kind: 'flight'; beta: V3; left?: number; on?: Partial<Switches>; /** The world one flies straight at. */ world?: string;
    /** The old study's space station beside the way: where the eye is from its middle, 10 m, along the flight, to the left of it and up, at this moment; the light on it comes from `sun`, on the same axes. */ station?: { eye: V3; sun: V3 } }
  /** The eye at the middle of a warp bubble. Made up. */
  | { kind: 'warp'; way: V3; speed: number }
  /** The eye falls from rest far off into a hole of so many suns, `above` degrees from its pole; now at the radius r, GM/c^2, at the moment `at` of the clock. `still`: without what its own motion does. The system's x is outward, z the pole. */
  | { kind: 'fall'; suns: number; spin: number; r: number; above: number; at?: string; still?: boolean }
  /** Any space-time of engine/light/lens/metric/index.ts, by its name there, seen from r, `above` degrees from the pole. */
  | { kind: 'space'; id: string; r: number; above: number; fall?: boolean;
      /** A spinning hole without a disc instead, and how the eye is beside it: over the same stars, carried round by space, or in a round orbit. */ beside?: { spin: number; stand: 'rest' | 'carried' | 'turning' | 'fall' } };
/** Whether the galaxy round it is seen by direction. */
export const readsSky = (b: Bent | undefined): boolean => !!b && b.kind !== 'cluster';
export interface BentPlace { id: string; name: string; kind: string; /** Said with it wherever it is shown: an invented space, or a lens made stronger than nature's. */ note?: string }
export const SUN_KM = 1.476625;
/** Of one GM/c^3, for the clock of a fall. */
export const secondsOf = (suns: number) => suns * SUN_KM / 299792.458;
export type { Moment };
