import { byName } from '../../../../core/random/chain';
import type { CivilisationSnapshot, WorldCauses, WorldPeopleRecord } from '../../settlements/people/index';
import type { RouteNetwork, RouteSegment } from '../../settlements/routes';
import type { RegionSettlements } from '../../settlements/siting/sites';
import { gridPointOf, sampleGridField, type RegionGrid } from '../../settlements/siting/terrain';
import { buildTownAt } from '../../settlements/town';
import { clampUnit, distance2M, type LocalPoint2, type Metres, type UnitDir3 } from '../../settlements/units';
import { stampAgedElement } from '../age';
import { matchDesignBaseForWork } from '../bases';
import { choosePeopleNetSuite, type PeopleNetChoice } from '../choice';
import { solveCoupledNets } from '../networks/coupled-flow';
import { partSpecOf } from '../kinds';
import { builtFrom, netStagesOf } from '../stages';
import type {
  CorridorAlignment,
  InfrastructureSlot,
  Net,
  NetKindId,
  NetLink,
  NetNode,
  SolvedNet,
} from '../types';
import { buildRegionalNet } from './region-net';
import { buildTownInfrastructure } from './town';
import type { TownInfrastructure } from './town/context';

export interface RegionInfrastructure {
  readonly regionAddress: string;
  readonly centreDir: UnitDir3;
  readonly grid: RegionGrid;
  readonly choice: PeopleNetChoice;
  readonly towns: readonly TownInfrastructure[];
  readonly nets: readonly Net[];
  readonly solvedByKind: Readonly<Partial<Record<NetKindId, SolvedNet>>>;
  readonly slots: readonly InfrastructureSlot[];
  readonly totalDemandByKind: Readonly<Partial<Record<NetKindId, number>>>;
  readonly totalDeliveredByKind: Readonly<Partial<Record<NetKindId, number>>>;
  readonly nightLightPowerW: number;
  readonly wasteHeatPowerW: number;
  readonly smokeFluxKgS: number;
}

function findHighRidgePoint(grid: RegionGrid): { readonly at: LocalPoint2; readonly elevationM: Metres } {
  let bestIdx = 0;
  let bestScore = -Infinity;
  const total = grid.size * grid.size;
  for (let i = 0; i < total; i++) {
    if (grid.isSea[i]) continue;
    const score = grid.defenceWorth[i]! * 40 + grid.elevationM[i]!;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return { at: gridPointOf(grid, bestIdx), elevationM: Math.max(1, grid.elevationM[bestIdx]!) };
}

function polylineLengthM(points: readonly LocalPoint2[]): Metres {
  let len = 0;
  for (let i = 1; i < points.length; i++) len += distance2M(points[i - 1]!, points[i]!);
  return Math.max(1, len);
}

export function buildRegionInfrastructure(
  regionAddress: string,
  regionSeed: number,
  centreDir: UnitDir3,
  grid: RegionGrid,
  settlements: RegionSettlements,
  routes: RouteNetwork,
  causes: WorldCauses,
  peopleRecord: WorldPeopleRecord,
  snapshot: CivilisationSnapshot,
  cutIds?: ReadonlySet<string>,
): RegionInfrastructure {
  const choice = choosePeopleNetSuite(peopleRecord, causes, snapshot);
  const ageYears = Math.max(0, snapshot.elapsedYears);
  const techRatio = clampUnit(
    (snapshot.craft.stone + snapshot.craft.iron + snapshot.craft.steel + snapshot.craft.beyond) / 4,
  );

  const towns: TownInfrastructure[] = settlements.sites.map(site => {
    const plan = buildTownAt(site, grid, peopleRecord, snapshot, snapshot.moment);
    return buildTownInfrastructure(plan, site, grid, causes, peopleRecord, snapshot, centreDir, cutIds);
  });

  const stages = netStagesOf(peopleRecord, snapshot.elapsedYears);
  const elevAt = (pt: LocalPoint2): Metres =>
    Math.max(0, sampleGridField(grid, grid.elevationM, pt[0], pt[1]));

  const stampRegPart = (id: string, kind: NetKindId, subkind: string, builtYear: number) => {
    const itemSeed = byName(regionSeed, 'part', id);
    const part = partSpecOf(kind, subkind);
    const { life, aged } = stampAgedElement({
      itemSeed,
      builtYear: builtFrom(stages, part.needs, builtYear, years => years),
      queryYear: ageYears,
      moment: snapshot.moment,
      part,
      keeper: choice.defaultKeeper,
      civilisationAlive: snapshot.alive,
      collapseYears: peopleRecord.fall.years,
    });
    return { itemSeed, part, life, aged };
  };

  const makeRegNode = (
    id: string,
    kind: NetKindId,
    role: NetNode['role'],
    subkind: string,
    at: LocalPoint2,
    elevationM: Metres,
    headM: Metres,
    capacity: number,
    demandBase: number,
    builtYear: number,
    why: string,
    childScopeAddress?: string,
  ): NetNode => {
    const { itemSeed, part, life, aged } = stampRegPart(id, kind, subkind, builtYear);
    return {
      ...aged,
      id,
      netKind: kind,
      scale: 'region',
      role,
      subkind,
      designBaseId: matchDesignBaseForWork(
        part.capabilityTag,
        peopleRecord.baseRecord,
        techRatio,
        false,
        causes.temperatureK,
        itemSeed,
      ),
      at,
      elevationM,
      headM,
      capacity: capacity * life.capacityFactor,
      demandBase: snapshot.alive ? demandBase : 0,
      storeCapacity: role === 'store' ? capacity * 3 : 0,
      storeLevel: role === 'store' ? capacity * 2 * life.capacityFactor : 0,
      treatmentShare: subkind === 'clean-works' ? 0.9 : 0,
      priority: 2,
      stillTurning: false,
      childScopeAddress,
      why,
    };
  };

  const makeRegLink = (
    id: string,
    kind: NetKindId,
    subkind: string,
    fromNodeId: string,
    toNodeId: string,
    bidirectional: boolean,
    points: readonly LocalPoint2[],
    elevationsM: readonly Metres[],
    widthM: Metres,
    bearsNew: number,
    builtYear: number,
    redundantCorridor: boolean,
    follows: CorridorAlignment,
    why: string,
  ): NetLink => {
    const { part, life, aged } = stampRegPart(id, kind, subkind, builtYear);
    return {
      ...aged,
      id,
      netKind: kind,
      scale: 'region',
      subkind,
      fromNodeId,
      toNodeId,
      bidirectional,
      points,
      elevationsM,
      lengthM: polylineLengthM(points),
      widthM,
      bearsNew,
      bearsNow: bearsNew * life.capacityFactor,
      lossPerKm: part.lossPerKm,
      mendAtMoment: life.mendAtMoment,
      redundantCorridor,
      follows,
      why,
    };
  };

  const ridge = findHighRidgePoint(grid);
  const headStream = grid.streams[0];
  const damPt = headStream?.points[0] ?? ridge.at;
  const damZ = headStream?.elevationsM[0] ?? ridge.elevationM;

  const landRoutes: readonly RouteSegment[] = routes.routes.filter(
    r => r.kind === 'road' || r.kind === 'lane' || r.kind === 'rail' || r.kind === 'canal',
  );
  const seaRoutes: readonly RouteSegment[] = routes.routes.filter(r => r.kind === 'ship-lane');

  const builder = {
    regionAddress,
    grid,
    settlements,
    routes,
    snapshot,
    ageYears,
    stages,
    towns,
    ridge,
    damPt,
    damZ,
    landRoutes,
    seaRoutes,
    makeRegNode,
    makeRegLink,
  };
  const nets: Net[] = choice.activeKinds.map(kind => buildRegionalNet(builder, kind));

  const solvedByKind = solveCoupledNets(nets, {
    gravityMs2: causes.gravityMs2,
    centreDir,
    people: peopleRecord.baseRecord,
    cutIds,
    hydrology: { grid },
  });

  const totalDemandByKind: Partial<Record<NetKindId, number>> = {};
  const totalDeliveredByKind: Partial<Record<NetKindId, number>> = {};
  for (const k of choice.activeKinds) {
    totalDemandByKind[k] = towns.reduce((s, t) => s + (t.solvedByKind[k]?.totalDemand ?? 0), 0);
    totalDeliveredByKind[k] = towns.reduce((s, t) => s + (t.solvedByKind[k]?.totalUserDelivered ?? 0), 0);
  }

  const slots: InfrastructureSlot[] = towns.flatMap(t => t.slots);
  for (const net of nets) {
    for (const node of net.nodes) {
      if (node.role !== 'source' && node.role !== 'change') continue;
      slots.push({
        id: `${node.id}/slot`,
        address: node.id,
        scale: 'region',
        netKind: net.kind,
        workKind: node.subkind,
        designBaseId: node.designBaseId,
        at: node.at,
        elevationM: elevAt(node.at),
        spanM: 24,
        capacity: node.capacity,
        powerW: net.kind === 'power' ? node.capacity * 1000 : 0,
        heatW: net.kind === 'power' ? node.capacity * 300 : 0,
        builtYear: node.builtYear,
        state: node.state,
        active: node.state !== 'ruined' && node.state !== 'failed',
        stillTurning: false,
        why: node.why,
      });
    }
  }

  return {
    regionAddress,
    centreDir,
    grid,
    choice,
    towns,
    nets,
    solvedByKind,
    slots,
    totalDemandByKind,
    totalDeliveredByKind,
    nightLightPowerW: towns.reduce((s, t) => s + t.nightLightPowerW, 0),
    wasteHeatPowerW: towns.reduce((s, t) => s + t.wasteHeatPowerW, 0),
    smokeFluxKgS: towns.reduce((s, t) => s + t.smokeFluxKgS, 0),
  };
}
