import type { CivilisationSnapshot, WorldPeopleRecord } from '../people';
import { squareMetresToHectares, type LocalPoint2, type Metres, type PopulationCount, type SquareMetres } from '../units';
import type { CandidateCore } from './suitability';
import type { RegionGrid } from './terrain';

export interface ForagingCamp {
  readonly households: number;
  readonly shelterFloorM2: SquareMetres;
  readonly radiusM: Metres;
  readonly hearth: LocalPoint2 | null;
  readonly why: string;
}

export function campOf(record: WorldPeopleRecord, snapshot: CivilisationSnapshot, heads: PopulationCount,
  centre: LocalPoint2, fuel: boolean): ForagingCamp {
  const { body, demography } = record.baseRecord;
  const households = Math.ceil(heads / demography.householdSize);
  const shelterFloorM2 = households * body.minRoomM2;
  const radiusM = Math.sqrt(shelterFloorM2 / Math.PI) + body.reachM;
  const hearth = fuel && snapshot.development.active.has('fire') ? centre : null;
  return { households, shelterFloorM2, radiusM, hearth,
    why: `wild food supports ${heads} people in ${households} households; ${hearth ? 'local fuel feeds a shared hearth' : 'no hearth here'}` };
}

export function wildFoodByCore(grid: RegionGrid, cores: readonly CandidateCore[], headsPerHa: number,
  openToForaging: (cellIndex: number) => boolean): ReadonlyMap<number, PopulationCount> {
  const byCore = new Map<number, PopulationCount>();
  if (cores.length === 0) return byCore;
  const dryCells = grid.isSea.reduce((land, sea, index) => land + Number(!sea && openToForaging(index)), 0);
  const capacity = Math.floor(squareMetresToHectares(dryCells * grid.stepM * grid.stepM) * headsPerHa);
  const habitat = cores.reduce((total, core) => total + core.suitability.total, 0);
  let weightBefore = 0, headsBefore = 0;
  for (const core of cores) {
    weightBefore += core.suitability.total;
    const heads = Math.floor(capacity * Math.min(1, weightBefore / habitat));
    byCore.set(core.index, heads - headsBefore);
    headsBefore = heads;
  }
  return byCore;
}
