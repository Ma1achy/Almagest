import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { Answer, Spot } from '../../../universe/address/faces';
import type { PlaceKey } from '../../../universe/address/place-key';
import type { Moment } from '../../../universe/time/clock';
import type { Recipe } from '../../shared/records/form';
import type { PlaceConditions } from '../../life/biospheres/habitat/conditions';
import type { Works } from '../space-works/gives';

import type { Interior, Crossing } from '../anywhere/deck';
import type { Settlement, HabitatPlan } from '../anywhere/habitat';

export type EnclosureShape = 'cylinder' | 'wheel' | 'ring' | 'dome' | 'cavern' | 'sea-hull' | 'balloon';

export interface EnclosureGround {
  readonly pointM: Vec3;
  readonly up: Vec3;
}

export interface EnclosurePower {
  readonly powerW: number;
  readonly working: boolean;
  readonly cutAt?: Moment;
  readonly breachAt?: Moment;
  readonly withoutPowerS?: number;
}

export interface Enclosure {
  readonly address: PlaceKey;
  readonly moment: Moment;
  readonly name: string;
  readonly shape: EnclosureShape;
  readonly seed: number;
  readonly recipe: Recipe;
  readonly areaM2: number;
  readonly gravityMS2: number;
  readonly airPa: number;
  readonly pressurePa?: number;
  readonly power: EnclosurePower;
  readonly working: boolean;
  readonly interior?: Interior;
  readonly settlement?: Settlement;
  downAt?(pointM: Vec3): Answer<Vec3>;
  walk?(spot: Spot, copy?: number): Answer<readonly Crossing[]>;
  at(spot: Spot): Answer<EnclosureGround>;
  conditions(spot: Spot): Answer<PlaceConditions>;
}

export interface LandscapeService {
  readonly held: Omit<PlaceConditions, 'dir' | 'gravityMS2' | 'pressurePa'>;
  readonly passive: {
    readonly lightShare: number;
    readonly monthlyRainMm: readonly number[];
    readonly rainMmYr: number;
    readonly warmthC: number;
    readonly warmthTimeS: number;
    readonly wetness: number;
    readonly drainageTimeS: number;
  };
}

export interface EnclosureSite extends Omit<Enclosure, 'moment' | 'power' | 'conditions'> {
  readonly powerW: number;
  readonly lostAt?: Moment;
  onPower?(power: EnclosurePower): EnclosureSite;
  landscape(spot: Spot): Answer<LandscapeService>;
}

export interface WorksWithEnclosureSites extends Works {
  enclosurePlans?(): Answer<readonly HabitatPlan[]>;
  enclosureSite?(address: PlaceKey): Answer<EnclosureSite>;
}

declare module '../../../universe/address/faces' {
  interface Faces { readonly enclosures: Face<Enclosure> }
}
