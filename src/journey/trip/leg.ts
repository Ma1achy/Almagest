import type { Vec3 } from '../../core/physics/frames/coordinates';

export type LegKind = 'walk' | 'launch' | 'transfer' | 'escape' | 'cruise' | 'capture' | 'orbit';

// source: how long each part is watched, a choice of presentation in seconds
export const WATCHED_S: Readonly<Record<LegKind, number>> = { walk: 30, launch: 30, transfer: 45, escape: 20, cruise: 45, capture: 30, orbit: 15 };

export interface TripBurn {
  readonly atS: number;
  readonly durationS: number;
  readonly dvMps: number;
  readonly what: string;
}
export interface TripPass {
  readonly atS: number;
  readonly what: string;
  readonly distanceM?: number;
}
export interface LegAt {
  readonly star: 0 | 1;
  readonly positionM: Vec3;
  readonly ahead: Vec3;
  readonly up: Vec3;
}
export interface Leg {
  readonly kind: LegKind;
  readonly says: string;
  readonly startS: number;
  readonly durationS: number;
  readonly aboardS: number;
  readonly burns: readonly TripBurn[];
  readonly passes: readonly TripPass[];
  at(tS: number): LegAt;
  watchedAt?(share: number): number;
  aboardAt?(tS: number): number;
}

export const timed = <T extends { readonly atS: number }>(list: readonly T[], startS: number): T[] => list.map(item => ({ ...item, atS: item.atS + startS }));
