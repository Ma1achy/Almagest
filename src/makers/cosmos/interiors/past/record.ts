import type { Result } from '../../../../core/result';
import type { AnswerFault } from '../../../../universe/address/faces';
import type { Body, Make, StarSystem } from '../../../../universe/systems/record';
import type { Moment } from '../../../../universe/time/clock';
import type { TectonicRegime } from '../records';
import type { WorldBubble } from '../../magnetism/records';

export interface PastAsked {
  readonly system: StarSystem;
  readonly body: Body;
}

export interface Space {
  readonly radiusM: number;
  readonly xuvLossKgS: number;
  readonly windLossKgS: number;
  readonly fieldT: number;
  readonly shield: WorldBubble['shieldKind'];
}

export type SpaceAt = (moment: Moment) => Promise<Result<Space | null, AnswerFault>>;

export type SpaceThen = (ageGyr: number) => Space | null;

export type SeaState = 'none' | 'liquid' | 'ice' | 'vapour';

export interface Totals {
  readonly magmaKm3: number;
  readonly airLostPa: number;
  readonly waterLostKg: number;
  readonly gasLostKg: number;
}

export interface Rates {
  readonly magmaKm3Yr: number;
  readonly airPaPerS: number;
  readonly waterKgS: number;
  readonly gasKgS: number;
}

export interface WorldState {
  readonly ageGyr: number;
  readonly moment: Moment;
  readonly surface: Make;
  readonly lightWm2: number;
  readonly warmthK: number;
  readonly airPa: number;
  readonly airLostPa: number;
  readonly sea: SeaState;
  readonly waterKg: number;
  readonly seaDepthM: number;
  readonly gasShare: number;
  readonly radiusM: number;
  readonly heatWm2: number;
  readonly tectonics: TectonicRegime;
  readonly plateSpeedMmYr: number;
  readonly magmaKm3Yr: number;
  readonly crustM: number;
  readonly coreRadiusM: number;
  readonly innerCoreM: number;
  readonly iceShellM: number;
  readonly dynamo: boolean;
  readonly fieldT: number;
  readonly shield: WorldBubble['shieldKind'] | 'not-formed';
}

export interface PastEvent {
  readonly ageGyr: number;
  readonly moment: Moment;
  readonly field?: 'sea' | 'air' | 'tectonics';
  readonly what: string;
  readonly why: string;
}

export type PastFault =
  | { readonly kind: 'before-birth'; readonly ageGyr: number }
  | { readonly kind: 'beyond-law'; readonly ageGyr: number; readonly mostGyr: number }
  | { readonly kind: 'no-orbit' }
  | { readonly kind: 'gone'; readonly ageGyr: number; readonly why: string }
  | { readonly kind: 'no-inside'; readonly why: string }
  | { readonly kind: 'face'; readonly fault: AnswerFault };

export interface WorldPast {
  readonly bornAgeGyr: number;
  readonly todayAgeGyr: number;
  at(moment: Moment): Result<WorldState, PastFault>;
  atAge(ageGyr: number): Result<WorldState, PastFault>;
  events(untilGyr?: number): Result<readonly PastEvent[], PastFault>;
}
