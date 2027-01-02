import type { Passage } from './water/channels/passage';
import type { Answer, Spot } from '../../../../universe/address/faces';

export interface FormPart {
  readonly name: string;
  readonly heightChangeM?: number;
  readonly widthM?: number;
  readonly dischargeM3S?: number;
  readonly retainedShare?: number;
  readonly ageGyr?: number;
}

export interface LandformHere {
  readonly id: string;
  readonly share: number;
  readonly seed: number;
  readonly why: string;
  readonly parts?: readonly FormPart[];
  readonly passage?: Passage;
}

export interface HeightForm extends Omit<LandformHere, 'share' | 'parts'> {
  readonly parts: readonly [FormPart & { readonly heightChangeM: number }];
}

export interface Landforms { at(spot: Spot): Answer<readonly LandformHere[]> }

declare module '../../../../universe/address/faces' {
  interface Faces { readonly landforms: Face<Landforms> }
}
