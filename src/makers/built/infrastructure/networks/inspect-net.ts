import { failed, succeeded, type Result } from '../../../../core/result';
import { solveCoupledNets } from './coupled-flow';
import type { FlowSolveContext } from './flow';
import type {
  InfrastructureFault,
  Net,
  NetKindId,
  Seconds,
  SicknessIncident,
  SolvedNet,
} from '../types';

export interface UpstreamTraceLeg {
  readonly netKind: NetKindId;
  readonly linkId: string;
  readonly fromNodeId: string;
  readonly toNodeId: string;
  readonly subkind: string;
  readonly flowIn: number;
  readonly loss: number;
  readonly flowOut: number;
  readonly uphillLiftM: number;
  readonly pumpPowerUsedW: number;
}

export interface TapToSourceTrace {
  readonly targetNodeId: string;
  readonly primaryNetKind: NetKindId;
  readonly sourceNodeIds: readonly string[];
  readonly visitedNodeIds: readonly string[];
  readonly legs: readonly UpstreamTraceLeg[];
  readonly coupledPowerSourceIds: readonly string[];
  readonly why: readonly string[];
}

export interface CutImpactReport {
  readonly cutIds: readonly string[];
  readonly newlyFailedNodeIds: readonly string[];
  readonly degradedNodeIds: readonly string[];
  readonly unaffectedSatisfiedNodeIds: readonly string[];
  readonly affectedNetKinds: readonly NetKindId[];
  readonly newSickness: readonly SicknessIncident[];
  readonly estimatedMendDurationS: Seconds | null;
  readonly givenUpNodeIds: readonly string[];
  readonly beforeByKind: Readonly<Partial<Record<NetKindId, SolvedNet>>>;
  readonly afterByKind: Readonly<Partial<Record<NetKindId, SolvedNet>>>;
  readonly why: readonly string[];
}

function traceWithinSingleSolvedNet(
  solved: SolvedNet,
  startNodeId: string,
): {
  readonly sources: string[];
  readonly visited: string[];
  readonly legs: UpstreamTraceLeg[];
  readonly poweredPumpNodes: string[];
} {
  const sources: string[] = [];
  const visited = new Set<string>([startNodeId]);
  const legs: UpstreamTraceLeg[] = [];
  const poweredPumpNodes: string[] = [];
  const queue: string[] = [startNodeId];
  const nodeById = new Map(solved.net.nodes.map(n => [n.id, n]));

  while (queue.length) {
    const curId = queue.shift()!;
    const curNode = nodeById.get(curId);
    if (!curNode) continue;

    const curFlow = solved.nodeFlows[curId];
    if ((curNode.role === 'source' && (curFlow?.sourceSupplied ?? 0) > 0) || (curNode.role === 'store' && (curFlow?.storeDischarged ?? 0) > 0)) {
      sources.push(curId);
    }

    for (const link of solved.net.links) {
      const lf = solved.linkFlows[link.id];
      if (!lf || lf.flowOut <= 1e-9) continue;

      let upstreamId: string | null = null;
      if (link.toNodeId === curId && lf.forwardFlowOut > 1e-9) {
        upstreamId = link.fromNodeId;
      } else if (link.fromNodeId === curId && lf.reverseFlowOut > 1e-9) {
        upstreamId = link.toNodeId;
      }

      if (!upstreamId) continue;
      if (!legs.some(l => l.linkId === link.id)) {
        legs.push({
          netKind: solved.net.kind,
          linkId: link.id,
          fromNodeId: upstreamId,
          toNodeId: curId,
          subkind: link.subkind,
          flowIn: lf.flowIn,
          loss: lf.loss,
          flowOut: lf.flowOut,
          uphillLiftM: lf.uphillLiftM,
          pumpPowerUsedW: lf.pumpPowerUsedW,
        });
        if (lf.pumpPowerUsedW > 0) {
          poweredPumpNodes.push(upstreamId);
        }
      }

      if (!visited.has(upstreamId)) {
        visited.add(upstreamId);
        queue.push(upstreamId);
      }
    }
  }

  return { sources, visited: [...visited], legs, poweredPumpNodes };
}

export function traceTapToSource(
  solvedByKind: Readonly<Partial<Record<NetKindId, SolvedNet>>>,
  targetNodeId: string,
  preferredKind?: NetKindId,
): Result<TapToSourceTrace, InfrastructureFault> {
  const candidates: SolvedNet[] = preferredKind
    ? solvedByKind[preferredKind]
      ? [solvedByKind[preferredKind]!]
      : []
    : Object.values(solvedByKind).filter((s): s is SolvedNet => s !== undefined);

  const host = candidates.find(s => s.net.nodes.some(n => n.id === targetNodeId));
  if (!host) {
    return failed({
      kind: 'unknown-node',
      nodeId: targetNodeId,
      netId: preferredKind ?? 'all-nets',
    });
  }

  const primary = traceWithinSingleSolvedNet(host, targetNodeId);
  const coupledPowerSourceIds: string[] = [];
  const allLegs = [...primary.legs];
  const why: string[] = [];

  for (const srcId of primary.sources) {
    const srcNode = host.net.nodes.find(n => n.id === srcId);
    if (srcNode) why.push(`fed by ${srcNode.subkind} ${srcNode.id}: ${srcNode.why}`);
  }

  if (primary.poweredPumpNodes.length > 0 && solvedByKind.power) {
    for (const pumpId of primary.poweredPumpNodes) {
      const pumpNode = host.net.nodes.find(n => n.id === pumpId);
      const powerTargetId = pumpNode?.coupledPowerNodeId;
      if (powerTargetId) {
        const pTrace = traceWithinSingleSolvedNet(solvedByKind.power, powerTargetId);
        for (const leg of pTrace.legs) {
          if (!allLegs.some(l => l.linkId === leg.linkId)) allLegs.push(leg);
        }
        for (const pSrc of pTrace.sources) {
          if (!coupledPowerSourceIds.includes(pSrc)) coupledPowerSourceIds.push(pSrc);
          const pNode = solvedByKind.power.net.nodes.find(n => n.id === pSrc);
          if (pNode) why.push(`pumped uphill using power from ${pNode.subkind} ${pNode.id}`);
        }
      }
    }
    if (!coupledPowerSourceIds.length) {
      for (const pNode of solvedByKind.power.net.nodes) {
        const pf = solvedByKind.power.nodeFlows[pNode.id];
        if ((pNode.role === 'source' || pNode.role === 'change') && (pf?.sourceSupplied ?? 0) > 0) {
          coupledPowerSourceIds.push(pNode.id);
          why.push(`pumped uphill using power from ${pNode.subkind} ${pNode.id}`);
        }
      }
    }
  }

  if (!primary.sources.length) {
    why.push(`no live source currently reaches ${targetNodeId}`);
  }

  return succeeded({
    targetNodeId,
    primaryNetKind: host.net.kind,
    sourceNodeIds: primary.sources,
    visitedNodeIds: primary.visited,
    legs: allLegs,
    coupledPowerSourceIds,
    why,
  });
}

export function simulateCut(
  nets: readonly Net[],
  cutIds: readonly string[],
  context: FlowSolveContext,
): Result<CutImpactReport, InfrastructureFault> {
  const knownIds = new Set<string>();
  for (const net of nets) {
    for (const n of net.nodes) knownIds.add(n.id);
    for (const l of net.links) knownIds.add(l.id);
  }
  for (const id of cutIds) {
    if (!knownIds.has(id)) {
      return failed({ kind: 'unknown-link', linkId: id, netId: nets[0]?.id ?? 'empty' });
    }
  }

  const baseline = solveCoupledNets(nets, context);
  const mergedCuts = new Set<string>([...(context.cutIds ?? []), ...cutIds]);
  const after = solveCoupledNets(nets, { ...context, cutIds: mergedCuts });

  const newlyFailedNodeIds: string[] = [];
  const degradedNodeIds: string[] = [];
  const unaffectedSatisfiedNodeIds: string[] = [];
  const givenUpNodeIds: string[] = [];
  const affectedKinds = new Set<NetKindId>();
  const why: string[] = [];
  let maxMendS: number | null = null;

  for (const net of nets) {
    const beforeSolved = baseline[net.kind];
    const afterSolved = after[net.kind];
    if (!beforeSolved || !afterSolved) continue;

    for (const link of net.links) {
      if (cutIds.includes(link.id)) {
        affectedKinds.add(net.kind);
        if (link.keeper === 'abandoned' || link.condition < 0.2) {
          why.push(`${link.id} (${link.subkind}) is abandoned and given up rather than mended`);
        } else {
          const mendS = Math.round((3600 * (2 + link.lengthM / 250)) / Math.max(0.25, link.condition));
          maxMendS = maxMendS === null ? mendS : Math.max(maxMendS, mendS);
          why.push(`${link.id} (${link.subkind}) mends in ${(mendS / 3600).toFixed(1)} h by ${link.keeper} keeper`);
        }
      }
    }

    for (const node of net.nodes) {
      const b = beforeSolved.nodeFlows[node.id];
      const a = afterSolved.nodeFlows[node.id];
      if (!b || !a || b.requestedDemand <= 1e-9) continue;

      if (b.satisfied && !a.satisfied) {
        affectedKinds.add(net.kind);
        if (a.delivered <= 1e-6) {
          newlyFailedNodeIds.push(node.id);
          if (node.keeper === 'abandoned') givenUpNodeIds.push(node.id);
        } else {
          degradedNodeIds.push(node.id);
        }
      } else if (b.satisfied && a.satisfied && Math.abs(b.delivered - a.delivered) <= 1e-6) {
        unaffectedSatisfiedNodeIds.push(node.id);
      }
    }
  }

  const beforeSicknessKeys = new Set((baseline.water?.sickness ?? []).map(s => `${s.wasteNodeId}->${s.waterNodeId}`));
  const newSickness = (after.water?.sickness ?? []).filter(
    s => !beforeSicknessKeys.has(`${s.wasteNodeId}->${s.waterNodeId}`),
  );
  if (newSickness.length > 0) {
    affectedKinds.add('water');
    why.push(`cut caused ${newSickness.length} new waste-to-water contamination incident(s)`);
  }
  if (newlyFailedNodeIds.length > 0) {
    why.push(`${newlyFailedNodeIds.length} downstream user(s) lost supply across ${[...affectedKinds].join(', ')}`);
  }

  return succeeded({
    cutIds,
    newlyFailedNodeIds,
    degradedNodeIds,
    unaffectedSatisfiedNodeIds,
    affectedNetKinds: [...affectedKinds],
    newSickness,
    estimatedMendDurationS: maxMendS,
    givenUpNodeIds,
    beforeByKind: baseline,
    afterByKind: after,
    why,
  });
}
