import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { SECOND, type Moment } from '../../../universe/time/clock';
import {
  sampleCorridorGeometry,
  type CrowdCorridor,
  type CrowdPlan,
  type CrowdWalkerSpec,
} from './crowd-plan';

export interface CrowdWalkerState {
  id: string;
  corridorId: string;
  direction: 1 | -1;
  lane: number;
  arcM: number;
  nominalArcM: number;
  lateralOffsetM: number;
  positionM: Vec3;
  headingVec: Vec3;
  speedMps: number;
  yielding: boolean;
  queued: boolean;
}

export interface CrowdEvalStats {
  walkerCount: number;
  nominalEvals: number;
  headwayChecks: number;
  crossingChecks: number;
  obstacleChecks: number;
  totalOps: number;
  opsPerWalker: number;
}

function nominalTravelDistanceM(walker: CrowdWalkerSpec, totalLengthM: number, atMoment: Moment): number {
  const dtTicks = atMoment - walker.departMoment;
  if (dtTicks <= 0n) return 0;
  const rawM = (Number(dtTicks) / Number(SECOND)) * walker.desiredSpeedMps;
  if (walker.loop && totalLengthM > 0) {
    return rawM - Math.floor(rawM / totalLengthM) * totalLengthM;
  }
  return Math.min(totalLengthM, rawM);
}

function laneLateralCenterM(corridor: CrowdCorridor, direction: 1 | -1, lane: number, bodyWidthM: number): number {
  const lanes = Math.max(1, corridor.lanesPerDirection);
  const handSign = (corridor.rightHandTraffic ?? true) ? 1 : -1;
  const sideSign = direction * handSign;
  const usableHalf = Math.max(bodyWidthM * 0.5, corridor.halfWidthM - bodyWidthM * 0.5);
  const laneSlotWidth = usableHalf / lanes;
  return sideSign * ((lane + 0.5) * laneSlotWidth);
}

export function evaluateCrowdAtMoment(
  plan: CrowdPlan,
  atMoment: Moment
): { states: Map<string, CrowdWalkerState>; stats: CrowdEvalStats } {
  const stats: CrowdEvalStats = {
    walkerCount: plan.walkerCount,
    nominalEvals: 0,
    headwayChecks: 0,
    crossingChecks: 0,
    obstacleChecks: 0,
    totalOps: 0,
    opsPerWalker: 0,
  };

  const occupiedCrossings = new Set<string>();
  const nominalByGroup = new Map<string, Float64Array>();

  for (const [groupKey, list] of plan.laneGroups) {
    const corr = plan.corridors.get(list[0]!.spec.corridorId)!;
    const L = corr.totalLengthM;
    const arr = new Float64Array(list.length);
    for (let i = 0; i < list.length; i++) {
      const w = list[i]!.spec;
      const distM = nominalTravelDistanceM(w, L, atMoment);
      arr[i] = distM;
      stats.nominalEvals++;
      if (corr.priorityCrossings.length > 0) {
        const sCorridor = w.direction === 1 ? distM : L - distM;
        for (let c = 0; c < corr.priorityCrossings.length; c++) {
          const cross = corr.priorityCrossings[c]!;
          stats.crossingChecks++;
          if (Math.abs(sCorridor - cross.priorityArcM) <= cross.clearHalfSpanM) {
            occupiedCrossings.add(cross.id);
          }
        }
      }
    }
    nominalByGroup.set(groupKey, arr);
  }

  const states = new Map<string, CrowdWalkerState>();

  for (const [groupKey, list] of plan.laneGroups) {
    const corr = plan.corridors.get(list[0]!.spec.corridorId)!;
    const L = corr.totalLengthM;
    const nominals = nominalByGroup.get(groupKey)!;

    const order = Array.from({ length: list.length }, (_, idx) => idx);
    if (list[0]!.spec.loop) {
      order.sort((a, b) => nominals[b]! - nominals[a]!);
    }

    // source: Newell 2002, Transp. Res. B 36:195, exact variational prefix-min headway envelope.
    let prefixHeadwayM = 0;
    let envelopeMin = Infinity;

    for (let rank = 0; rank < order.length; rank++) {
      const idx = order[rank]!;
      const pw = list[idx]!;
      const w = pw.spec;
      let capDistM = nominals[idx]!;
      let yielding = false;

      if (corr.yieldCrossings.length > 0) {
        for (let c = 0; c < corr.yieldCrossings.length; c++) {
          const cross = corr.yieldCrossings[c]!;
          stats.crossingChecks++;
          if (!occupiedCrossings.has(cross.id)) continue;
          const yieldDistAlongDir = w.direction === 1 ? cross.yieldArcM : L - cross.yieldArcM;
          const stopLineM = Math.max(0, yieldDistAlongDir - cross.stopMarginM);
          const enteredBeforeTicks = stepsBeforeCheck(w, stopLineM, atMoment);
          if (!enteredBeforeTicks && capDistM > stopLineM && capDistM < yieldDistAlongDir + cross.clearHalfSpanM) {
            capDistM = stopLineM;
            yielding = true;
          }
        }
      }

      if (rank > 0) prefixHeadwayM += pw.headwayM;
      stats.headwayChecks++;
      const candidateEnvelope = capDistM + prefixHeadwayM;
      let actualDistM = capDistM;
      let queued = false;
      if (candidateEnvelope >= envelopeMin) {
        actualDistM = Math.max(0, envelopeMin - prefixHeadwayM);
        if (actualDistM < capDistM - 1e-6) queued = true;
      } else {
        envelopeMin = candidateEnvelope;
      }

      const arcM = w.direction === 1 ? actualDistM : Math.max(0, L - actualDistM);
      const nominalArcM = w.direction === 1 ? nominals[idx]! : Math.max(0, L - nominals[idx]!);
      let lateralM = laneLateralCenterM(corr.spec, w.direction, pw.lane, w.bodyWidthM);

      const bucket = Math.floor(arcM / corr.bucketSizeM);
      const localObs = corr.obstacleBuckets.get(bucket);
      if (localObs) {
        const seen = new Set<string>();
        for (let o = 0; o < localObs.length; o++) {
          const obs = localObs[o]!;
          if (seen.has(obs.spec.id)) continue;
          seen.add(obs.spec.id);
          stats.obstacleChecks++;
          const dx = arcM - obs.arcM;
          const exclM = obs.spec.radiusM + w.bodyWidthM * 0.5 + Math.max(0.1, w.minGapM * 0.25);
          const shellM = 2.5 * exclM;
          if (Math.abs(dx) >= shellM) continue;
          const dy = lateralM - obs.lateralM;
          if (Math.abs(dy) >= shellM) continue;
          // source: C1 super-elliptic streamline envelope guaranteeing dx^2 + dy_new^2 >= (1.04 * exclM)^2.
          const u = dx / shellM;
          const minLateral = 1.04 * exclM * Math.pow(1 - u * u, 1.5);
          const sideSign = Math.abs(dy) > 1e-5 ? Math.sign(dy) : pw.defaultSideSign;
          const deflectedDy = sideSign * Math.hypot(dy, minLateral);
          lateralM = obs.lateralM + deflectedDy;
        }
      }

      const geom = sampleCorridorGeometry(corr, arcM);
      const positionM: Vec3 = [
        geom.posM[0] + geom.binormal[0] * lateralM,
        geom.posM[1] + geom.binormal[1] * lateralM,
        geom.posM[2] + geom.binormal[2] * lateralM,
      ];
      const started = atMoment > w.departMoment;
      const finished = !w.loop && actualDistM >= L - 1e-6;
      const speedMps = !started || finished || yielding || (queued && actualDistM <= 1e-6)
        ? 0
        : queued
          ? w.desiredSpeedMps * 0.5
          : w.desiredSpeedMps;
      const headingVec: Vec3 = w.direction === 1
        ? geom.tangent
        : [-geom.tangent[0], -geom.tangent[1], -geom.tangent[2]];

      states.set(w.id, {
        id: w.id,
        corridorId: w.corridorId,
        direction: w.direction,
        lane: pw.lane,
        arcM,
        nominalArcM,
        lateralOffsetM: lateralM,
        positionM,
        headingVec,
        speedMps,
        yielding,
        queued,
      });
    }
  }

  stats.totalOps = stats.nominalEvals + stats.headwayChecks + stats.crossingChecks + stats.obstacleChecks;
  stats.opsPerWalker = stats.walkerCount > 0 ? stats.totalOps / stats.walkerCount : 0;
  return { states, stats };
}

function stepsBeforeCheck(walker: CrowdWalkerSpec, stopLineM: number, atMoment: Moment): boolean {
  const dtS = Number(atMoment - walker.departMoment) / Number(SECOND);
  if (dtS <= 0) return false;
  return dtS * walker.desiredSpeedMps > stopLineM + walker.bodyLengthM * 2 + 1.5;
}
