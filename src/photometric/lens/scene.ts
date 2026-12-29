/** What bends or moves the light of a scene, beside its balls (body/scene.ts, BodyScene.bent), and the ready scenes: the best pictures of the old studies, at their eye. Kept in links as they stand here. */
import type { Moment } from '../../universe/clock';
import type { V3 } from './path';
import type { ClusterId } from './cluster';
import type { Switches } from './flight';
import type { FallingGas } from './gas';

export type Bent =
  /** Holes with nothing of their own to see, and what stands behind them. `group`: closer together than this many times their mass they share one sphere (path/index.ts). `balls`: seen through the bent space, not straight. */
  | { kind: 'path'; holes: { ball: string; suns: number; /** a / m along its axis, system axes. */ spin?: V3 }[]; group?: number; /** How far apart two of them stand, GM/c^2 of both. */ apart?: number; balls: string[]; /** When what passes behind stood where it is first seen, on the clock. */ at?: string; /** Without bending, to compare. */ off?: boolean }
  /** A cluster or a galaxy far off as a lens; `mass`: times its own. The middle of the picture is its middle. */
  | { kind: 'cluster'; id: ClusterId; mass: number }
  /** An eye that moves so fast, of light's speed, on the system's axes. `left`: 1 - speed, where that is under a millionth. */
  | { kind: 'flight'; beta: V3; left?: number; on?: Partial<Switches>; /** The world one flies straight at. */ world?: string;
    /** What stands beside the way, of the old study: a space station (lengths in 10 m), a ringed planet with moons, a star, or an ocean world (their radius 1). Where the eye is from its middle at this moment, along the flight, to the left of it and up; the light on it
     *  comes from `sun`, on the same axes. `to`: what the eye looks at, if not the middle; `across`: how wide the picture is, degrees. `at`: when the eye was there, on the clock: from then on it flies by, and holds the thing in view. */
    pass?: { what: 'station' | 'planet' | 'star' | 'ocean'; eye: V3; sun: V3; to?: V3; across?: number; at?: string; /** Of the ocean world: the way of flight on its own axes, its pole last; along its y when left out. */ way?: V3 } }
  /** The eye at the middle of a warp bubble. Made up. `trip`: it plays, from the moment `at`: a rocket first, then a bubble that grows (films.ts). `look`: degrees from the way of flight. */
  | { kind: 'warp'; way: V3; speed: number; trip?: boolean; at?: string; look?: number }
  /** The eye falls from rest far off into a hole of so many suns, `above` degrees from its pole; now at the radius r, GM/c^2, at the moment `at` of the clock. `still`: without what its own motion does. `gas`: the hole is fed, or starving. `toward`: where it looks first: degrees from the hole round with the spin, degrees up, and how wide the picture is. The system's x is outward, z the pole. */
  | { kind: 'fall'; suns: number; spin: number; r: number; above: number; at?: string; still?: boolean; gas?: FallingGas; toward?: V3; /** The whole fall in half a minute or so, by the old film's way of looking round (films.ts), from the moment `at`. */ film?: boolean }
  /** Any space-time of metric/index.ts, by its name there, seen from r, `above` degrees from the pole. */
  | { kind: 'space'; id: string; r: number; above: number; fall?: boolean;
      /** A spinning hole without a disc instead, and how the eye is beside it: over the same stars, carried round by space, or in a round orbit. */ beside?: { spin: number; stand: 'rest' | 'carried' | 'turning' | 'fall' } };
/** Whether the galaxy round it is seen by direction. */
export const readsSky = (b: Bent | undefined): boolean => !!b && b.kind !== 'cluster';
export interface BentPlace { id: string; name: string; kind: string; /** Said with it wherever it is shown: an invented space, or a lens made stronger than nature's. */ note?: string }
export const SUN_KM = 1.476625;
/** Of one GM/c^3, for the clock of a fall. */
export const secondsOf = (suns: number) => suns * SUN_KM / 299792.458;
/** One unit of length of what stands beside the way, seconds of light: a planet like Saturn, a star like the Sun. The station's is 33 nanoseconds: its pass stands still. */
export const PASS_SECONDS = { station: 0, planet: 6e7 / 299792458, star: 6.957e8 / 299792458, ocean: 6.371e6 / 299792458 };
/** The same, begun at this moment, for what falls or passes. */
export function begun(b: Bent, now: Moment): Bent {
  const at = String(now); if (b.kind === 'fall' || b.kind === 'path' && b.balls.length || b.kind === 'warp' && b.trip) return { ...b, at };
  return b.kind === 'flight' && b.pass && PASS_SECONDS[b.pass.what] ? { ...b, pass: { ...b.pass, at } } : b;
}
export type { Moment };
