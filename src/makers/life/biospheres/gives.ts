import type { PlaceWeb } from './web';
import type { MindsSummary } from './minds';
import type { Fuels } from './habitat/fuels';
import type { NumbersNow } from './habitat/swings';
import type { Difference } from './losses';
import type { SpeciesFactSheet } from './fact-sheet';
import type { Answer, AnswerFault, Spot } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';
import type { FuelSurvey } from './habitat/fuel-survey';
import type { LifeStage } from './record';

export interface LifeEvolution {
  readonly stage: LifeStage;
  readonly why: string;
  readonly complexLifeSince: Moment | null;
  readonly toolUsers: Answer<readonly ToolUseOrigin[]>;
}

export interface ToolUseOrigin {
  readonly speciesId: string;
  readonly since: Moment;
  readonly evidence?: {
    readonly spot: Spot;
    readonly observed: Moment;
    readonly divergedGyr: number;
    readonly meanWarmthC: number;
    readonly teachers: number;
    readonly grip: string;
    readonly massKg: number;
    readonly learningW: number;
    readonly social: string;
    readonly groupSize: number;
    readonly eatsGM2Yr: number;
    readonly eatenGM2Yr: number;
    readonly generationYr: number;
    readonly generations: number;
  };
}

export interface PeopleLifeHistory {
  readonly complexLifeSince: Moment | null;
  readonly woodShare: number;
  readonly rainMYr: number;
  readonly fossilFuelJ: number | Extract<AnswerFault, { kind: 'part-not-in-yet' }>;
}

export interface Life {
  web(spot: Spot): Answer<PlaceWeb>;
  cover?(spot: Spot): Answer<PlaceWeb['cover']>;
  numbers(spot: Spot, areaM2: number): Answer<MindsSummary>;
  fuels(spot: Spot): Answer<Fuels> | Promise<Answer<Fuels>>;
  fuelSurvey?(): Promise<Answer<FuelSurvey>>;
  history?(): Promise<Answer<PeopleLifeHistory>>;
  readonly evolution?: LifeEvolution;
  inspect?: LifeInspection;
}

interface LifeInspection {
  populations(spot: Spot): Answer<readonly NumbersNow[]>;
  why(spot: Spot, id: string): Answer<SpeciesFactSheet | undefined>;
  gone(spot: Spot, id: string): Answer<readonly Difference[]>;
}

declare module '../../../universe/address/faces' {
  interface Faces { readonly life: Face<Life> }
}
