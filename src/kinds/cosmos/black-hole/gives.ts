import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { PrimordialPopulation } from '../../../makers/cosmos/holes/primordial';
import type { Feeding } from '../../../makers/cosmos/holes/feeding';
import type { Lobes } from '../../../makers/cosmos/holes/lobes';
import type { HoleDisc } from '../../../universe/systems/stars/feeding/hole-disc';
import type { ringOf } from './ring';
import type { AnswerFault } from '../../../universe/address/faces';
import type { PlaceKey } from '../../../universe/address/place-key';
import type { DiscState } from '../../../universe/systems/stars/hole';
import type { Metres } from '../../../core/units';
import type { Hole } from '../../../makers/cosmos/discs/gives';

type Missing = Extract<AnswerFault, { kind: 'part-not-in-yet' }>;
export type HoleRecord = {
  readonly address: PlaceKey;
  readonly kind: 'stellar' | 'nucleus' | 'primordial';
  readonly atPc?: Vec3;
  readonly massKg: number;
  readonly gravityRadiusM: Metres;
  readonly eddingtonRatio?: number;
  readonly discState?: DiscState;
  readonly history?: readonly Feeding[];
  readonly lobes?: Lobes;
  readonly disc?: HoleDisc;
  readonly ring?: ReturnType<typeof ringOf>;
  readonly companions?: readonly PlaceKey[];
  readonly donors?: readonly { readonly address: PlaceKey; readonly rateKgS: number }[];
} & ({ readonly light: Hole } | { readonly missing: readonly [Missing, ...Missing[]] });

export interface Holes { readonly holes: readonly HoleRecord[]; readonly population?: PrimordialPopulation }

declare module '../../../universe/address/faces' {
  interface Faces { readonly 'hole-records': Face<Holes> }
}
