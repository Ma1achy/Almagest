import type { PeopleBaseRecord } from '../settlements/records';
import { clampUnit, type Metres, type Ratio, type UnitDir3, type Watts } from '../settlements/units';
import { evaluateNetClockLoad } from './clock-load';
import { NET_KIND_RECORDS } from './kinds';
import { evaluateWasteWaterSickness } from './sickness';
import type {
  LinkFlowReading,
  Net,
  NetKindId,
  NetNode,
  NodeFlowReading,
  RegionHydrologyContext,
  SolvedNet,
} from './sickness';

export interface FlowSolveContext {
  readonly gravityMs2: number;
  readonly centreDir: UnitDir3;
  readonly dayPeriodS?: number;
  readonly yearPeriodS?: number;
  readonly tidePeriodS?: number;
  readonly people?: PeopleBaseRecord;
  readonly cutIds?: ReadonlySet<string>;
  readonly availablePowerByNodeW?: Readonly<Record<string, Watts>>;
  readonly scopePowerPoolW?: Watts;
  readonly availableFuelByNodeKW?: Readonly<Record<string, number>>;
  readonly hydrology?: RegionHydrologyContext;
}

interface DirectedArc {
  readonly linkIndex: number;
  readonly linkId: string;
  readonly isReverse: boolean;
  readonly fromIndex: number;
  readonly toIndex: number;
  readonly efficiency: number;
  readonly lossShare: number;
  readonly uphillLiftM: Metres;
  readonly wattsPerUnitInflow: number;
  readonly latencyS: number;
}

function linkLossShare(lengthM: Metres, lossPerKm: Ratio, condition: Ratio): Ratio {
  if (lengthM <= 0 || lossPerKm <= 0) return 0;
  const wearMultiplier = 1 + 0.85 * (1 - clampUnit(condition));
  const exponent = (lossPerKm * (lengthM / 1000)) * wearMultiplier;
  return clampUnit(1 - Math.exp(-exponent)) * 0.95;
}

function hydraulicHeadOf(node: NetNode): Metres {
  return node.elevationM + node.headM;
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
  let sharedPowerPoolW = Math.max(0, context.scopePowerPoolW ?? 0);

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
      if (node.subkind === 'power-station' && context.availableFuelByNodeKW && Object.hasOwn(context.availableFuelByNodeKW, node.id)) {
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
      const demand = Math.max(0, node.demandBase * clockLoad.demandMultiplier);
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

  const adjacency: DirectedArc[][] = Array.from({ length: nodeCount }, () => []);

  for (let li = 0; li < linkCount; li++) {
    const link = net.links[li]!;
    const fromIdx = nodeIndexById.get(link.fromNodeId);
    const toIdx = nodeIndexById.get(link.toNodeId);
    const speedMs = Math.max(0.1, kindRecord.signalSpeedMs);
    linkLatencyS[li] = link.lengthM / speedMs;

    if (
      fromIdx === undefined ||
      toIdx === undefined ||
      link.state === 'ruined' ||
      link.state === 'failed' ||
      cuts.has(link.id) ||
      cuts.has(link.fromNodeId) ||
      cuts.has(link.toNodeId)
    ) {
      linkRemainingCap[li] = 0;
      continue;
    }

    linkRemainingCap[li] = Math.max(0, link.bearsNow);
    const lossShare = linkLossShare(link.lengthM, link.lossPerKm, link.condition);
    const efficiency = Math.max(0.05, 1 - lossShare);

    const addDirection = (u: number, v: number, isReverse: boolean) => {
      const uNode = net.nodes[u]!;
      const vNode = net.nodes[v]!;
      let liftM = 0;
      let wattsPerUnit = 0;

      if (kindRecord.gravityDriven) {
        const sign = kindRecord.gravitySign ?? 1;
        const headU = hydraulicHeadOf(uNode) * sign;
        const headV = hydraulicHeadOf(vNode) * sign;
        const isOpenChannel = link.subkind === 'ditch' || link.subkind === 'gutter' || link.subkind === 'canal-to-field';
        if (headV > headU + 1e-6) {
          if (isOpenChannel) return;
          liftM = headV - headU;
          // source: hydraulic pumping power P = rho * g * (Q_L_s * 1e-3 m^3/L) * dH / eta.
          wattsPerUnit =
            (kindRecord.fluidDensityKgM3 * Math.max(0.1, context.gravityMs2) * 1e-3 * liftM) /
            Math.max(0.1, kindRecord.pumpEfficiency);
        }
      }

      adjacency[u]!.push({
        linkIndex: li,
        linkId: link.id,
        isReverse,
        fromIndex: u,
        toIndex: v,
        efficiency,
        lossShare,
        uphillLiftM: liftM,
        wattsPerUnitInflow: wattsPerUnit,
        latencyS: linkLatencyS[li]!,
      });
    };

    addDirection(fromIdx, toIdx, false);
    if (link.bidirectional) {
      addDirection(toIdx, fromIdx, true);
    }
  }

  const maxPowerForArc = (arc: DirectedArc): number => {
    if (arc.wattsPerUnitInflow <= 0) return Infinity;
    const localBudget = nodePowerBudgetW[arc.fromIndex]!;
    const availW = localBudget >= 0 ? localBudget : sharedPowerPoolW;
    return Math.max(0, availW / arc.wattsPerUnitInflow);
  };

  const spendPowerForArc = (arc: DirectedArc, inflow: number) => {
    if (arc.wattsPerUnitInflow <= 0 || inflow <= 0) return;
    const watts = inflow * arc.wattsPerUnitInflow;
    if (nodePowerBudgetW[arc.fromIndex]! >= 0) {
      nodePowerBudgetW[arc.fromIndex] = Math.max(0, nodePowerBudgetW[arc.fromIndex]! - watts);
    } else {
      sharedPowerPoolW = Math.max(0, sharedPowerPoolW - watts);
    }
    nodePumpPowerW[arc.fromIndex]! += watts;
    linkPumpPowerW[arc.linkIndex]! += watts;
    if (arc.uphillLiftM > linkUphillLiftM[arc.linkIndex]!) {
      linkUphillLiftM[arc.linkIndex] = arc.uphillLiftM;
    }
  };

  const routeToTarget = (targetIdx: number, allowStoresAsSource: boolean, targetIsStoreCharge: boolean) => {
    const need = () => (targetIsStoreCharge ? remainingStoreIn[targetIdx]! : remainingDemand[targetIdx]!);
    for (let guard = 0; guard < nodeCount + linkCount + 8 && need() > 1e-9; guard++) {
      const bestCost = new Float64Array(nodeCount).fill(Infinity);
      const prevNode = new Int32Array(nodeCount).fill(-1);
      const prevArc: (DirectedArc | null)[] = new Array(nodeCount).fill(null);
      const visited = new Uint8Array(nodeCount);

      for (let s = 0; s < nodeCount; s++) {
        const avail = remainingSource[s]! + (allowStoresAsSource ? remainingStoreOut[s]! : 0);
        if (avail > 1e-9) {
          bestCost[s] = remainingSource[s]! > 1e-9 ? 0 : 0.05;
        }
      }

      for (let step = 0; step < nodeCount; step++) {
        let u = -1;
        let minCost = Infinity;
        for (let i = 0; i < nodeCount; i++) {
          if (!visited[i] && bestCost[i]! < minCost) {
            minCost = bestCost[i]!;
            u = i;
          }
        }
        if (u < 0 || u === targetIdx) break;
        visited[u] = 1;

        for (const arc of adjacency[u]!) {
          const capRem = Math.min(linkRemainingCap[arc.linkIndex]!, maxPowerForArc(arc));
          if (capRem <= 1e-9) continue;
          const pumpPenalty = arc.wattsPerUnitInflow > 0 ? 0.04 : 0;
          const stepCost = -Math.log(arc.efficiency) + 1e-4 + pumpPenalty;
          const cand = minCost + stepCost;
          if (cand < bestCost[arc.toIndex]! - 1e-12) {
            bestCost[arc.toIndex] = cand;
            prevNode[arc.toIndex] = u;
            prevArc[arc.toIndex] = arc;
          }
        }
      }

      if (!Number.isFinite(bestCost[targetIdx]!)) break;

      const pathArcs: DirectedArc[] = [];
      let cur = targetIdx;
      while (prevNode[cur]! >= 0 && prevArc[cur] !== null) {
        pathArcs.push(prevArc[cur]!);
        cur = prevNode[cur]!;
      }
      pathArcs.reverse();
      const sourceIdx = cur;

      let cumulativeEfficiency = 1;
      const prefixEff: number[] = [];
      for (const arc of pathArcs) {
        prefixEff.push(cumulativeEfficiency);
        cumulativeEfficiency *= arc.efficiency;
      }

      const sourceAvail = remainingSource[sourceIdx]! + (allowStoresAsSource ? remainingStoreOut[sourceIdx]! : 0);
      let maxSourceInjection = Math.min(sourceAvail, need() / cumulativeEfficiency);

      for (let k = 0; k < pathArcs.length; k++) {
        const arc = pathArcs[k]!;
        const capAtArc = Math.min(linkRemainingCap[arc.linkIndex]!, maxPowerForArc(arc));
        maxSourceInjection = Math.min(maxSourceInjection, capAtArc / prefixEff[k]!);
      }

      if (maxSourceInjection <= 1e-9) break;

      const fromPrimarySource = Math.min(remainingSource[sourceIdx]!, maxSourceInjection);
      const fromStore = maxSourceInjection - fromPrimarySource;
      remainingSource[sourceIdx]! -= fromPrimarySource;
      sourceSupplied[sourceIdx]! += fromPrimarySource;
      if (fromStore > 0) {
        remainingStoreOut[sourceIdx]! -= fromStore;
        storeDischarged[sourceIdx]! += fromStore;
      }

      let flowCursor = maxSourceInjection;
      for (const arc of pathArcs) {
        const inflow = flowCursor;
        const outflow = inflow * arc.efficiency;
        const loss = inflow - outflow;
        linkRemainingCap[arc.linkIndex]! = Math.max(0, linkRemainingCap[arc.linkIndex]! - inflow);
        linkFlowIn[arc.linkIndex]! += inflow;
        linkLoss[arc.linkIndex]! += loss;
        linkFlowOut[arc.linkIndex]! += outflow;
        if (arc.isReverse) linkReverseFlowOut[arc.linkIndex]! += outflow;
        else linkForwardFlowOut[arc.linkIndex]! += outflow;
        spendPowerForArc(arc, inflow);
        flowCursor = outflow;
      }

      if (targetIsStoreCharge) {
        remainingStoreIn[targetIdx]! = Math.max(0, remainingStoreIn[targetIdx]! - flowCursor);
        storeCharged[targetIdx]! += flowCursor;
      } else {
        remainingDemand[targetIdx]! = Math.max(0, remainingDemand[targetIdx]! - flowCursor);
        userDelivered[targetIdx]! += flowCursor;
      }
    }
  };

  const userOrder = net.nodes
    .map((node, idx) => ({ node, idx }))
    .filter(item => requestedDemand[item.idx]! > 0)
    .sort((a, b) => b.node.priority - a.node.priority || a.node.id.localeCompare(b.node.id));

  for (const item of userOrder) {
    routeToTarget(item.idx, false, false);
  }
  for (const item of userOrder) {
    if (remainingDemand[item.idx]! > 1e-9) {
      routeToTarget(item.idx, true, false);
    }
  }

  const storeOrder = net.nodes
    .map((node, idx) => ({ node, idx }))
    .filter(item => remainingStoreIn[item.idx]! > 0)
    .sort((a, b) => a.node.id.localeCompare(b.node.id));

  for (const item of storeOrder) {
    routeToTarget(item.idx, false, true);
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

    let state = node.state;
    let givenUpReason: string | null = null;
    if (isCut) {
      state = 'failed';
      givenUpReason = 'node cut directly';
    } else if (req > 1e-9 && !satisfied) {
      state = deliv <= 1e-6 ? 'failed' : 'strained';
      givenUpReason =
        deliv <= 1e-6
          ? 'no live path, hydraulic head, or pumping power reaches this user'
          : `shed ${(shortfall / req * 100).toFixed(0)}% of peak load under capacity limit`;
    }
    if (state === 'failed' && req > 1e-9) {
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
      state,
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
    const loadShare = link.bearsNow > 0 ? clampUnit(flowIn / link.bearsNow) : 0;
    const isCut = cuts.has(link.id);
    const state = isCut ? 'failed' : loadShare > 0.96 && link.state === 'working' ? 'strained' : link.state;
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
      state,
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

export function solveCoupledNets(
  nets: readonly Net[],
  context: FlowSolveContext,
): Readonly<Record<NetKindId, SolvedNet>> {
  const byKind = new Map<NetKindId, Net>();
  for (const net of nets) byKind.set(net.kind, net);

  const solved: Partial<Record<NetKindId, SolvedNet>> = {};

  const fuelNet = byKind.get('fuel');
  let fuelPoolKW = 0;
  if (fuelNet) {
    const solvedFuel = solveNetFlow(fuelNet, context);
    solved.fuel = solvedFuel;
    fuelPoolKW = solvedFuel.totalUserDelivered + solvedFuel.totalSourceIn;
  }

  const powerNet = byKind.get('power');
  let scopePowerPoolW = context.scopePowerPoolW ?? 0;
  const availablePowerByNodeW: Record<string, Watts> = { ...(context.availablePowerByNodeW ?? {}) };

  if (powerNet) {
    const fuelByPowerNode: Record<string, number> = { ...(context.availableFuelByNodeKW ?? {}) };
    if (fuelNet && solved.fuel) {
      for (const pNode of powerNet.nodes) {
        if (pNode.coupledFuelNodeId) {
          fuelByPowerNode[pNode.id] = solved.fuel.nodeFlows[pNode.coupledFuelNodeId]?.delivered ?? 0;
        } else if (pNode.subkind === 'power-station' && !Object.hasOwn(fuelByPowerNode, pNode.id)) {
          fuelByPowerNode[pNode.id] = fuelPoolKW;
        }
      }
    }
    const solvedPower = solveNetFlow(powerNet, {
      ...context,
      availableFuelByNodeKW: fuelNet ? fuelByPowerNode : context.availableFuelByNodeKW,
    });
    solved.power = solvedPower;
    for (const pNode of powerNet.nodes) {
      const reading = solvedPower.nodeFlows[pNode.id];
      if (reading) {
        availablePowerByNodeW[pNode.id] = reading.delivered * 1000;
      }
    }
    for (const net of nets) {
      if (net.kind === 'power' || net.kind === 'fuel') continue;
      for (const node of net.nodes) {
        if (node.coupledPowerNodeId) {
          const deliveredKW = solvedPower.nodeFlows[node.coupledPowerNodeId]?.delivered ?? 0;
          availablePowerByNodeW[node.id] = deliveredKW * 1000;
        }
      }
    }
    const activePowerSupplyKW = solvedPower.net.nodes
      .filter(n => n.state !== 'ruined' && n.state !== 'failed' && !(context.cutIds?.has(n.id)))
      .reduce((s, n) => s + (n.role === 'source' || n.role === 'change' ? n.capacity : 0), 0);
    if (context.scopePowerPoolW === undefined) {
      const allPowerLinksCut =
        solvedPower.net.links.length > 0 && solvedPower.net.links.every(l => context.cutIds?.has(l.id));
      scopePowerPoolW = allPowerLinksCut ? 0 : Math.max(solvedPower.totalUserDelivered * 1000, activePowerSupplyKW * 500);
    }
  }

  const remainingOrder: readonly NetKindId[] = [
    'water',
    'waste',
    'heat',
    'air',
    'light',
    'sound',
    'messages',
    'ways',
    'walls',
    'keeping',
  ];

  for (const kind of remainingOrder) {
    const net = byKind.get(kind);
    if (!net) continue;
    solved[kind] = solveNetFlow(net, {
      ...context,
      availablePowerByNodeW,
      scopePowerPoolW,
    });
  }

  if (solved.water && solved.waste) {
    solved.water = evaluateWasteWaterSickness(
      solved.water,
      solved.waste,
      node =>
        node.coupledPowerNodeId
          ? (availablePowerByNodeW[node.id] ?? 0) > 0
          : scopePowerPoolW > 0,
      context.hydrology,
    );
  }

  return solved as Readonly<Record<NetKindId, SolvedNet>>;
}
