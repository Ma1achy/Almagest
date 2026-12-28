import { traceDownhillPath, gridCellOf, type RegionGrid } from '../settlements/siting/terrain';
import { clampUnit, distance2M, smoothStep, type Metres, type Ratio } from '../settlements/units';
import type {
  LinkFlowReading,
  Net,
  NetKindId,
  NetNode,
  NodeFlowReading,
  SicknessIncident,
  SolvedNet,
} from './types';

export type {
  LinkFlowReading,
  Net,
  NetKindId,
  NetNode,
  NodeFlowReading,
  SicknessIncident,
  SolvedNet,
};

export interface RegionHydrologyContext {
  readonly grid?: RegionGrid;
  readonly maxSeepageDistanceM?: Metres;
}

export function evaluateWasteWaterSickness(
  solvedWater: SolvedNet,
  solvedWaste: SolvedNet,
  isNodePowered: (node: NetNode) => boolean,
  hydrology?: RegionHydrologyContext,
): SolvedNet {
  const maxSeepageM = hydrology?.maxSeepageDistanceM ?? 160;
  const wasteHazards: { readonly node: NetNode; readonly rawStrength: Ratio; readonly why: string }[] = [];

  for (const node of solvedWaste.net.nodes) {
    const reading = solvedWaste.nodeFlows[node.id];
    if (node.subkind === 'tip') {
      const inflow = solvedWaste.net.links
        .filter(l => l.toNodeId === node.id || (l.bidirectional && l.fromNodeId === node.id))
        .reduce((s, l) => s + (solvedWaste.linkFlows[l.id]?.flowOut ?? 0), 0);
      const strength = clampUnit(inflow > 0 ? 0.85 : node.demandBase > 0 ? 0.5 : 0.35);
      if (strength > 0) {
        wasteHazards.push({ node, rawStrength: strength, why: 'untreated waste tip discharges near surface water' });
      }
    } else if (node.subkind === 'clean-works') {
      const working = node.state !== 'ruined' && node.state !== 'failed' && isNodePowered(node);
      const cleaned = working ? clampUnit(node.treatmentShare) : 0;
      const untreated = clampUnit(1 - cleaned);
      if (untreated > 0.12) {
        wasteHazards.push({
          node,
          rawStrength: untreated,
          why: working
            ? `partial treatment leaves ${(untreated * 100).toFixed(0)}% effluent`
            : 'unpowered or broken clean-works spills raw waste',
        });
      }
    } else if (reading && !reading.satisfied && reading.shortfall > 0) {
      wasteHazards.push({
        node,
        rawStrength: clampUnit(reading.shortfall / Math.max(1e-6, reading.requestedDemand)),
        why: 'blocked or broken drain overflows into street ground',
      });
    }
  }

  for (const link of solvedWaste.net.links) {
    const lf = solvedWaste.linkFlows[link.id];
    if (link.subkind === 'gutter' || lf?.state === 'failed') {
      const midPt = link.points[Math.floor(link.points.length / 2)];
      const midZ = link.elevationsM[Math.floor(link.elevationsM.length / 2)] ?? 0;
      const proxyNode = solvedWaste.net.nodes.find(n => n.id === link.fromNodeId);
      if (midPt && proxyNode) {
        const leakStrength = lf?.state === 'failed' ? 0.75 : 0.3;
        wasteHazards.push({
          node: { ...proxyNode, id: link.id, at: midPt, elevationM: midZ },
          rawStrength: leakStrength,
          why: lf?.state === 'failed' ? 'ruptured waste pipe leaks underground' : 'open waste gutter seeps into soil',
        });
      }
    }
  }

  if (!wasteHazards.length) return solvedWater;

  const sourceContamination = new Map<string, { share: Ratio; hazardId: string; distM: Metres; dropM: Metres; why: string }>();

  for (const waterNode of solvedWater.net.nodes) {
    const vulnerable =
      waterNode.subkind === 'well' ||
      waterNode.subkind === 'spring' ||
      waterNode.role === 'source' ||
      waterNode.condition < 0.55;
    if (!vulnerable) continue;

    for (const hazard of wasteHazards) {
      const distM = distance2M(hazard.node.at, waterNode.at);
      const dropM = hazard.node.elevationM - waterNode.elevationM;
      let hydrologicallyLinked = distM <= maxSeepageM && dropM >= -1.5;

      if (!hydrologicallyLinked && hydrology?.grid && dropM >= 0) {
        const grid = hydrology.grid;
        const startCell = gridCellOf(grid, hazard.node.at[0], hazard.node.at[1]);
        const targetCell = gridCellOf(grid, waterNode.at[0], waterNode.at[1]);
        const path = traceDownhillPath(grid, startCell, 48);
        hydrologicallyLinked = path.some(step => step.cell === targetCell);
      }

      if (!hydrologicallyLinked) continue;

      const proximity = smoothStep(maxSeepageM * 1.5, 8, Math.min(distM, maxSeepageM * 1.4));
      const slopeBoost = dropM > 0 ? 1 : 0.65;
      const contam = clampUnit(hazard.rawStrength * proximity * slopeBoost);
      if (contam <= 0.02) continue;

      const prev = sourceContamination.get(waterNode.id);
      if (!prev || contam > prev.share) {
        sourceContamination.set(waterNode.id, {
          share: contam,
          hazardId: hazard.node.id,
          distM,
          dropM,
          why: `${hazard.why} (${distM.toFixed(0)} m away, ${dropM.toFixed(1)} m drop to ${waterNode.subkind})`,
        });
      }
    }
  }

  if (!sourceContamination.size) return solvedWater;

  const contamByNode = new Map<string, Ratio>();
  const originByNode = new Map<string, string>();
  for (const [nodeId, hit] of sourceContamination) {
    contamByNode.set(nodeId, hit.share);
    originByNode.set(nodeId, nodeId);
  }

  for (let pass = 0; pass < solvedWater.net.nodes.length; pass++) {
    let changed = false;
    for (const link of solvedWater.net.links) {
      const lf = solvedWater.linkFlows[link.id];
      if (!lf || lf.flowOut <= 1e-9) continue;
      const directedPairs: [string, string][] = [];
      if (lf.forwardFlowOut > 1e-9) directedPairs.push([link.fromNodeId, link.toNodeId]);
      if (lf.reverseFlowOut > 1e-9) directedPairs.push([link.toNodeId, link.fromNodeId]);

      for (const [u, v] of directedPairs) {
        const uContam = contamByNode.get(u) ?? 0;
        if (uContam <= 0.01) continue;
        const vNode = solvedWater.net.nodes.find(n => n.id === v);
        if (vNode?.role === 'source' && !sourceContamination.has(v)) continue;
        const attenuated = clampUnit(uContam * 0.92);
        if (attenuated > (contamByNode.get(v) ?? 0) + 1e-4) {
          contamByNode.set(v, attenuated);
          originByNode.set(v, originByNode.get(u) ?? u);
          changed = true;
        }
      }
    }
    if (!changed) break;
  }

  const updatedNodeFlows: Record<string, NodeFlowReading> = {};
  const affectedByIntake = new Map<string, string[]>();

  for (const node of solvedWater.net.nodes) {
    const prev = solvedWater.nodeFlows[node.id]!;
    const contam = contamByNode.get(node.id) ?? 0;
    const deliveredWater = prev.delivered > 0 || node.role === 'source';
    const sicknessRate = deliveredWater ? clampUnit(contam * 0.78) : 0;
    updatedNodeFlows[node.id] = {
      ...prev,
      contaminationShare: deliveredWater ? contam : 0,
      sicknessRate,
    };
    if (node.role === 'user' && sicknessRate > 0.02) {
      const intakeId = originByNode.get(node.id);
      if (intakeId) {
        const list = affectedByIntake.get(intakeId) ?? [];
        list.push(node.id);
        affectedByIntake.set(intakeId, list);
      }
    }
  }

  const sickness: SicknessIncident[] = [];
  for (const [waterNodeId, hit] of sourceContamination) {
    const affected = affectedByIntake.get(waterNodeId) ?? [];
    sickness.push({
      wasteNodeId: hit.hazardId,
      waterNodeId,
      distanceM: hit.distM,
      dropM: hit.dropM,
      affectedUserIds: affected,
      contaminationShare: hit.share,
      why: hit.why,
    });
  }

  return {
    ...solvedWater,
    nodeFlows: updatedNodeFlows,
    sickness,
  };
}
