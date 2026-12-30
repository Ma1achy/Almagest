import { clamp } from '../../../../core/math/vec';
import type { PeopleBaseRecord } from '../../settlements/records';
import type { UnitDir3, Watts } from '../../settlements/units';
import { evaluateNetClockLoad } from './clock-load';
import { buildFlowAdjacency, routeFlowToTarget, type FlowGraphState } from './graph';
import { NET_KIND_RECORDS } from '../kinds';
import type {
  LinkFlowReading,
  Net,
  NodeFlowReading,
  RegionHydrologyContext,
  SolvedNet,
} from '../sickness';

export interface FlowSolveContext {
  readonly gravityMs2: number;
  readonly centreDir: UnitDir3;
  readonly dayPeriodS?: number;
  readonly yearPeriodS?: number;
  readonly tidePeriodS?: number;
  readonly people?: PeopleBaseRecord;
  readonly cutIds?: ReadonlySet<string>;
  readonly fixedDemand?: true;
  readonly availablePowerByNodeW?: Readonly<Record<string, Watts>>;
  readonly scopePowerPoolW?: Watts;
  readonly availableFuelByNodeKW?: Readonly<Record<string, number>>;
  readonly hydrology?: RegionHydrologyContext;
}

export function solveNetFlow(net: Net, context: FlowSolveContext): SolvedNet {
  const kindRecord = NET_KIND_RECORDS[net.kind];
  const clockLoad = evaluateNetClockLoad(kindRecord, {
    moment: net.moment,
    centreDir: context.centreDir,
    dayPeriodS: context.dayPeriodS,
    yearPeriodS: context.yearPeriodS,
    tidePeriodS: context.tidePeriodS,
    people: context.people,
  });

  const cuts = context.cutIds ?? new Set<string>();
  const nodeCount = net.nodes.length;
  const nodeIndexById = new Map<string, number>();
  for (let i = 0; i < nodeCount; i++) {
    nodeIndexById.set(net.nodes[i]!.id, i);
  }

  const remainingSource = new Float64Array(nodeCount);
  const remainingStoreOut = new Float64Array(nodeCount);
  const remainingStoreIn = new Float64Array(nodeCount);
  const requestedDemand = new Float64Array(nodeCount);
  const remainingDemand = new Float64Array(nodeCount);
  const sourceSupplied = new Float64Array(nodeCount);
  const storeDischarged = new Float64Array(nodeCount);
  const storeCharged = new Float64Array(nodeCount);
  const userDelivered = new Float64Array(nodeCount);
  const nodePumpPowerW = new Float64Array(nodeCount);
  const nodePowerBudgetW = new Float64Array(nodeCount);
  const sharedPowerPoolW = Math.max(0, context.scopePowerPoolW ?? 0);

  for (let i = 0; i < nodeCount; i++) {
    const node = net.nodes[i]!;
    const active = node.state !== 'ruined' && node.state !== 'failed' && !cuts.has(node.id);
    if (context.availablePowerByNodeW && Object.hasOwn(context.availablePowerByNodeW, node.id)) {
      nodePowerBudgetW[i] = Math.max(0, context.availablePowerByNodeW[node.id]!);
    } else {
      nodePowerBudgetW[i] = -1;
    }
    if (!active) continue;

    if (node.role === 'source' || node.role === 'change') {
      let supplyCap = node.capacity;
      if (node.subkind === 'solar-collector' || node.subkind === 'mirror-mast') {
        supplyCap *= node.spaceAtM ? 1 : clockLoad.solarSupplyFactor;
      } else if (node.subkind === 'water-mill' || node.subkind === 'harbour') {
        supplyCap *= clockLoad.tideSupplyFactor;
      }
      if (node.role === 'change' && kindRecord.conversion && !kindRecord.conversion.forUphillHeadOnly) {
        if (kindRecord.conversion.fromNet === 'fuel' && context.availableFuelByNodeKW) {
          const fuelHere = context.availableFuelByNodeKW[node.id] ?? supplyCap * kindRecord.conversion.ratioInPerOut;
          supplyCap = Math.min(supplyCap, fuelHere / Math.max(0.01, kindRecord.conversion.ratioInPerOut));
        } else if (kindRecord.conversion.fromNet === 'power') {
          const wattsHere = nodePowerBudgetW[i]! >= 0 ? nodePowerBudgetW[i]! : sharedPowerPoolW;
          const kwHere = wattsHere / 1000;
          supplyCap = Math.min(supplyCap, kwHere / Math.max(0.001, kindRecord.conversion.ratioInPerOut));
        }
      }
      if (
        node.subkind === 'power-station' &&
        context.availableFuelByNodeKW &&
        Object.hasOwn(context.availableFuelByNodeKW, node.id)
      ) {
        // source: thermal power plant efficiency ~ 0.38 electrical kW per fuel thermal kW.
        supplyCap = Math.min(supplyCap, context.availableFuelByNodeKW[node.id]! * 0.38);
      }
      remainingSource[i] = Math.max(0, supplyCap);
    }

    if (node.role === 'store') {
      remainingStoreOut[i] = Math.max(0, Math.min(node.capacity, node.storeLevel));
      remainingStoreIn[i] = Math.max(0, Math.min(node.capacity * 0.5, node.storeCapacity - node.storeLevel));
    }

    if (node.role === 'user' || (node.demandBase > 0 && node.role === 'change')) {
      const demand = Math.max(0, node.demandBase * (context.fixedDemand ? 1 : clockLoad.demandMultiplier));
      requestedDemand[i] = demand;
      remainingDemand[i] = demand;
    }
  }

  const linkCount = net.links.length;
  const linkRemainingCap = new Float64Array(linkCount);
  const linkFlowIn = new Float64Array(linkCount);
  const linkLoss = new Float64Array(linkCount);
  const linkFlowOut = new Float64Array(linkCount);
  const linkForwardFlowOut = new Float64Array(linkCount);
  const linkReverseFlowOut = new Float64Array(linkCount);
  const linkUphillLiftM = new Float64Array(linkCount);
  const linkPumpPowerW = new Float64Array(linkCount);
  const linkLatencyS = new Float64Array(linkCount);

  const adjacency = buildFlowAdjacency(
    net,
    kindRecord,
    nodeIndexById,
    cuts,
    context.gravityMs2,
    linkRemainingCap,
    linkLatencyS,
  );

  const state: FlowGraphState = {
    nodeCount,
    linkCount,
    adjacency,
    remainingSource,
    remainingStoreOut,
    remainingStoreIn,
    remainingDemand,
    sourceSupplied,
    storeDischarged,
    storeCharged,
    userDelivered,
    nodePumpPowerW,
    nodePowerBudgetW,
    linkRemainingCap,
    linkFlowIn,
    linkLoss,
    linkFlowOut,
    linkForwardFlowOut,
    linkReverseFlowOut,
    linkUphillLiftM,
    linkPumpPowerW,
    linkLatencyS,
    sharedPowerPoolW,
    scratchCost: new Float64Array(nodeCount),
    scratchPrevNode: new Int32Array(nodeCount),
    scratchPrevArc: new Array(nodeCount).fill(null),
    scratchVisited: new Uint8Array(nodeCount),
    heapCost: new Float64Array(Math.max(16, linkCount * 2 + nodeCount)),
    heapNode: new Int32Array(Math.max(16, linkCount * 2 + nodeCount)),
  };

  const userOrder = net.nodes
    .map((node, idx) => ({ node, idx }))
    .filter(item => requestedDemand[item.idx]! > 0)
    .sort((a, b) => b.node.priority - a.node.priority || a.node.id.localeCompare(b.node.id));

  for (const item of userOrder) {
    routeFlowToTarget(state, item.idx, false, false);
  }
  for (const item of userOrder) {
    if (remainingDemand[item.idx]! > 1e-9) {
      routeFlowToTarget(state, item.idx, true, false);
    }
  }

  const storeOrder = net.nodes
    .map((node, idx) => ({ node, idx }))
    .filter(item => remainingStoreIn[item.idx]! > 0)
    .sort((a, b) => a.node.id.localeCompare(b.node.id));

  for (const item of storeOrder) {
    routeFlowToTarget(state, item.idx, false, true);
  }

  const nodeFlows: Record<string, NodeFlowReading> = {};
  const failedNodeIds: string[] = [];
  let totalSourceIn = 0;
  let totalStoreDischarged = 0;
  let totalUserDelivered = 0;
  let totalStoreCharged = 0;
  let totalDemand = 0;
  let totalShortfall = 0;
  let totalPumpPowerUsedW = 0;

  for (let i = 0; i < nodeCount; i++) {
    const node = net.nodes[i]!;
    const req = requestedDemand[i]!;
    const deliv = userDelivered[i]!;
    const shortfall = Math.max(0, req - deliv);
    const isCut = cuts.has(node.id);
    const satisfied = req <= 1e-9 ? node.state !== 'failed' && !isCut : shortfall <= Math.max(1e-6, req * 0.02);

    let stateNow = node.state;
    let givenUpReason: string | null = null;
    if (isCut) {
      stateNow = 'failed';
      givenUpReason = 'node cut directly';
    } else if (req > 1e-9 && !satisfied) {
      stateNow = deliv <= 1e-6 ? 'failed' : 'strained';
      givenUpReason =
        deliv <= 1e-6
          ? 'no live path, hydraulic head, or pumping power reaches this user'
          : `shed ${(shortfall / req * 100).toFixed(0)}% of peak load under capacity limit`;
    }
    if (stateNow === 'failed' && req > 1e-9) {
      failedNodeIds.push(node.id);
    }

    totalSourceIn += sourceSupplied[i]!;
    totalStoreDischarged += storeDischarged[i]!;
    totalUserDelivered += deliv;
    totalStoreCharged += storeCharged[i]!;
    totalDemand += req;
    totalShortfall += shortfall;
    totalPumpPowerUsedW += nodePumpPowerW[i]!;

    nodeFlows[node.id] = {
      nodeId: node.id,
      role: node.role,
      subkind: node.subkind,
      requestedDemand: req,
      sourceSupplied: sourceSupplied[i]!,
      storeDischarged: storeDischarged[i]!,
      storeCharged: storeCharged[i]!,
      delivered: deliv,
      shortfall,
      satisfied,
      powerUsedForPumpW: nodePumpPowerW[i]!,
      contaminationShare: 0,
      sicknessRate: 0,
      state: stateNow,
      givenUpReason,
    };
  }

  const linkFlows: Record<string, LinkFlowReading> = {};
  const overloadedLinkIds: string[] = [];
  let totalLosses = 0;
  let maxLatencyS = 0;

  for (let li = 0; li < linkCount; li++) {
    const link = net.links[li]!;
    const flowIn = linkFlowIn[li]!;
    const loss = linkLoss[li]!;
    const flowOut = linkFlowOut[li]!;
    const loadShare = link.bearsNow > 0 ? clamp(flowIn / link.bearsNow, 0, 1) : 0;
    const isCut = cuts.has(link.id);
    const linkState = isCut ? 'failed' : loadShare > 0.96 && link.state === 'working' ? 'strained' : link.state;
    if (loadShare > 0.98) overloadedLinkIds.push(link.id);

    totalLosses += loss;
    if (flowIn > 1e-9 && linkLatencyS[li]! > maxLatencyS) {
      maxLatencyS = linkLatencyS[li]!;
    }

    linkFlows[link.id] = {
      linkId: link.id,
      fromNodeId: link.fromNodeId,
      toNodeId: link.toNodeId,
      bearsNow: isCut ? 0 : link.bearsNow,
      flowIn,
      loss,
      flowOut,
      forwardFlowOut: linkForwardFlowOut[li]!,
      reverseFlowOut: linkReverseFlowOut[li]!,
      loadShare,
      uphillLiftM: linkUphillLiftM[li]!,
      pumpPowerUsedW: linkPumpPowerW[li]!,
      latencyS: linkLatencyS[li]!,
      state: linkState,
    };
  }

  return {
    net,
    nodeFlows,
    linkFlows,
    totalSourceIn,
    totalStoreDischarged,
    totalUserDelivered,
    totalStoreCharged,
    totalLosses,
    totalDemand,
    totalShortfall,
    totalPumpPowerUsedW,
    maxLatencyS,
    failedNodeIds,
    overloadedLinkIds,
    sickness: [],
  };
}
