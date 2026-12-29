import type { CauseStep } from '../../engine/render/frame/choice';
import type { Named } from '../../names/name';
import type { Answer, AnswerFault, PlaceAsked } from '../../universe/address/faces';

export interface Reading { readonly what: string; readonly value: number; readonly unit: string }
export interface FactStep extends CauseStep, PlaceAsked {
  readonly numbers: readonly Reading[];
  readonly reasons: readonly string[];
  readonly fault?: AnswerFault;
}
export interface FactPreview {
  readonly address: string;
  readonly name: Named;
  readonly tags: readonly string[];
  readonly numbers: readonly Reading[];
}
export interface MissingFact {
  readonly address: string;
  readonly stage: string;
  readonly fault: AnswerFault;
}
export interface Facts extends FactPreview, PlaceAsked {
  readonly number: string | null;
  readonly nearby: readonly FactPreview[];
  readonly unavailable?: readonly MissingFact[];
  why(what: string): Answer<readonly FactStep[]>;
}

declare module '../../universe/address/faces' {
  interface Faces { readonly facts: Face<Facts> }
}
