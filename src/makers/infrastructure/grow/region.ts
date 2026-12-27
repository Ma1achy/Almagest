import { byName } from '../../../core/chain';
import type { CivilisationSnapshot, WorldCauses, WorldPeopleRecord } from '../../settlements/people/index';
import type { RouteNetwork, RouteSegment } from '../../settlements/routes';
import type { RegionSettlements } from '../../settlements/sites';
import { gridPointOf, sampleGridField, type RegionGrid } from '../../settlements/terrain';
import { buildTownAt } from '../../settlements/town';
import { clampUnit, distance2M, type LocalPoint2, type Metres, type UnitDir3 } from '../../settlements/units';
import { stampAgedElement } from '../age';
import { matchDesignBaseForWork } from '../bases';
import { builtFrom, netStagesOf } from '../stages';
import { choosePeopleNetSuite, type PeopleNetChoice } from '../choice';
import { solveCoupledNets } from '../flow';
import { buildTownInfrastructure, type TownInfrastructure } from './town';
import { NET_KIND_RECORDS, partSpecOf } from '../kinds';
import type {
  CorridorAlignment,
  InfrastructureSlot,
  Net,
  NetKindId,
  NetLink,
  NetNode,
  SolvedNet,
} from '../types';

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
  const hasElectric = stages.has('electric');
  const hasSteam = stages.has('steam');
  const hasMasonry = stages.has('cities');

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
      designBaseId: matchDesignBaseForWork(part.capabilityTag, peopleRecord.baseRecord, techRatio, false, causes.temperatureK, itemSeed),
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

  const landRoutes: readonly RouteSegment[] = routes.routes.filter(r => r.kind === 'road' || r.kind === 'lane' || r.kind === 'rail' || r.kind === 'canal');
  const seaRoutes: readonly RouteSegment[] = routes.routes.filter(r => r.kind === 'ship-lane');

  const nets: Net[] = [];

  for (const kind of choice.activeKinds) {
    const netId = `${regionAddress}/net/${kind}`;
    const nodes: NetNode[] = [];
    const links: NetLink[] = [];
    const reasons: string[] = [];

    const townDemandMap = new Map<string, number>();
    let totalRegionalDemand = 0;
    for (const t of towns) {
      const townSolved = t.solvedByKind[kind];
      const d = townSolved?.totalDemand ?? 0;
      townDemandMap.set(t.townAddress, d);
      totalRegionalDemand += d;
    }

    const townNodeByAddr = new Map<string, string>();
    for (const t of towns) {
      const tNodeId = `${netId}/town/${t.site.index}`;
      townNodeByAddr.set(t.townAddress, tNodeId);
      nodes.push(
        makeRegNode(
          tNodeId,
          kind,
          'user',
          NET_KIND_RECORDS[kind].parts[0]!.subkind,
          t.site.centre,
          t.site.elevationM,
          0,
          0,
          townDemandMap.get(t.townAddress) ?? 0,
          t.site.foundedYear,
          `aggregated ${kind} demand of ${t.site.tier} ${t.townAddress}`,
          t.townAddress,
        ),
      );
    }

    for (const ruin of settlements.ruins) {
      const rNodeId = `${netId}/ruin/${ruin.index}`;
      nodes.push({
        ...makeRegNode(
          rNodeId,
          kind,
          'junction',
          NET_KIND_RECORDS[kind].parts[0]!.subkind,
          ruin.centre,
          ruin.elevationM,
          0,
          0,
          0,
          ruin.foundedYear,
          ruin.why,
        ),
        ruinedYear: ruin.abandonedYear,
        state: 'ruined',
        condition: 0.08,
      });
    }

    if (towns.length > 0) {
      const chief = towns[0]!;
      const chiefNodeId = townNodeByAddr.get(chief.townAddress)!;
      const sourceId = `${netId}/source/regional-0`;
      const srcAt =
        kind === 'water'
          ? damPt
          : kind === 'messages' || kind === 'sound' || kind === 'light'
            ? ridge.at
            : chief.site.centre;
      const srcZ =
        kind === 'water'
          ? Math.max(damZ, chief.site.elevationM + 35)
          : kind === 'messages' || kind === 'sound' || kind === 'light'
            ? ridge.elevationM + 8
            : chief.site.elevationM;

      const srcSub =
        kind === 'water'
          ? hasMasonry ? 'dam' : 'spring'
          : kind === 'power'
            ? hasSteam ? 'power-station' : 'water-mill'
            : kind === 'messages'
              ? hasElectric ? 'dish' : 'beacon-fire'
              : kind === 'ways'
                ? chief.site.isHarbour ? 'harbour' : 'way-gate'
                : NET_KIND_RECORDS[kind].parts[0]!.subkind;

      nodes.push(
        makeRegNode(
          sourceId,
          kind,
          'source',
          srcSub,
          srcAt,
          srcZ,
          kind === 'water' ? 40 : 0,
          Math.max(100, totalRegionalDemand * 2.4),
          0,
          chief.site.foundedYear,
          `regional ${srcSub} serving ${regionAddress}`,
        ),
      );

      links.push(
        makeRegLink(
          `${netId}/link/source-chief`,
          kind,
          kind === 'water' ? (hasMasonry ? 'aqueduct' : 'ditch') : kind === 'power' ? (hasElectric ? 'wire' : 'mill-shaft') : NET_KIND_RECORDS[kind].parts.find(p => p.role === 'link')?.subkind ?? NET_KIND_RECORDS[kind].parts[0]!.subkind,
          sourceId,
          chiefNodeId,
          true,
          [srcAt, chief.site.centre],
          [srcZ, chief.site.elevationM],
          3.0,
          Math.max(200, totalRegionalDemand * 2.6),
          chief.site.foundedYear,
          true,
          kind === 'water' ? 'river' : kind === 'messages' ? 'ridge' : 'least-cost-way',
          `primary trunk from regional ${srcSub} to chief settlement`,
        ),
      );

      const usedPairs = new Set<string>();
      for (const route of landRoutes) {
        const aNode = townNodeByAddr.get(route.fromAddress);
        const bNode = townNodeByAddr.get(route.toAddress);
        if (!aNode || !bNode) continue;
        const pairKey = [aNode, bNode].sort().join('::');

        if (kind !== 'ways' && usedPairs.has(pairKey)) continue;
        usedPairs.add(pairKey);

        const linkSub =
          kind === 'ways'
            ? route.kind === 'rail' && (hasSteam || hasElectric)
              ? 'rail'
              : route.kind === 'canal'
                ? 'canal'
                : 'road'
            : kind === 'water'
              ? hasMasonry ? 'aqueduct' : 'canal-to-field'
              : kind === 'power'
                ? hasElectric ? 'wire' : 'mill-shaft'
                : kind === 'messages'
                  ? hasElectric ? 'signal-wire' : 'runner-way'
                  : kind === 'fuel'
                    ? hasElectric ? 'fuel-pipe' : 'fuel-cart-way'
                    : NET_KIND_RECORDS[kind].parts.find(p => p.role === 'link')?.subkind ?? NET_KIND_RECORDS[kind].parts[0]!.subkind;

        const isChiefLink = route.fromAddress === chief.townAddress || route.toAddress === chief.townAddress;
        links.push(
          makeRegLink(
            `${netId}/link/corridor-${links.length + 1}`,
            kind,
            linkSub,
            aNode,
            bNode,
            true,
            route.points,
            route.elevationsM,
            kind === 'ways' ? route.widthM : 1.6,
            Math.max(150, totalRegionalDemand * 1.8),
            route.builtYear,
            isChiefLink && hasElectric,
            kind === 'ways' ? 'least-cost-way' : 'older-line',
            kind === 'ways' ? route.why : `${linkSub} following older ${route.kind} corridor ${route.id}`,
          ),
        );
      }

      if (landRoutes.length === 0 && towns.length > 1) {
        for (let i = 1; i < towns.length; i++) {
          const t = towns[i]!;
          const tNode = townNodeByAddr.get(t.townAddress)!;
          if (kind === 'messages' && hasElectric) {
            links.push(
              makeRegLink(
                `${netId}/link/radio-hop-${i}`,
                'messages',
                'beam-link',
                chiefNodeId,
                tNode,
                true,
                [chief.site.centre, t.site.centre],
                [chief.site.elevationM + 25, t.site.elevationM + 25],
                0.5,
                Math.max(500, totalRegionalDemand * 2),
                t.site.foundedYear,
                true,
                'ridge',
                'wireless mast-to-mast radio link across roadless ground',
              ),
            );
          } else {
            reasons.push(`no overland ${kind} trunk to ${t.townAddress}: ${routes.missing[0]?.why ?? 'finding ways is not in yet'}`);
          }
        }
      }

      for (const seaRoute of seaRoutes) {
        const aNode = townNodeByAddr.get(seaRoute.fromAddress);
        const bNode = townNodeByAddr.get(seaRoute.toAddress);
        if (!aNode || !bNode) continue;
        if (kind === 'ways') {
          links.push(
            makeRegLink(
              `${netId}/link/sea-${links.length + 1}`,
              'ways',
              'ship-lane',
              aNode,
              bNode,
              true,
              seaRoute.points,
              seaRoute.elevationsM,
              seaRoute.widthM,
              8400,
              seaRoute.builtYear,
              false,
              'sea-bed',
              seaRoute.why,
            ),
          );
        } else if (kind === 'messages' && hasElectric) {
          links.push(
            makeRegLink(
              `${netId}/link/cable-${links.length + 1}`,
              'messages',
              'undersea-cable',
              aNode,
              bNode,
              true,
              seaRoute.points,
              seaRoute.points.map(([e, n]) => sampleGridField(grid, grid.elevationM, e, n)),
              0.4,
              120000,
              Math.max(seaRoute.builtYear, stages.since('electric') ?? 0),
              true,
              'sea-bed',
              `submarine signal cable laid along seabed between ${seaRoute.fromAddress} and ${seaRoute.toAddress}`,
            ),
          );
          reasons.push('undersea cable links coastal harbours across sea bed');
        }
      }

      for (const cw of routes.works) {
        if (kind === 'ways') {
          const cwId = `${netId}/crossing/${cw.id}`;
          const sub = cw.kind === 'bridge' ? 'bridge' : 'way-gate';
          nodes.push(
            makeRegNode(
              cwId,
              'ways',
              'junction',
              sub === 'bridge' ? 'way-gate' : sub,
              cw.at,
              cw.deckElevationM,
              0,
              1200,
              0,
              cw.builtYear,
              cw.why,
            ),
          );
        }
      }
    }

    nets.push({
      id: netId,
      kind,
      unit: NET_KIND_RECORDS[kind].unit,
      scale: 'region',
      scopeAddress: regionAddress,
      moment: snapshot.moment,
      ageYears,
      nodes,
      links,
      reasons,
    });
  }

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
