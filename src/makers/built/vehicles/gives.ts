import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { Answer, Spot } from '../../../universe/address/faces';
import type { PlaceKey } from '../../../universe/address/place-key';
import type { Moment } from '../../../universe/time/clock';
import type { CrowdCrossing } from '../ways/crowd-plan';
import type { MovingVehicle } from '../ways/vehicle-traffic';
import type { VehicleWay } from '../ways/vehicle-way';
import type { ChosenVehicle, WorkshopOffer } from './choose';
import type { VehicleAge, VehicleHistory } from './life';
import type { StationKind, VehicleCraft, VehicleMaterial, VehicleMission, VehicleSite } from './record';

export interface CommissionOffer extends Omit<WorkshopOffer, 'craft'> {
  readonly craft: Omit<VehicleCraft, 'material'> & { readonly material: Omit<VehicleMaterial, 'densityKgM3'> };
}

export interface VehicleCommission {
  readonly address: PlaceKey;
  readonly station: PlaceKey;
  readonly mission: Omit<VehicleMission, 'address' | 'crew'>;
  readonly spot: Spot;
  readonly heading: Vec3;
  readonly conditions: Pick<VehicleSite, 'ground' | 'glideHeightM' | 'waterBreathable'> & { readonly airBreathable: boolean };
  readonly offers: readonly CommissionOffer[];
  readonly history: VehicleHistory;
}

export interface TransferStation {
  readonly address: PlaceKey;
  readonly kinds: readonly StationKind[];
}

export interface FreightMovement {
  readonly address: PlaceKey;
  readonly from: PlaceKey;
  readonly to: PlaceKey;
  readonly freightKg: number;
  readonly transferFrom?: PlaceKey;
  readonly notBefore: Moment;
  readonly way: string;
  readonly direction: 1 | -1;
  readonly lane: number;
  readonly gapM: number;
  readonly available: readonly PlaceKey[];
}

export interface VehicleWorks {
  readonly commissions: readonly VehicleCommission[];
  readonly stations: readonly TransferStation[];
  readonly corridors: readonly (VehicleWay & { readonly from: PlaceKey; readonly to: PlaceKey })[];
  readonly crossings: readonly CrowdCrossing[];
  readonly freight: readonly FreightMovement[];
}

export interface NetworkVehicleWorks {
  vehicleWorks(): Answer<VehicleWorks>;
}

export type WhyVehicle =
  | { readonly kind: 'working-design'; readonly address: PlaceKey; readonly design: ChosenVehicle; readonly age: VehicleAge }
  | { readonly kind: 'no-design'; readonly address: PlaceKey; readonly rejected: ChosenVehicle['rejected'] };

export interface LightFlow {
  readonly way: string;
  readonly count: number;
  readonly positionM: Vec3;
  readonly lampInputW: number;
  readonly driveWorkW: number;
}

export interface VehiclePicture {
  readonly count: number;
  readonly flow: readonly LightFlow[];
  readonly carriers: readonly Omit<MovingVehicle, 'parts'>[];
  readonly parts: readonly MovingVehicle[];
}

export interface Vehicles {
  why(address: PlaceKey): Promise<Answer<WhyVehicle>>;
  at(spot: Spot): Answer<VehiclePicture>;
  summary(): Answer<{ readonly moving: number; readonly lanes: number; readonly shipments: number }>;
}

declare module '../../../universe/address/faces' {
  interface Faces { readonly vehicles: Face<Vehicles> }
}
