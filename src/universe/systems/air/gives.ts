import type { Answer, Spot } from '../../address/faces';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { Body, StarSystem } from '../record';

export interface PlanetNow { readonly system: StarSystem; readonly body: Body; readonly gravityMS2: number; readonly airPa: number; readonly airShares: Readonly<Record<string, number>>; readonly meanK: number }

declare module '../../address/faces' {
  interface Faces { readonly planet: Face<PlanetNow> }
}

export interface AirLamp {
  readonly id: string;
  readonly eastNorthUp: Vec3;
  readonly radiusRad: number;
  readonly fluxWm2Um: readonly number[];
  readonly reflected: boolean;
}

export interface AirSweep { readonly sweeps: number; readonly residual: number }

export interface AirSurfaceLight {
  readonly albedo: readonly number[];
  readonly directWm2Um: readonly number[];
  readonly skyWm2Um: readonly number[];
}

export interface AirEmission {
  readonly oxygenCdM2: number;
  readonly nightWm2SrUm: readonly number[];
}

export interface AirVolume {
  readonly radiusM: number;
  readonly topM: number;
  readonly opticalProfile?: Float32Array;
  readonly cells?: {
    readonly width: number;
    readonly cellM: number;
    readonly layerM: number;
    readonly sea: boolean;
    readonly ice: boolean;
    readonly rain: boolean;
  };
}

export interface AirView {
  readonly lamps: readonly AirLamp[];
  readonly bandsUm: readonly number[];
  readonly bandToRgb: readonly (readonly [number, number, number])[];
  readonly sky: AirSweep;
  readonly cells: AirSweep;
  readonly volume: AirVolume;
  readonly surface: AirSurfaceLight;
  readonly emission: AirEmission;
  rays(eastNorthUp: Float32Array, pixelRad: number, tracePaths?: number): Answer<{
    radianceWm2SrUm: Float32Array;
    transmission?: Float32Array;
    tracedWm2SrUm?: Float32Array;
  }>;
  pack?(): Answer<Float32Array>;
}

export interface DropSizes {
  readonly radiusUm: number;
  readonly variance: number;
  readonly samples: number;
  readonly refractiveIndex: number;
}
export interface PhaseAsk { readonly sizes: DropSizes; readonly radiusRad: number }
export interface SolveAsk { readonly profile: Float32Array; readonly radiusRad: number }
export interface AirOptics {
  readonly solves: readonly { readonly ask: SolveAsk; readonly share: number }[];
  readonly drop: PhaseAsk;
  readonly rain?: PhaseAsk;
}
export interface AirKept {
  readonly solved: readonly { readonly words: Float32Array; readonly share: number }[];
  readonly drop: Float32Array;
  readonly rain?: Float32Array;
}

export interface AirColumn {
  readonly pressurePa: number;
  readonly temperatureK: number;
  readonly scaleM: number;
  readonly topM: number;
  readonly radiusM: number;
  readonly hazeOpticalDepth: number;
  readonly dustOpticalDepth: number;
  readonly why: readonly string[];
  optics?(): Generator<void, Answer<AirOptics>>;
  opening(kept?: AirKept, first?: boolean): Generator<void, Answer<AirView>>;
  open(): Answer<AirView>;
}

export interface AirField { at(spot: Spot): Answer<AirColumn> }

declare module '../../address/faces' {
  interface Faces { readonly air: Face<AirField>; readonly 'mean-air': Face<AirField> }
}
