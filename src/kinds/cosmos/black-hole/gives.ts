import type { AnswerFault } from '../../../universe/address/faces';
import type { PlaceKey } from '../../../universe/address/place-key';
import type { DiscState } from '../../../universe/systems/stars/hole';
import type { Metres } from '../../../core/units';
import type { Hole } from '../../../makers/cosmos/discs/gives';

type Missing = Extract<AnswerFault, { kind: 'part-not-in-yet' }>;
export type HoleRecord = {
  readonly address: PlaceKey;
  readonly kind: 'stellar' | 'nucleus';
  readonly massKg: number;
  readonly gravityRadiusM: Metres;
  readonly eddingtonRatio?: number;
  readonly discState?: DiscState;
  readonly donors?: readonly { readonly address: PlaceKey; readonly rateKgS: number }[];
} & ({ readonly light: Hole } | { readonly missing: readonly [Missing, ...Missing[]] });

export interface Holes { readonly holes: readonly HoleRecord[] }

declare module '../../../universe/address/faces' {
  interface Faces { readonly 'hole-records': Face<Holes> }
}
