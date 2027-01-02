import type { Solid } from '../../../core/physics/matter/types';
import type { EventStream } from './events';
import type { SoundMedium } from './wave/medium';

export interface SoundSolid extends Solid { readonly asperityM: number; readonly looseShare: number }
export type Numbers = Readonly<Record<string, number>>;

export type RingingShape = 'bar' | 'plate' | 'sphere' | 'membrane';
export type BodyShape = RingingShape | 'ground';

export interface Making {
  readonly out: Float32Array;
  readonly startSample: bigint;
  readonly sampleRateHz: number;
  readonly numbers: Numbers;
  readonly medium: SoundMedium;
  readonly seed: number;
  readonly pulseSeed?: number;
  readonly events?: EventStream;
  readonly shape: BodyShape;
  readonly struck?: SoundSolid;
  readonly striker?: SoundSolid;
}
export const highestHz = (sampleRateHz: number): number => 0.48 * sampleRateHz;
