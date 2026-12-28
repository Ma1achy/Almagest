import { failed, succeeded, type Result } from '../../../core/result';
import { stream } from '../../../core/stream';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { Moment } from '../../../universe/time/clock';
import { cross3, dot3, unitDir } from './ground-sample';
import type { FoundWay } from './routes/search';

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

export function sampleCorridorGeometry(corridor: PreparedCorridor, sClampedM: number): {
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

export type CrowdFault =
  | { readonly kind: 'no-length'; readonly corridor: string }
  | { readonly kind: 'no-such-corridor'; readonly corridor: string; readonly walker: string };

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
