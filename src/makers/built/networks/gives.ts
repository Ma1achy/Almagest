import type { Net, NetKindId, SolvedNet } from './types';
import type { Answer } from '../../../universe/address/faces';
import type { WorldInfrastructure } from './grow/world';

import type { FarmFoodSupply } from '../farmland/gives';
import type { NetworkVehicleWorks } from '../vehicles/gives';
import type { UnitDir3, LocalPoint2 } from '../settlements/units';

export interface Workshop {
  readonly address: string;
  readonly town: string;
  readonly use: string;
  readonly workers: number;
  readonly regionDirection: UnitDir3;
  readonly centreM: LocalPoint2;
  readonly elevationM: number;
  readonly loadBasis: 'network design';
  readonly waterSource: Answer<readonly string[]>;
  readonly supply: Answer<readonly { kind: NetKindId; unit: string; demand: number; received: number; shortfall: number }[]>;
  readonly stock: Answer<readonly { material: string; massKg: number }[]>;
}

export interface Networks extends Partial<FarmFoodSupply>, Partial<NetworkVehicleWorks> {
  workshops?(): Promise<readonly Workshop[]>;
  nets(kind?: NetKindId): Answer<readonly Net[]>;
  flow(net: string): Answer<SolvedNet>;
  infrastructure?(part: 'ground' | 'orbit'): Answer<WorldInfrastructure>;
}

declare module '../../../universe/address/faces' {
  interface Faces { readonly networks: Face<Networks> }
}
