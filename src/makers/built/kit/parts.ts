import type { SpectralLine } from '../../../core/physics/light/spectrum/bands';
import type { Vector3 } from '../../../core/physics/matter/types';
import type { Foundation, Held } from './hold';
import type { Moment } from '../../../universe/time/clock';
import type { VehicleHistory } from './life';
import type { Motor, Power } from './power';

export type Bearing = Support['kind'] | 'ground' | 'rail' | 'spin' | 'tether' | 'orbit' | 'held' | 'hung' | 'afloat';
export type Source = DriveKind | 'fire' | 'light-sail';
export type Role = 'shell' | 'hull' | 'frame' | 'deck' | 'floor' | 'opening' | 'lock' | 'support' | 'drive'
  | 'store' | 'joint' | 'control' | 'lamp' | 'radiator' | 'place' | 'collector' | 'shield' | 'tool';

export interface Slots {
  readonly mount?: number;
  readonly passage?: number;
  readonly places?: number;
  readonly loadN?: number;
  readonly shaftW?: number;
  readonly powerW?: number;
  readonly heatW?: number;
  readonly energyJ?: number;
  readonly volumeM3?: number;
}

export interface Attachment {
  readonly toPartId: string;
  readonly loadN: number;
  readonly capacityN: number;
}

export interface LampLine extends SpectralLine {
  readonly beam?: { readonly axis: Vector3; readonly halfAngleRad: number };
}

export interface Beat {
  readonly sound: string;
  readonly periodS: number;
  readonly frequencyHz: number;
  readonly durationS: number;
  readonly loudness: number;
  readonly phase?: number;
}

export interface Fitting<Shape = unknown> {
  readonly id: string;
  readonly role: Role;
  readonly count: number;
  readonly needs: Slots;
  readonly gives: Slots;
  readonly materialId?: string;
  readonly since?: Moment;
  readonly habits?: readonly string[];
  readonly massKg?: number;
  readonly rejectedW?: number;
  readonly thermalisedW?: number;
  readonly centreM?: Vector3;
  readonly foundation?: Foundation;
  readonly support?: Bearing;
  readonly source?: Source;
  readonly motor?: Motor;
  readonly joints?: readonly Attachment[];
  readonly stress?: { readonly workingPa: number; readonly limitPa: number; readonly modulusPa?: number };
  readonly clearance?: { readonly widthM: number; readonly heightM: number };
  readonly service?: { readonly material: VehicleMaterial; readonly history: VehicleHistory };
  readonly shape?: Shape;
  readonly lines?: readonly LampLine[];
  readonly sound?: readonly Beat[];
}

export interface BuildAt {
  readonly moment: Moment;
  readonly built: Moment;
  readonly stocks?: ReadonlySet<string>;
  readonly habits?: ReadonlySet<string>;
  readonly body?: { readonly occupiedWidthM: number; readonly occupiedHeightM: number };
}

export interface Assembly<Shape> extends Power {
  readonly parts: readonly Fitting<Shape>[];
  readonly massKg: number;
  readonly needs: Slots;
  readonly gives: Slots;
  readonly held: ReadonlyMap<string, Held>;
  readonly lampInputW: number;
  readonly lines: readonly LampLine[];
  readonly strain: ReadonlyMap<string, number>;
  readonly sound: readonly (Beat & { readonly cycleShare: number })[];
}

export type VehicleMedium = 'ground' | 'rail' | 'snow' | 'water' | 'underwater' | 'air' | 'thin-air' | 'vacuum';
export type DriveKind = 'muscle' | 'beast' | 'wind' | 'drift' | 'current' | 'steam' | 'engine' | 'wire' | 'sun' | 'atom' | 'rocket' | 'glide';

export interface VehicleMaterial {
  readonly id: string;
  readonly densityKgM3: number;
  readonly thicknessM: number;
  readonly allowableStressPa: number;
  readonly lossMPerS: number;
}

export type SurfaceSupport = {
  readonly kind: 'wheel' | 'runner' | 'leg' | 'track';
  readonly count: number;
  readonly contactM2: number;
  readonly radiusM: number;
  readonly rollingResistance: number;
  readonly drivenShare: number;
};

export type Support =
  | SurfaceSupport
  | { readonly kind: 'hull'; readonly endWidthShare: number; readonly freeboardM: number }
  | { readonly kind: 'pressure-hull'; readonly depthM: number; readonly maxBallastKg: number; readonly collapsePressurePa: number }
  | { readonly kind: 'envelope'; readonly skinKgM2: number; readonly maxRadiusM: number; readonly filling:
    { readonly kind: 'light-gas'; readonly densityKgM3: number } | {
      readonly kind: 'heated-air'; readonly gasTemperatureK: number; readonly heatLossWM2: number; readonly burnerW: number; readonly heatStoreJ: number;
    } | { readonly kind: 'vacuum'; readonly youngPa: number; readonly poisson: number; readonly densityKgM3: number } }
  | { readonly kind: 'wing'; readonly areaM2: number; readonly liftCoefficient: number; readonly inducedDragFactor: number }
  | { readonly kind: 'rotor'; readonly areaM2: number; readonly figureOfMerit: number }
  | { readonly kind: 'landing-leg'; readonly count: number; readonly contactM2: number; readonly radiusM: number };

export interface VehicleDrive {
  readonly kind: DriveKind;
  readonly efficiency: number;
  readonly inputLimitW: number;
  readonly energyJ: number;
  readonly dryKg: number;
  readonly storesKg: number;
  readonly dragAreaM2: number;
  readonly maxThrustN: number;
  readonly shaftRevsPerS?: number;
  readonly sailM2?: number;
  readonly exhaustMps?: number;
  readonly maxHeatW: number;
}

export interface VehicleSite {
  readonly gravityMS2: number;
  readonly ground?: { readonly gradeTan: number; readonly bearingPa: number; readonly traction: number; readonly rail: boolean };
  readonly water?: { readonly liquid: string; readonly densityKgM3: number; readonly depthM: number; readonly currentAlongMps: number; readonly iceCoverShare: number };
  readonly air?: { readonly densityKgM3: number; readonly windAlongMps: number; readonly pressurePa: number; readonly temperatureK?: number; readonly breathable: boolean };
  readonly waterBreathable?: boolean;
  readonly glideHeightM?: number;
}

export type VehicleLaw = 'dimensions' | 'craft' | 'support' | 'bearing' | 'rail' | 'gradient' | 'water' | 'buoyancy' |
  'draught' | 'pressure' | 'buckling' | 'air' | 'lift' | 'wind' | 'current' | 'breath' | 'controls' | 'thrust' | 'power' | 'heat' | 'range';
export interface VehicleRefusal {
  readonly kind: 'refused-vehicle';
  readonly law: VehicleLaw;
  readonly says: string;
  readonly actual?: number;
  readonly limit?: number;
  readonly unit?: string;
}
