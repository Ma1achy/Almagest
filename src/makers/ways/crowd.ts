import { failed, succeeded, type Result } from '../../core/result';
import { stream } from '../../core/stream';
import type { Vec3 } from '../../core/camera/frames';
import { SECOND, type Moment } from '../../universe/time/clock';
import { cross3, dot3, unitDir } from './ground-sample';
import type { FoundWay } from './search';

export interface CrowdCorridor {
  id: string;
  way: FoundWay;
  halfWidthM: number;
  lanesPerDirection: number;
  rightHandTraffic?: boolean;
}

export interface CrowdWalkerSpec {
  id: string;
  corridorId: string;
  direction: 1 | -1;
  lane?: number;
  departMoment: Moment;
  desiredSpeedMps: number;
  bodyWidthM: number;
  bodyLengthM: number;
  minGapM: number;
  loop?: boolean;
}

export interface CrowdObstacle {
  id: string;
  corridorId: string;
  positionM: Vec3;
  radiusM: number;
}

export interface CrowdCrossing {
  id: string;
  priorityCorridorId: string;
  priorityArcM: number;
  yieldCorridorId: string;
  yieldArcM: number;
  clearHalfSpanM: number;
  stopMarginM: number;
}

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

interface PreparedCorridor {
  spec: CrowdCorridor;
  totalLengthM: number;
  arcKnotsM: Float64Array;
  positionsM: readonly Vec3[];
  tangents: readonly Vec3[];
  normals: readonly Vec3[];
  binormals: readonly Vec3[];
  bucketSizeM: number;
  obstacleBuckets: Map<number, PreparedObstacle[]>;
  priorityCrossings: CrowdCrossing[];
  yieldCrossings: CrowdCrossing[];
}

interface PreparedObstacle {
  spec: CrowdObstacle;
  arcM: number;
  lateralM: number;
}

interface PreparedWalker {
  spec: CrowdWalkerSpec;
  lane: number;
  headwayM: number;
  defaultSideSign: 1 | -1;
}

export interface CrowdPlan {
  readonly corridors: ReadonlyMap<string, PreparedCorridor>;
  readonly laneGroups: ReadonlyMap<string, readonly PreparedWalker[]>;
  readonly walkerCount: number;
}

function sub3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function sampleCorridorGeometry(corridor: PreparedCorridor, sClampedM: number): {
  posM: Vec3;
  tangent: Vec3;
  normal: Vec3;
  binormal: Vec3;
} {
  const { arcKnotsM, positionsM, tangents, normals, binormals, totalLengthM } = corridor;
  const s = Math.max(0, Math.min(totalLengthM, sClampedM));
  let lo = 0, hi = arcKnotsM.length - 2;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (arcKnotsM[mid + 1]! <= s) lo = mid + 1;
    else hi = mid;
  }
  const s0 = arcKnotsM[lo]!, s1 = arcKnotsM[lo + 1]!;
  const t = s1 > s0 ? (s - s0) / (s1 - s0) : 0;
  const p0 = positionsM[lo]!, p1 = positionsM[lo + 1]!;
  const posM: Vec3 = [
    p0[0] + (p1[0] - p0[0]) * t,
    p0[1] + (p1[1] - p0[1]) * t,
    p0[2] + (p1[2] - p0[2]) * t,
  ];
  return {
    posM,
    tangent: tangents[lo]!,
    normal: normals[lo]!,
    binormal: binormals[lo]!,
  };
}

function projectOntoCorridor(corridor: PreparedCorridor, pointM: Vec3): { arcM: number; lateralM: number } {
  let bestDist2 = Infinity;
  let bestArc = 0;
  let bestLat = 0;
  const { positionsM, arcKnotsM, binormals } = corridor;
  for (let i = 0; i < positionsM.length - 1; i++) {
    const a = positionsM[i]!, b = positionsM[i + 1]!;
    const ab = sub3(b, a);
    const len2 = dot3(ab, ab);
    const ap = sub3(pointM, a);
    const t = len2 > 1e-12 ? Math.max(0, Math.min(1, dot3(ap, ab) / len2)) : 0;
    const proj: Vec3 = [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t];
    const diff = sub3(pointM, proj);
    const d2 = dot3(diff, diff);
    if (d2 < bestDist2) {
      bestDist2 = d2;
      bestArc = arcKnotsM[i]! + (arcKnotsM[i + 1]! - arcKnotsM[i]!) * t;
      bestLat = dot3(diff, binormals[i]!);
    }
  }
  return { arcM: bestArc, lateralM: bestLat };
}

export type CrowdFault = { readonly kind: 'no-length'; readonly corridor: string } | { readonly kind: 'no-such-corridor'; readonly corridor: string; readonly walker: string };
export function prepareCrowdPlan(
  corridors: readonly CrowdCorridor[],
  walkers: readonly CrowdWalkerSpec[],
  obstacles: readonly CrowdObstacle[] = [],
  crossings: readonly CrowdCrossing[] = []
): Result<CrowdPlan, CrowdFault> {
  const corridorMap = new Map<string, PreparedCorridor>();
  for (const c of corridors) {
    const knots = c.way.knots;
    if (knots.length < 2) return failed({ kind: 'no-length', corridor: c.id });
    const n = knots.length;
    const arcKnotsM = new Float64Array(n);
    const positionsM: Vec3[] = new Array(n);
    const tangents: Vec3[] = new Array(n);
    const normals: Vec3[] = new Array(n);
    const binormals: Vec3[] = new Array(n);
    positionsM[0] = knots[0]!.positionM;
    for (let i = 1; i < n; i++) {
      positionsM[i] = knots[i]!.positionM;
      const d = Math.hypot(
        positionsM[i]![0] - positionsM[i - 1]![0],
        positionsM[i]![1] - positionsM[i - 1]![1],
        positionsM[i]![2] - positionsM[i - 1]![2]
      );
      arcKnotsM[i] = arcKnotsM[i - 1]! + Math.max(1e-6, d);
    }
    for (let i = 0; i < n; i++) {
      const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1);
      const up = unitDir(positionsM[i]!);
      const chord = sub3(positionsM[i1]!, positionsM[i0]!);
      const flat = sub3(chord, [up[0] * dot3(chord, up), up[1] * dot3(chord, up), up[2] * dot3(chord, up)]);
      const fwd = Math.hypot(...flat) > 1e-12 ? unitDir(flat) : unitDir(cross3([0, 0, 1], up));
      const right = unitDir(cross3(fwd, up));
      normals[i] = up;
      tangents[i] = fwd;
      binormals[i] = right;
    }
    const prepared: PreparedCorridor = {
      spec: c,
      totalLengthM: arcKnotsM[n - 1]!,
      arcKnotsM,
      positionsM,
      tangents,
      normals,
      binormals,
      bucketSizeM: 16,
      obstacleBuckets: new Map(),
      priorityCrossings: crossings.filter(x => x.priorityCorridorId === c.id),
      yieldCrossings: crossings.filter(x => x.yieldCorridorId === c.id),
    };
    corridorMap.set(c.id, prepared);
  }

  for (const obs of obstacles) {
    const corr = corridorMap.get(obs.corridorId);
    if (!corr) continue;
    const { arcM, lateralM } = projectOntoCorridor(corr, obs.positionM);
    const reachM = (obs.radiusM + corr.spec.halfWidthM + 2) * 3;
    const b0 = Math.floor((arcM - reachM) / corr.bucketSizeM);
    const b1 = Math.floor((arcM + reachM) / corr.bucketSizeM);
    const item: PreparedObstacle = { spec: obs, arcM, lateralM };
    for (let b = b0; b <= b1; b++) {
      let list = corr.obstacleBuckets.get(b);
      if (!list) corr.obstacleBuckets.set(b, list = []);
      list.push(item);
    }
  }

  const canonicalWalkers = [...walkers].sort((a, b) =>
    a.departMoment < b.departMoment ? -1 : a.departMoment > b.departMoment ? 1 : a.id.localeCompare(b.id)
  );

  const mutableGroups = new Map<string, PreparedWalker[]>();
  for (let i = 0; i < canonicalWalkers.length; i++) {
    const w = canonicalWalkers[i]!;
    const corr = corridorMap.get(w.corridorId);
    if (!corr) return failed({ kind: 'no-such-corridor', corridor: w.corridorId, walker: w.id });
    const lanes = Math.max(1, corr.spec.lanesPerDirection);
    let hash = 0;
    for (let c = 0; c < w.id.length; c++) hash = Math.imul(hash ^ w.id.charCodeAt(c), 0x01000193) >>> 0;
    const lane = w.lane !== undefined ? Math.max(0, Math.min(lanes - 1, w.lane)) : stream(hash, 'ways.lane', 0) % lanes;
    const defaultSideSign: 1 | -1 = stream(hash, 'ways.side', 0) & 1 ? 1 : -1;
    const headwayM = Math.max(0.05, w.bodyLengthM + w.minGapM);
    const groupKey = `${w.corridorId}:${w.direction}:${lane}`;
    let list = mutableGroups.get(groupKey);
    if (!list) mutableGroups.set(groupKey, list = []);
    list.push({ spec: w, lane, headwayM, defaultSideSign });
  }

  return succeeded({ corridors: corridorMap, laneGroups: mutableGroups, walkerCount: canonicalWalkers.length });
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
