import { clamp } from '../../../../core/math/vec';
import type { Metres, Ratio } from '../../settlements/units';
import type { Net, NetKindRecord, NetNode } from '../types';

export interface DirectedArc {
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

export interface FlowGraphState {
  readonly nodeCount: number;
  readonly linkCount: number;
  readonly adjacency: DirectedArc[][];
  readonly remainingSource: Float64Array;
  readonly remainingStoreOut: Float64Array;
  readonly remainingStoreIn: Float64Array;
  readonly remainingDemand: Float64Array;
  readonly sourceSupplied: Float64Array;
  readonly storeDischarged: Float64Array;
  readonly storeCharged: Float64Array;
  readonly userDelivered: Float64Array;
  readonly nodePumpPowerW: Float64Array;
  readonly nodePowerBudgetW: Float64Array;
  readonly linkRemainingCap: Float64Array;
  readonly linkFlowIn: Float64Array;
  readonly linkLoss: Float64Array;
  readonly linkFlowOut: Float64Array;
  readonly linkForwardFlowOut: Float64Array;
  readonly linkReverseFlowOut: Float64Array;
  readonly linkUphillLiftM: Float64Array;
  readonly linkPumpPowerW: Float64Array;
  readonly linkLatencyS: Float64Array;
  sharedPowerPoolW: number;
  readonly scratchCost: Float64Array;
  readonly scratchPrevNode: Int32Array;
  readonly scratchPrevArc: (DirectedArc | null)[];
  readonly scratchVisited: Uint8Array;
  heapCost: Float64Array;
  heapNode: Int32Array;
}

function linkLossShare(lengthM: Metres, lossPerKm: Ratio, condition: Ratio): Ratio {
  if (lengthM <= 0 || lossPerKm <= 0) return 0;
  const wearMultiplier = 1 + 0.85 * (1 - clamp(condition, 0, 1));
  const exponent = (lossPerKm * (lengthM / 1000)) * wearMultiplier;
  return clamp(1 - Math.exp(-exponent), 0, 1) * 0.95;
}

function hydraulicHeadOf(node: NetNode): Metres {
  return node.elevationM + node.headM;
}

export function buildFlowAdjacency(
  net: Net,
  kindRecord: NetKindRecord,
  nodeIndexById: ReadonlyMap<string, number>,
  cuts: ReadonlySet<string>,
  gravityMs2: number,
  linkRemainingCap: Float64Array,
  linkLatencyS: Float64Array,
): DirectedArc[][] {
  const adjacency: DirectedArc[][] = Array.from({ length: net.nodes.length }, () => []);

  for (let li = 0; li < net.links.length; li++) {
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
        const isOpenChannel =
          link.subkind === 'ditch' || link.subkind === 'gutter' || link.subkind === 'canal-to-field';
        if (headV > headU + 1e-6) {
          if (isOpenChannel) return;
          liftM = headV - headU;
          // source: hydraulic pumping power P = rho * g * (Q_L_s * 1e-3 m^3/L) * dH / eta.
          wattsPerUnit =
            (kindRecord.fluidDensityKgM3 * Math.max(0.1, gravityMs2) * 1e-3 * liftM) /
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

  return adjacency;
}

function maxPowerForArc(state: FlowGraphState, arc: DirectedArc): number {
  if (arc.wattsPerUnitInflow <= 0) return Infinity;
  const localBudget = state.nodePowerBudgetW[arc.fromIndex]!;
  const availW = localBudget >= 0 ? localBudget : state.sharedPowerPoolW;
  return Math.max(0, availW / arc.wattsPerUnitInflow);
}

function spendPowerForArc(state: FlowGraphState, arc: DirectedArc, inflow: number): void {
  if (arc.wattsPerUnitInflow <= 0 || inflow <= 0) return;
  const watts = inflow * arc.wattsPerUnitInflow;
  if (state.nodePowerBudgetW[arc.fromIndex]! >= 0) {
    state.nodePowerBudgetW[arc.fromIndex] = Math.max(0, state.nodePowerBudgetW[arc.fromIndex]! - watts);
  } else {
    state.sharedPowerPoolW = Math.max(0, state.sharedPowerPoolW - watts);
  }
  state.nodePumpPowerW[arc.fromIndex]! += watts;
  state.linkPumpPowerW[arc.linkIndex]! += watts;
  if (arc.uphillLiftM > state.linkUphillLiftM[arc.linkIndex]!) {
    state.linkUphillLiftM[arc.linkIndex] = arc.uphillLiftM;
  }
}

export function routeFlowToTarget(
  state: FlowGraphState,
  targetIdx: number,
  allowStoresAsSource: boolean,
  targetIsStoreCharge: boolean,
): void {
  const { nodeCount, linkCount, adjacency } = state;
  const need = () =>
    targetIsStoreCharge ? state.remainingStoreIn[targetIdx]! : state.remainingDemand[targetIdx]!;

  for (let guard = 0; guard < nodeCount + linkCount + 8 && need() > 1e-9; guard++) {
    const bestCost = state.scratchCost;
    const prevNode = state.scratchPrevNode;
    const prevArc = state.scratchPrevArc;
    const visited = state.scratchVisited;
    let heapCost = state.heapCost;
    let heapNode = state.heapNode;
    bestCost.fill(Infinity);
    prevNode.fill(-1);
    prevArc.fill(null);
    visited.fill(0);
    let heapSize = 0;

    const pushHeap = (cost: number, node: number) => {
      if (heapSize === heapCost.length) {
        const nextCost = new Float64Array(heapCost.length * 2);
        const nextNode = new Int32Array(heapNode.length * 2);
        nextCost.set(heapCost);
        nextNode.set(heapNode);
        heapCost = nextCost;
        heapNode = nextNode;
        state.heapCost = heapCost;
        state.heapNode = heapNode;
      }
      let i = heapSize++;
      while (i > 0) {
        const parent = (i - 1) >> 1;
        const pCost = heapCost[parent]!;
        if (pCost < cost || (pCost === cost && heapNode[parent]! <= node)) break;
        heapCost[i] = pCost;
        heapNode[i] = heapNode[parent]!;
        i = parent;
      }
      heapCost[i] = cost;
      heapNode[i] = node;
    };

    const popHeap = (): number => {
      const top = heapNode[0]!;
      const lastCost = heapCost[--heapSize]!;
      const lastNode = heapNode[heapSize]!;
      let i = 0;
      for (;;) {
        let child = 2 * i + 1;
        if (child >= heapSize) break;
        if (child + 1 < heapSize) {
          const leftC = heapCost[child]!;
          const rightC = heapCost[child + 1]!;
          if (rightC < leftC || (rightC === leftC && heapNode[child + 1]! < heapNode[child]!)) child++;
        }
        const cCost = heapCost[child]!;
        if (cCost > lastCost || (cCost === lastCost && heapNode[child]! >= lastNode)) break;
        heapCost[i] = cCost;
        heapNode[i] = heapNode[child]!;
        i = child;
      }
      heapCost[i] = lastCost;
      heapNode[i] = lastNode;
      return top;
    };

    for (let s = 0; s < nodeCount; s++) {
      const avail = state.remainingSource[s]! + (allowStoresAsSource ? state.remainingStoreOut[s]! : 0);
      if (avail > 1e-9) {
        const cost = state.remainingSource[s]! > 1e-9 ? 0 : 0.05;
        bestCost[s] = cost;
        pushHeap(cost, s);
      }
    }

    while (heapSize > 0) {
      const minCost = heapCost[0]!;
      const u = popHeap();
      if (visited[u]) continue;
      if (u === targetIdx) break;
      visited[u] = 1;

      for (const arc of adjacency[u]!) {
        const v = arc.toIndex;
        if (visited[v]) continue;
        if (v !== targetIdx) {
          const vAdj = adjacency[v]!;
          if (vAdj.length === 0 || (vAdj.length === 1 && vAdj[0]!.toIndex === u)) continue;
        }
        const capRem = Math.min(state.linkRemainingCap[arc.linkIndex]!, maxPowerForArc(state, arc));
        if (capRem <= 1e-9) continue;
        const pumpPenalty = arc.wattsPerUnitInflow > 0 ? 0.04 : 0;
        const stepCost = -Math.log(arc.efficiency) + 1e-4 + pumpPenalty;
        const cand = minCost + stepCost;
        if (cand < bestCost[v]! - 1e-12) {
          bestCost[v] = cand;
          prevNode[v] = u;
          prevArc[v] = arc;
          pushHeap(cand, v);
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

    const sourceAvail =
      state.remainingSource[sourceIdx]! + (allowStoresAsSource ? state.remainingStoreOut[sourceIdx]! : 0);
    let maxSourceInjection = Math.min(sourceAvail, need() / cumulativeEfficiency);

    for (let k = 0; k < pathArcs.length; k++) {
      const arc = pathArcs[k]!;
      const capAtArc = Math.min(state.linkRemainingCap[arc.linkIndex]!, maxPowerForArc(state, arc));
      maxSourceInjection = Math.min(maxSourceInjection, capAtArc / prefixEff[k]!);
    }

    if (maxSourceInjection <= 1e-9) break;

    const fromPrimarySource = Math.min(state.remainingSource[sourceIdx]!, maxSourceInjection);
    const fromStore = maxSourceInjection - fromPrimarySource;
    state.remainingSource[sourceIdx]! -= fromPrimarySource;
    state.sourceSupplied[sourceIdx]! += fromPrimarySource;
    if (fromStore > 0) {
      state.remainingStoreOut[sourceIdx]! -= fromStore;
      state.storeDischarged[sourceIdx]! += fromStore;
    }

    let flowCursor = maxSourceInjection;
    for (const arc of pathArcs) {
      const inflow = flowCursor;
      const outflow = inflow * arc.efficiency;
      const loss = inflow - outflow;
      state.linkRemainingCap[arc.linkIndex]! = Math.max(0, state.linkRemainingCap[arc.linkIndex]! - inflow);
      state.linkFlowIn[arc.linkIndex]! += inflow;
      state.linkLoss[arc.linkIndex]! += loss;
      state.linkFlowOut[arc.linkIndex]! += outflow;
      if (arc.isReverse) state.linkReverseFlowOut[arc.linkIndex]! += outflow;
      else state.linkForwardFlowOut[arc.linkIndex]! += outflow;
      spendPowerForArc(state, arc, inflow);
      flowCursor = outflow;
    }

    if (targetIsStoreCharge) {
      state.remainingStoreIn[targetIdx]! = Math.max(0, state.remainingStoreIn[targetIdx]! - flowCursor);
      state.storeCharged[targetIdx]! += flowCursor;
    } else {
      state.remainingDemand[targetIdx]! = Math.max(0, state.remainingDemand[targetIdx]! - flowCursor);
      state.userDelivered[targetIdx]! += flowCursor;
    }
  }
}
