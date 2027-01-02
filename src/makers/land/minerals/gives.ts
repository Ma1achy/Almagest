import type { PlaceMatterRecord } from './place';
import type { WorldMineralProfile } from './world-profile';
import type { Answer, Spot } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';
import type { MineralGround, MiningCraft } from './availability';

export interface MineralReserves {
  readonly waterShare: number;
  readonly arableShare: number;
  readonly oreRichness: number;
  readonly uraniumKg: number;
  readonly reliefM: number;
}

export interface MineralSurvey extends MineralReserves {
  readonly address: string;
  readonly moment: string;
  readonly landM2: number;
  readonly arableEquivalentM2: number;
  readonly reachableOreKg: Readonly<Record<string, number>>;
  readonly regions: readonly (MineralGround & { readonly address: string })[];
  readonly missing: readonly { readonly kind: 'part-not-in-yet'; readonly what: string }[];
}

export interface BurialReach {
  readonly recoverableShare: number;
  readonly heatJPerKgC: number;
  readonly why: string;
}

export interface Minerals {
  readonly bodyId: string;
  readonly radiusM: number;
  readonly profile: WorldMineralProfile;
  at(spot: Spot): Answer<PlaceMatterRecord>;
  groundResources?(spot: Spot, craft: MiningCraft): Answer<MineralGround>;
  survey?(craft: MiningCraft): Answer<MineralSurvey>;
  reserves?(): Answer<MineralReserves>;
  burialReach?(spot: Spot, buriedAt: Moment): Answer<BurialReach>;
}

declare module '../../../universe/address/faces' {
  interface Faces { readonly minerals: Face<Minerals> }
}
