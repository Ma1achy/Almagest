import type { Answer, AnswerFault, Spot } from '../../../universe/address/faces';
import type { PlaceKey } from '../../../universe/address/place-key';
import type { Moment } from '../../../universe/time/clock';
import type { LocalPoint2, UnitDir3 } from '../settlements/units';
import type { FieldPattern } from './parcels';
import type { CropCalendar, CropRecipe, CropStage } from './season';

export interface FieldBoundary {
  readonly address: PlaceKey;
  readonly settlement: PlaceKey;
  readonly settlementCentreM: LocalPoint2;
  readonly ringM: readonly LocalPoint2[];
  readonly centreM: LocalPoint2;
  readonly planAreaM2: number;
  readonly pattern: FieldPattern;
  readonly use: CropRecipe['food'] | 'pasture';
  readonly soilFertility: number;
  readonly grade: number;
  readonly distanceToFreshWaterM: number;
}

export interface FarmRegion {
  readonly address: PlaceKey;
  readonly centre: UnitDir3;
  readonly spanM: number;
  readonly cellM: number;
  readonly cells: readonly FarmCell[];
}

export interface FarmCell {
  readonly address: PlaceKey;
  readonly centreM: LocalPoint2;
  readonly fields: readonly FieldBoundary[];
}

export interface FarmCoverage {
  readonly arableShare: number;
  readonly pastureShare: number;
}

export interface CultivatedLife {
  cropRecipes(spot: Spot): Answer<readonly CropRecipe[]>;
}

export interface FieldSeason {
  readonly stage: CropStage;
  readonly calendar: CropCalendar;
}

interface FoodMovement {
  readonly id: string;
  readonly moment: Moment;
  readonly massG: bigint;
}

export type FarmFoodEvent = FoodMovement & (
  | { readonly kind: 'harvest'; readonly field: PlaceKey; readonly speciesId: string }
  | { readonly kind: 'arrival' | 'departure' | 'loss' | 'ration' }
);

export interface FarmFoodLog {
  readonly from: Moment;
  readonly openingG: bigint;
  readonly capacityG: bigint;
  readonly events: readonly FarmFoodEvent[];
}

export interface FarmFoodSupply {
  foodLog(region: PlaceKey): Answer<FarmFoodLog>;
}

export interface Farmland {
  readonly address: PlaceKey;
  readonly moment: Moment;
  readonly planMoment: Moment;
  readonly radiusM: number;
  readonly abandonedYears: number | null;
  readonly regions: readonly FarmRegion[];
  readonly missing: readonly AnswerFault[];
  at(spot: Spot): Answer<FarmCoverage>;
  crop(field: PlaceKey): Promise<Answer<FieldSeason>>;
}

declare module '../../../universe/address/faces' {
  interface Faces { readonly farmland: Face<Farmland> }
}
