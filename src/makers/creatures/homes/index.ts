import type { SpeciesRecord } from '../growth/types';
import { giantsAirHome, otherChemistryHome, rockWorldHome } from './air-rock';
import type { HomePlacementReport, HomeQuery } from './common';
import { reefHome, wildSeasHome, windFedHome } from './water-wind';

export function speciesForHome(query: HomeQuery): HomePlacementReport {
  if (query.home === 'giants-air') return giantsAirHome(query);
  if (query.home === 'rock-world') return rockWorldHome(query);
  if (query.home === 'other-chemistry') return otherChemistryHome(query);
  if (query.home === 'wild-seas') return wildSeasHome(query);
  if (query.home === 'wind-fed') return windFedHome(query);
  return reefHome(query);
}

export function playerVisibleSpecies(records: readonly SpeciesRecord[]): readonly SpeciesRecord[] {
  return records.filter(r => r.playerVisible !== false && r.homeKind !== 'rock-world' && r.kingdom !== 'mineral');
}
