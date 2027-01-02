import type { StarSystem } from '../../../universe/systems/record';
import type { SystemSpaceWorks } from './levels';

import type { Answer } from '../../../universe/address/faces';
import type { Result } from '../../../core/result';
import type { FlightPoint, ShipFlight, ShipNeed, ShipRoundTrip } from './ship';
import type { Moment } from '../../../universe/time/clock';
import type { PlaceKey } from '../../../universe/address/place-key';
import type { FreightMovement } from '../vehicles/gives';
import type { WorksLight } from './light';
import type { SpaceTerminal } from './terminals';

export type { SpaceTerminal } from './terminals';

export interface Works extends SystemSpaceWorks {
  readonly system: StarSystem;
  readonly light: WorksLight;
  readonly terminals: readonly SpaceTerminal[];
  ship(need: ShipNeed): Promise<Answer<ShipFlight>>;
  roundTrip(need: ShipNeed, returnAt: Moment): Promise<Answer<ShipRoundTrip>>;
}

export interface FreightDispatch extends Pick<FreightMovement, 'address' | 'from' | 'to' | 'freightKg' | 'notBefore'> {
  readonly returnAt: Moment;
  readonly returnFreightKg: number;
}

export interface CargoTrip {
  readonly dispatch: FreightDispatch;
  readonly itinerary: ShipRoundTrip;
  readonly moment: Moment;
  readonly position: Answer<FlightPoint>;
  readonly terminalApproaches: Answer<never>;
}

export interface SpaceTimetable {
  readonly dispatches: readonly FreightDispatch[];
  trip(address: PlaceKey): Promise<Answer<CargoTrip>>;
}

export interface SettlementShare {
  readonly stockKg: number;
  readonly settlers: number;
  readonly powerW: number;
}

export interface SettlementClaim extends SettlementShare {
  readonly address: PlaceKey;
  readonly requestedAt: Moment;
}

export interface SettlementSupply {
  readonly world: PlaceKey;
  readonly stock: readonly { readonly address: PlaceKey; readonly stockKg: number }[];
  readonly availableSettlers: number;
  readonly availablePowerW: number;
  readonly claims: readonly SettlementClaim[];
}

export interface SettlementAllotment {
  readonly address: PlaceKey;
  readonly sponsor: PlaceKey;
  readonly share: Result<SettlementShare, SettlementShortfall>;
}

export type SettlementShortfall =
  | { readonly kind: 'stock-short'; readonly neededKg: number; readonly availableKg: number }
  | { readonly kind: 'settlers-short'; readonly neededPeople: number; readonly availablePeople: number }
  | { readonly kind: 'power-short'; readonly neededW: number; readonly availableW: number };

declare module '../networks/gives' {
  interface Networks {
    spaceFreight?(): Answer<readonly FreightDispatch[]>;
    enclosureSupply?(): Answer<SettlementSupply>;
  }
}

declare module '../../../universe/address/faces' {
  interface Faces {
    readonly works: Face<Works>;
    readonly 'space-timetable': Face<SpaceTimetable>;
    readonly 'enclosure-allotments': Face<readonly SettlementAllotment[]>;
  }
}
