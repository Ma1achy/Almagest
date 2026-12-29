import type { DriveKind, Support, VehicleMaterial, VehicleMedium } from '../kit/parts';
export type { DriveKind, Support, SurfaceSupport, VehicleDrive, VehicleLaw, VehicleMaterial, VehicleMedium, VehicleRefusal, VehicleSite } from '../kit/parts';
import type { Fitting } from '../kit/parts';
import type { PlaceKey } from '../../../universe/address/place-key';

export type StationKind = 'port' | 'station' | 'field' | 'yard';

export interface CrewBody {
  readonly massKg: number;
  readonly occupiedHeightM: number;
  readonly occupiedWidthM: number;
  readonly reachM: number;
  readonly limbs: number;
  readonly breath: 'air' | 'water';
}

export interface VehicleMission {
  readonly address: PlaceKey;
  readonly medium: VehicleMedium;
  readonly cargoKg: number;
  readonly cargoM3: number;
  readonly occupants: number;
  readonly crew: CrewBody;
  readonly distanceM: number;
  readonly cruiseMps: number;
}

export interface VehicleCraft {
  readonly material: VehicleMaterial;
  readonly maxLengthM: number;
  readonly maxWidthM: number;
  readonly maxHeightM: number;
  readonly otherDryMassKg: number;
  readonly cargoHeightM: number;
  readonly lifeSupport?: { readonly breathable: CrewBody['breath']; readonly enduranceS: number; readonly inputW: number };
  readonly lampInputW: number;
}

export type VehiclePartKind = Support['kind'] | 'frame' | 'crew-place' | 'load-place' | 'controls' | 'door' | 'lamp' |
  'sail' | 'screw' | 'drivetrain' | 'nozzle' | 'cabin';
export interface VehiclePart {
  readonly kind: VehiclePartKind;
  readonly count: number;
  readonly widthM?: number;
  readonly heightM?: number;
  readonly radiusM?: number;
  readonly areaM2?: number;
  readonly positionM?: readonly [number, number, number];
}

export interface VehicleReading {
  readonly fittings?: readonly Fitting[];
  readonly address: PlaceKey;
  readonly medium: VehicleMedium;
  readonly material: VehicleMaterial;
  readonly crew: CrewBody;
  readonly occupants: number;
  readonly cargoKg: number;
  readonly cargoM3: number;
  readonly dimensions: { readonly lengthM: number; readonly widthM: number; readonly heightM: number };
  readonly parts: readonly VehiclePart[];
  readonly support: Support;
  readonly drive: DriveKind;
  readonly station: StationKind;
  readonly massKg: number;
  readonly speedMps: number;
  readonly distanceM: number;
  readonly durationS: number;
  readonly rangeM: number | 'unbounded';
  readonly inputW: number;
  readonly workW: number;
  readonly heatW: number;
  readonly thrustN: number;
  readonly draughtM?: number;
  readonly liftN?: number;
  readonly contactPa?: number;
  readonly maximumGradeTan?: number;
  readonly movement: {
    readonly turnsPerM: number;
    readonly shaftRevsPerS?: number;
    readonly lampInputW: number;
    readonly driveWorkW: number;
  };
}
