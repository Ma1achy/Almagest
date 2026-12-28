import type { CivilisationSnapshot } from '../../settlements/people/index';
import type { RouteNetwork, RouteSegment } from '../../settlements/routes';
import type { RegionSettlements } from '../../settlements/siting/sites';
import { sampleGridField, type RegionGrid } from '../../settlements/siting/terrain';
import type { LocalPoint2, Metres } from '../../settlements/units';
import { NET_KIND_RECORDS } from '../kinds';
import type { NetStages } from '../stages';
import type { CorridorAlignment, Net, NetKindId, NetLink, NetNode } from '../types';
import type { TownInfrastructure } from './town/context';

export interface RegionNetBuilder {
  readonly regionAddress: string;
  readonly grid: RegionGrid;
  readonly settlements: RegionSettlements;
  readonly routes: RouteNetwork;
  readonly snapshot: CivilisationSnapshot;
  readonly ageYears: number;
  readonly stages: NetStages;
  readonly towns: readonly TownInfrastructure[];
  readonly ridge: { readonly at: LocalPoint2; readonly elevationM: Metres };
  readonly damPt: LocalPoint2;
  readonly damZ: Metres;
  readonly landRoutes: readonly RouteSegment[];
  readonly seaRoutes: readonly RouteSegment[];
  readonly makeRegNode: (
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
  ) => NetNode;
  readonly makeRegLink: (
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
  ) => NetLink;
}

function defaultLinkSubkind(kind: NetKindId): string {
  const parts = NET_KIND_RECORDS[kind].parts;
  return parts.find(p => p.role === 'link')?.subkind ?? parts[0]!.subkind;
}

export function buildRegionalNet(ctx: RegionNetBuilder, kind: NetKindId): Net {
  const {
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
  } = ctx;
  const hasElectric = stages.has('electric');
  const hasSteam = stages.has('steam');
  const hasMasonry = stages.has('cities');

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

    const trunkSub =
      kind === 'water'
        ? hasMasonry ? 'aqueduct' : 'ditch'
        : kind === 'power'
          ? hasElectric ? 'wire' : 'mill-shaft'
          : defaultLinkSubkind(kind);

    links.push(
      makeRegLink(
        `${netId}/link/source-chief`,
        kind,
        trunkSub,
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
                  : defaultLinkSubkind(kind);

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

  return {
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
  };
}
