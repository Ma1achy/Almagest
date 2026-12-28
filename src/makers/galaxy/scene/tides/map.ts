import type { Fraction, SolarMassesPerPc2 } from '../../laws/types';
import type { VtPlace } from '../placement';

export type Vec3 = [number, number, number];
export type Mat3 = Float64Array;

export type RelaxRole = 'star' | 'gas';

export interface MapSample {
  x: Vec3;
  J: Mat3;
  stretch: number;
  unbound: boolean;
  tidal?: Fraction;
  relax?: Fraction;
  Jflow?: Mat3;
  Jrelax?: Mat3;
  shock?: Fraction;
  compressionPerYr?: number;
}

export function newMapSample(): MapSample {
  return { x: [0, 0, 0], J: new Float64Array(9), stretch: 1, unbound: false };
}

export interface DeformationMap {
  readonly place?: VtPlace;
  readonly kind: 'rigid' | 'tidal';
  readonly scale: number;
  readonly tailAgeYr: number;
  map(px: number, py: number, pz: number, hot: boolean, out: MapSample, positionOnly?: boolean,
    role?: RelaxRole, seed?: number): void;
  flowPoint?(px: number, py: number, pz: number, out: Vec3): void;
  cellSize?(px: number, py: number): number;
  readonly starsStay?: boolean;
  readonly smooth?: boolean;
  readonly molecularAt?: SolarMassesPerPc2;
  readonly dustRemaining?: number;
}
