import type { SettlementSite } from './siting/sites';
import type { WorldPeopleRecord } from './people';
import type { Answer, Spot } from '../../../universe/address/faces';
import type { WorldCivilisation } from './world';

export interface Peoples {
  readonly people: WorldPeopleRecord;
  sites(spot: Spot, radiusM: number, most: number): Answer<readonly SettlementSite[]>;
  world?(): Promise<Answer<WorldCivilisation>>;
}

declare module '../../../universe/address/faces' {
  interface Faces {
    readonly peoples: Face<Peoples>;
    readonly 'native-peoples': Face<WorldPeopleRecord>;
  }
}
