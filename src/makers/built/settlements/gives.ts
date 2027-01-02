import type { TownSurvey } from './town/survey';
import type { SettlementSite } from './siting/sites';
import type { WorldPeopleRecord, CivilisationSnapshot } from './people';
import type { Answer, Spot } from '../../../universe/address/faces';
import type { WorldCivilisation } from './world';

export type SettlementScope = { readonly town?: string } | { readonly region: number } | { readonly survey: true };

export interface Peoples {
  readonly people: WorldPeopleRecord;
  sites(spot: Spot, radiusM: number, most: number): Answer<readonly SettlementSite[]>;
  town?(address: string): Promise<Answer<TownSurvey>>;
  world?(only?: SettlementScope): Promise<Answer<WorldCivilisation>>;
}

export interface NativePeople extends WorldPeopleRecord {
  readonly census?: Pick<CivilisationSnapshot, 'alive' | 'populationCount' | 'stage'>;
}

declare module '../../../universe/address/faces' {
  interface Faces {
    readonly peoples: Face<Peoples>;
    readonly 'native-peoples': Face<NativePeople>;
  }
}
