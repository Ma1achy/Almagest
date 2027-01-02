import type { AbilityId } from '../settlements/development/abilities';
import type { Flows } from './economy';
import type { Shipment } from './trade';

export interface Ground {
  readonly ore: boolean;
  readonly wood: boolean;
  readonly coal: boolean;
  readonly nativeMetal: boolean;
  readonly vents: boolean;
  readonly shell: boolean;
  readonly salt: boolean;
}
export interface Town {
  readonly address: string;
  readonly heads: number;
  readonly region: number;
  readonly atM: readonly [number, number];
  readonly ground: Ground;
}
export interface Works {
  readonly town: string;
  readonly making: string;
  readonly place: string;
  readonly hands: number;
  readonly workHoursDay: number;
  readonly powerW: number;
  readonly waterKgDay: number;
  readonly toolsKg: number;
  readonly batchesDay: number;
  readonly gives: Readonly<Record<string, number>>;
}
export interface Stock { readonly good: string; readonly kg: number; readonly needKgDay: number; readonly priceHoursKg: number }
export interface TownEconomy {
  readonly town: Town;
  readonly works: readonly Works[];
  readonly stocks: readonly Stock[];
  readonly madeKgDay: Readonly<Record<string, number>>;
  readonly consumedKgDay: Readonly<Record<string, number>>;
  readonly shortKgDay: Readonly<Record<string, number>>;
}
export interface Economy {
  readonly elapsedYears: number;
  readonly heads: number;
  readonly able: ReadonlySet<AbilityId>;
  readonly towns: readonly TownEconomy[];
  readonly flows: Flows;
  readonly shipments: readonly Shipment[];
  readonly cannotNext: readonly { readonly ability: AbilityId; readonly why: string }[];
  readonly placement: 'sites' | 'ranked';
}
export interface Goods { at(townAddress: string): TownEconomy | undefined; readonly all: Economy }
