import { lightSpeedKmS } from '../../../../core/physics/constants';
import type { Degrees, GravitationalRadii } from '../../../../core/units';
import type { Moment } from '../../../../universe/time/clock';
import type { Vector3 } from './path';
import type { ClusterId } from './mass/cluster';
import type { Switches } from './observer/flight';

export type Bent =
  | { kind: 'path'; holes: { ball: string; suns: number; spin?: Vector3 }[]; group?: number; apart?: number; balls: string[];   at?: string; off?: boolean }
  | { kind: 'cluster'; id: ClusterId; mass: number }
  | { kind: 'flight'; beta: Vector3; left?: number; on?: Partial<Switches>;   world?: string;
    // source: space station study, flight axes in units of 10 m
    station?: { eye: Vector3; sun: Vector3 } }
  | { kind: 'warp'; way: Vector3; speed: number }
  | { kind: 'fall'; suns: number; spin: number; r: GravitationalRadii; above: Degrees; at?: string; still?: boolean }
  | { kind: 'space'; id: string; r: GravitationalRadii; above: Degrees; fall?: boolean;
        beside?: { spin: number; stand: 'rest' | 'carried' | 'turning' | 'fall' } };
export const readsSky = (b: Bent | undefined): boolean => !!b && b.kind !== 'cluster';
export interface BentPlace { id: string; name: string; kind: string; note?: string }
export const SUN_KM = 1.476625;
export const secondsOf = (suns: number) => suns * SUN_KM / lightSpeedKmS;
export type { Moment };
