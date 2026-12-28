import { type SolvedNet, type HouseServiceReading, type Net, type NetNode, INFRASTRUCTURE_DESIGN_BASES, type NetLink } from '../../../../../src/makers/built/infrastructure';

export function checkNetConservation(solved: SolvedNet): { readonly ok: boolean; readonly delta: number } {
  const totalIn = solved.totalSourceIn + solved.totalStoreDischarged;
  const totalOutPlusLosses = solved.totalUserDelivered + solved.totalStoreCharged + solved.totalLosses;
  const delta = Math.abs(totalIn - totalOutPlusLosses);
  // source: a double keeps 16 figures, so sums of gigawatts are only exact to their size times 1e-12
  return { ok: delta <= Math.max(1e-7, totalIn * 1e-12), delta };
}

export function checkHouseCompliance(houses: readonly HouseServiceReading[]): boolean {
  for (const h of houses) {
    for (const req of h.requiredNets) {
      const served = h.servedNets.includes(req);
      const explained = h.missingNets.some(m => m.kind === req && m.reason.trim().length > 0);
      if (!served && !explained) return false;
    }
  }
  return true;
}

export function makeSimpleNode(
  id: string,
  netKind: Net['kind'],
  role: NetNode['role'],
  subkind: string,
  elevationM: number,
  headM: number,
  capacity: number,
  demandBase: number,
  atPt: readonly [number, number] = [0, 0],
  extra: Partial<NetNode> = {},
): NetNode {
  return {
    id,
    netKind,
    scale: 'town',
    role,
    subkind,
    designBaseId: INFRASTRUCTURE_DESIGN_BASES[0]!.id,
    at: atPt,
    elevationM,
    headM,
    capacity,
    demandBase,
    storeCapacity: role === 'store' ? capacity * 3 : 0,
    storeLevel: role === 'store' ? capacity * 2 : 0,
    treatmentShare: 0,
    priority: 2,
    keeper: 'civic',
    builtYear: 0,
    bestYears: [0, 120],
    ruinedYear: null,
    reusedYear: null,
    condition: 1,
    state: 'working',
    stillTurning: false,
    why: 'test node',
    ...extra,
  };
}

export function makeSimpleLink(
  id: string,
  netKind: Net['kind'],
  subkind: string,
  fromNodeId: string,
  toNodeId: string,
  lengthM: number,
  bearsNow: number,
  lossPerKm: number,
  bidirectional = false,
  points: readonly (readonly [number, number])[] = [[0, 0], [lengthM, 0]],
  elevationsM: readonly number[] = [0, 0],
): NetLink {
  return {
    id,
    netKind,
    scale: 'town',
    subkind,
    fromNodeId,
    toNodeId,
    bidirectional,
    points,
    elevationsM,
    lengthM,
    widthM: 1,
    bearsNew: bearsNow,
    bearsNow,
    lossPerKm,
    keeper: 'civic',
    builtYear: 0,
    bestYears: [0, 120],
    ruinedYear: null,
    reusedYear: null,
    condition: 1,
    state: 'working',
    mendAtMoment: null,
    redundantCorridor: false,
    follows: 'street',
    why: 'test link',
  };
}
