// source: cloud/planet-land-2 planet-surfaces/craters.ts
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import {
  REACH,
  basins,
  density,
  exposure,
  gather,
  secondaries,
  type Crater,
  type CraterLaw,
} from '../../terrain-processes/craters-law';
import { lostCraterSlope, stampDetailed } from '../../terrain-processes/craters-stamp';

export {
  REACH,
  basins,
  density,
  exposure,
  gather,
  lostCraterSlope,
  secondaries,
  type Crater,
  type CraterLaw,
};

export interface Ground { h: number; n1: number; fresh: number; rubble: number; cover: number[] }

export function stamp(k: Crater, d: number, along: Vector3, texel: number, g: Ground, base: number): void {
  stampDetailed(k, d, along, texel, g, base);
}
