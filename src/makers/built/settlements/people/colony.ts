import type { PlaceKey } from '../../../../universe/address/place-key';
import { LANDING_HEADS, SHIP_KG, type DevelopmentStepId } from '../development';
import type { Moment } from '../units';
import type { PeopleBaseRecord } from '../records';

export interface ColonyPassage {
  readonly motherStar: PlaceKey;
  readonly motherBody: PlaceKey;
  readonly motherPeopleSeed: number;
  readonly motherDesign: string;
  readonly departed: Moment;
  readonly landed: Moment;
  readonly why: string;
  readonly fleetSpeedC: number;
  readonly shipMassKg: number;
  readonly founderHeads: number;
  readonly founderBodyMassKg: number;
  readonly broughtKnowledge: readonly DevelopmentStepId[];
  readonly stores: { readonly kind: 'part-not-in-yet'; readonly what: string };
}

export function colonyPassage(motherStar: PlaceKey, motherBody: PlaceKey, motherPeopleSeed: number,
  mothers: PeopleBaseRecord, departed: Moment, landed: Moment, speedC: number,
  knowledge: ReadonlySet<DevelopmentStepId>): ColonyPassage {
  return {
    motherStar, motherBody, motherPeopleSeed, motherDesign: mothers.id, departed, landed,
    why: 'a reachable world offered ground for another settlement',
    fleetSpeedC: speedC, shipMassKg: SHIP_KG, founderHeads: LANDING_HEADS,
    founderBodyMassKg: LANDING_HEADS * mothers.body.massKg, broughtKnowledge: [...knowledge],
    stores: { kind: 'part-not-in-yet', what: 'ship design and stocked cargo for the passage' },
  };
}
