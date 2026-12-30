import type { Eye } from '../../../makers/shared/small/eyes';
import type { Answer, Spot } from '../../../universe/address/faces';

export const inwardSteps = ['grain', 'fibre', 'cell', 'molecule', 'atom', 'nucleus'] as const;
export type InwardStep = typeof inwardSteps[number];

export type InwardStructure =
  | 'pebble'
  | 'grain'
  | 'crystal'
  | 'fibre'
  | 'cell'
  | 'organelle'
  | 'microbe'
  | 'molecule'
  | 'atom'
  | 'nucleus';

export type InwardSubject =
  | 'rock'
  | 'soil'
  | 'water'
  | 'leaf'
  | 'wood'
  | 'skin'
  | 'shell'
  | 'metal'
  | 'ice'
  | 'air'
  | 'alien';

export interface InwardMotion {
  readonly temperatureK: number;
  readonly viscosityPaS?: number;
  readonly diffusionM2S: number;
  readonly rmsSpeedMS: number;
  readonly vibrationAmplitudeM: number;
  readonly displacementM: readonly [number, number, number];
  readonly speedMS: number;
  readonly law: string;
}

export interface InwardEyeReading {
  readonly eye: Eye;
  readonly label: string;
  readonly resolutionM: number;
  readonly schematic: boolean;
}

export interface InwardShare {
  readonly id: string;
  readonly share: number;
  readonly massKg?: number;
  readonly sizeM?: number;
}

export interface InwardChild {
  readonly address: string;
  readonly step: InwardStep;
  readonly structure: InwardStructure;
  readonly kind: string;
  readonly sizeM: number;
  readonly errorM: number;
  readonly share: number;
  readonly positionM: readonly [number, number, number];
  readonly motion: InwardMotion;
}

export interface InwardStepReading {
  readonly step: InwardStep;
  readonly address: string;
  readonly sizeM: number;
  readonly errorM: number;
  readonly parentOffsetM: number;
  readonly structure: InwardStructure;
  readonly subject: InwardSubject;
  readonly stuffId: string;
  readonly name: string;
  readonly formula?: string;
  readonly element?: string;
  readonly atomicNumber?: number;
  readonly massNumber?: number;
  readonly temperatureK: number;
  readonly eye: InwardEyeReading;
  readonly motion: InwardMotion;
  readonly shares: readonly InwardShare[];
  readonly microbesPerMl?: number;
  readonly cause: string;
  readonly law: string;
  readonly nextStep?: InwardStep;
}

export interface InwardConservation {
  readonly grainShareSum: number;
  readonly elementShareSum: number;
  readonly maxShareDelta: number;
}

export interface InwardWalk {
  readonly originAddress: string;
  readonly subject: InwardSubject;
  readonly stuffId: string;
  readonly steps: readonly InwardStepReading[];
  readonly conserved: InwardConservation;
}

export interface Inward {
  step(sizeM: number): Answer<InwardStepReading>;
  at(spot: Spot): Answer<InwardStepReading>;
  ofAddress(inwardAddress: string): Answer<InwardStepReading>;
  children(inwardAddress: string): Answer<readonly InwardChild[]>;
  walk(fromSizeM: number, toSizeM: number, count?: number): Answer<InwardWalk>;
  why(sizeM: number): Answer<string>;
}

declare module '../../../universe/address/faces' {
  interface Faces { readonly inward: Face<Inward> }
}
