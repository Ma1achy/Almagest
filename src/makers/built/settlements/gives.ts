import type { SettlementSite } from './siting/sites';
import type { WorldPeopleRecord } from './people';
import type { Answer, Spot } from '../../../universe/address/faces';

export interface Peoples { readonly people: WorldPeopleRecord; sites(spot: Spot, radiusM: number, most: number): Answer<readonly SettlementSite[]> }

declare module '../../../universe/address/faces' {
  interface Faces { readonly peoples: Face<Peoples> }
}
