import { NET_KIND_RECORDS, partSpecOf } from '../../kinds';
import type { NetKindId, NetLink, NetNode } from '../../types';
import type { TownBuildContext } from './context';

function linkSubkindForStreet(ctx: TownBuildContext, kind: NetKindId): string {
  switch (kind) {
    case 'water':
      return ctx.industryYear !== null ? 'pipe' : ctx.masonryYear !== null ? 'pipe' : 'ditch';
    case 'waste':
      return ctx.masonryYear !== null ? 'sewer-pipe' : 'gutter';
    case 'heat':
      return 'heat-pipe';
    case 'power':
      return ctx.electricYear !== null ? 'wire' : 'mill-shaft';
    case 'fuel':
      return ctx.electricYear !== null ? 'fuel-pipe' : 'fuel-cart-way';
    case 'messages':
      return ctx.electricYear !== null ? 'signal-wire' : 'runner-way';
    case 'ways':
      return 'road';
    case 'walls':
      return ctx.choice.needsFloodDykes ? 'dyke' : 'storm-wall';
    case 'keeping':
      return 'ward-reach';
    case 'air':
      return 'air-pipe';
    case 'sound':
      return 'sound-pipe';
    case 'light':
      return 'light-pipe';
  }
}

export function attachStreetsAndPlots(
  ctx: TownBuildContext,
  kind: NetKindId,
  netId: string,
  hubNodeId: string,
  nodes: NetNode[],
  links: NetLink[],
  reasons: string[],
  streetPipeIdsByStreet: Map<string, Partial<Record<NetKindId, string>>>,
): void {
  const { town, choice, ageYears, industryYear, plotsByStreetId, elevAt, makeNode, makeLink } = ctx;
  const streetSub = linkSubkindForStreet(ctx, kind);
  const hubNode = nodes.find(n => n.id === hubNodeId)!;
  const streetJuncIds: string[] = [];

  for (const street of town.streets) {
    const midPt = street.points[Math.floor(street.points.length / 2)] ?? town.centre;
    const midZ = elevAt(midPt);
    const juncId = `${street.id}/junc/${kind}`;
    streetJuncIds.push(juncId);

    const streetPts = street.points;
    const streetElevs = streetPts.map(elevAt);
    const attachedPlots = plotsByStreetId.get(street.id) ?? [];
    const minStreetCorridorZ = Math.min(
      midZ,
      ...streetElevs,
      ...attachedPlots.map(p => p.elevationM),
    );
    const juncElevM = kind === 'waste' ? minStreetCorridorZ : midZ;
    const juncHeadM =
      kind === 'water'
        ? Math.max(4, hubNode.elevationM + hubNode.headM - midZ - 0.5)
        : kind === 'waste'
          ? -2.0
          : 0;

    nodes.push(
      makeNode({
        id: juncId,
        netKind: kind,
        role: 'junction',
        subkind: NET_KIND_RECORDS[kind].parts[0]!.subkind,
        at: midPt,
        elevationM: juncElevM,
        headM: juncHeadM,
        capacity: 0,
        builtYear: street.builtYear,
        why: `street main junction under ${street.id}`,
      }),
    );

    const streetPipeId = `${street.id}/pipe/${kind}`;
    streetPipeIdsByStreet.get(street.id)![kind] = streetPipeId;

    const isOpenGravity = streetSub === 'ditch' || streetSub === 'gutter';
    const linkPoints = [hubNode.at, ...streetPts];
    const linkElevs = [hubNode.elevationM, ...streetElevs];

    const streetPartBaseCap = Math.max(1e-3, partSpecOf(kind, streetSub).baseCapacity);
    const streetHeads = attachedPlots.reduce((s, p) => s + p.residents + p.workers * 0.6, 0);
    const estStreetDemand =
      kind === 'water'
        ? streetHeads * choice.waterPerHeadLps
        : kind === 'waste'
          ? streetHeads * choice.wastePerHeadLps
          : kind === 'power'
            ? streetHeads * choice.powerPerHeadKW * 2.4
            : kind === 'heat'
              ? streetHeads * choice.heatPerHeadKW * 2.4
              : kind === 'fuel'
                ? streetHeads * choice.fuelPerHeadKW * 2.4
                : kind === 'messages'
                  ? streetHeads * choice.messagesPerHeadKbps * 1.5
                  : kind === 'air'
                    ? streetHeads * choice.airPerHeadLps * 1.5
                    : streetHeads * 1.5;

    links.push(
      makeLink({
        id: streetPipeId,
        netKind: kind,
        subkind: streetSub,
        fromNodeId: hubNodeId,
        toNodeId: juncId,
        bidirectional: !isOpenGravity,
        points: linkPoints,
        elevationsM: linkElevs,
        widthM: kind === 'ways' ? street.widthM : 0.6,
        bearsScale: Math.max(1.8, (estStreetDemand * 2.8) / streetPartBaseCap, attachedPlots.length * 0.5),
        builtYear: street.builtYear,
        follows: 'street',
        why: `${streetSub} laid along ${street.id}`,
      }),
    );

    for (const plot of attachedPlots) {
      const heads = plot.residents + plot.workers * 0.6;
      let plotDemand = 0;
      if (heads > 0) {
        switch (kind) {
          case 'water':
            plotDemand = heads * choice.waterPerHeadLps;
            break;
          case 'waste':
            plotDemand = heads * choice.wastePerHeadLps;
            break;
          case 'power':
            plotDemand = heads * choice.powerPerHeadKW * (plot.use === 'work-factory' ? 2.4 : 1.0);
            break;
          case 'heat':
            plotDemand = heads * choice.heatPerHeadKW;
            break;
          case 'fuel':
            plotDemand = heads * choice.fuelPerHeadKW * (plot.use === 'work-smith' ? 2.2 : 1.0);
            break;
          case 'messages':
            plotDemand = heads * choice.messagesPerHeadKbps;
            break;
          case 'ways':
            plotDemand = Math.max(0.05, heads * 0.04);
            break;
          case 'walls':
          case 'keeping':
            plotDemand = heads;
            break;
          case 'air':
            plotDemand = heads * choice.airPerHeadLps;
            break;
          case 'sound':
            plotDemand = Math.max(0.2, heads * 0.08);
            break;
          case 'light':
            plotDemand = Math.max(0.3, heads * 0.12);
            break;
        }
      }
      if (plotDemand <= 0) continue;

      const tapId = `${plot.id}/tap/${kind}`;
      const requiredStoreyHeadM = kind === 'water' ? Math.max(0, (plot.storeys - 1) * 3.0) : 0;
      const priority =
        plot.use === 'sacred' || plot.use === 'rule-hall'
          ? 3
          : plot.use.startsWith('home')
            ? 2
            : 1;

      nodes.push(
        makeNode({
          id: tapId,
          netKind: kind,
          role: 'user',
          subkind: NET_KIND_RECORDS[kind].parts[0]!.subkind,
          at: plot.centre,
          elevationM: plot.elevationM,
          headM: requiredStoreyHeadM,
          capacity: 0,
          demandBase: plotDemand,
          priority,
          builtYear: plot.builtYear,
          childScopeAddress: plot.id,
          why: `${plot.use} service connection (${plot.storeys} storeys, ${plot.residents} residents)`,
        }),
      );

      links.push(
        makeLink({
          id: `${plot.id}/spur/${kind}`,
          netKind: kind,
          subkind: streetSub,
          fromNodeId: juncId,
          toNodeId: tapId,
          bidirectional: streetSub !== 'ditch' && streetSub !== 'gutter',
          points: [midPt, plot.centre],
          elevationsM: [midZ, plot.elevationM],
          widthM: 0.25,
          bearsScale: Math.max(0.8, (plotDemand * 2.8) / streetPartBaseCap),
          builtYear: plot.builtYear,
          follows: 'street',
          why: `house service spur from ${street.id} to ${plot.id}`,
        }),
      );
    }
  }

  if (
    streetJuncIds.length >= 3 &&
    (industryYear !== null || kind === 'ways' || kind === 'keeping') &&
    streetSub !== 'ditch' &&
    streetSub !== 'gutter'
  ) {
    const ringCount = Math.min(4, streetJuncIds.length);
    const ringSub = kind === 'water' ? 'ring-main' : streetSub;
    const ringYear = kind === 'ways' || kind === 'keeping' ? Math.min(ageYears, 100) : (industryYear ?? 0);
    for (let r = 0; r < ringCount; r++) {
      const aId = streetJuncIds[r]!;
      const bId = streetJuncIds[(r + 1) % ringCount]!;
      const aNode = nodes.find(n => n.id === aId)!;
      const bNode = nodes.find(n => n.id === bId)!;
      links.push(
        makeLink({
          id: `${netId}/link/ring-${r}`,
          netKind: kind,
          subkind: ringSub,
          fromNodeId: aId,
          toNodeId: bId,
          bidirectional: true,
          points: [aNode.at, bNode.at],
          elevationsM: [aNode.elevationM, bNode.elevationM],
          widthM: 0.75,
          bearsScale: 2.0,
          builtYear: ringYear,
          redundantCorridor: true,
          follows: 'older-line',
          why: 'ring of mains doubled across core streets where failure is dear',
        }),
      );
    }
    reasons.push('ring of mains closes loop across core streets for redundancy');
  }
}
