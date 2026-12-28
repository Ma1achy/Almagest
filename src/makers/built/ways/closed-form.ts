import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { SECOND, moment, seconds, steps, window as clockWindow, type Moment } from '../../../universe/time/clock';
import { cellTraversalSummary, type WayMode } from './routes/cost';
import { cross3, dot3, tangentAxes, unitDir, type WayGroundSource, type WayLayer } from './ground-sample';
import type { WayBodyRecord } from './record';
import type { FoundWay, WayKnot } from './routes/search';

export interface WayStateAtMoment {
  positionM: Vec3;
  dir: Vec3;
  altitudeM: number;
  offsetFromSurfaceM: number;
  velocityMps: Vec3;
  speedMps: number;
  headingRad: number;
  layer: WayLayer;
  mode: WayMode;
  progress01: number;
  legIndex: number;
  why: string;
}

export interface RepeatingWaySchedule {
  kind: 'once' | 'loop' | 'pingpong';
  dwellS?: number;
  periodTicks?: bigint;
}

function addScaled(a: Vec3, b: Vec3, k: number): Vec3 {
  return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
}

function sub3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function hermitePoint(p0: Vec3, m0: Vec3, p1: Vec3, m1: Vec3, s: number): Vec3 {
  const s2 = s * s, s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1;
  const h10 = s3 - 2 * s2 + s;
  const h01 = -2 * s3 + 3 * s2;
  const h11 = s3 - s2;
  return [
    h00 * p0[0] + h10 * m0[0] + h01 * p1[0] + h11 * m1[0],
    h00 * p0[1] + h10 * m0[1] + h01 * p1[1] + h11 * m1[1],
    h00 * p0[2] + h10 * m0[2] + h01 * p1[2] + h11 * m1[2],
  ];
}

function hermiteDerivative(p0: Vec3, m0: Vec3, p1: Vec3, m1: Vec3, s: number): Vec3 {
  const s2 = s * s;
  const g00 = 6 * (s2 - s);
  const g10 = 3 * s2 - 4 * s + 1;
  const g01 = 6 * (s - s2);
  const g11 = 3 * s2 - 2 * s;
  return [
    g00 * p0[0] + g10 * m0[0] + g01 * p1[0] + g11 * m1[0],
    g00 * p0[1] + g10 * m0[1] + g01 * p1[1] + g11 * m1[1],
    g00 * p0[2] + g10 * m0[2] + g01 * p1[2] + g11 * m1[2],
  ];
}

function headingOnSphere(dir: Vec3, tangentVec: Vec3): number {
  const [east, north] = tangentAxes(dir);
  const e = dot3(tangentVec, east);
  const n = dot3(tangentVec, north);
  return Math.hypot(e, n) > 1e-12 ? Math.atan2(n, e) : 0;
}

function knotTangent(knots: readonly WayKnot[], index: number): Vec3 {
  if (index <= 0 || index >= knots.length - 1) return [0, 0, 0];
  const prev = knots[index - 1]!, cur = knots[index]!, next = knots[index + 1]!;
  const dtPrev = seconds(cur.arriveMoment - prev.arriveMoment);
  const dtNext = seconds(next.arriveMoment - cur.arriveMoment);
  if (!(dtPrev > 1e-6 && dtNext > 1e-6)) return [0, 0, 0];
  const vPrev = sub3(cur.positionM, prev.positionM).map(x => x / dtPrev) as Vec3;
  const vNext = sub3(next.positionM, cur.positionM).map(x => x / dtNext) as Vec3;
  // source: Fritsch & Carlson 1980, Monotone Piecewise Cubic Interpolation, SIAM J. Numer. Anal. 17:238 — prevents overshoot past segments.
  const out: Vec3 = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const a = vPrev[c]!, b = vNext[c]!;
    out[c] = a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  }
  return out;
}

function effectiveElapsedTicks(
  way: FoundWay,
  atMoment: Moment,
  schedule?: RepeatingWaySchedule
): { localTicks: bigint; reversed: boolean; resting: boolean } {
  const spanTicks = way.arriveMoment - way.departMoment;
  if (spanTicks <= 0n) return { localTicks: 0n, reversed: false, resting: true };

  const kind = schedule?.kind ?? 'once';
  if (kind === 'once') {
    const raw = atMoment - way.departMoment;
    if (raw <= 0n) return { localTicks: 0n, reversed: false, resting: true };
    if (raw >= spanTicks) return { localTicks: spanTicks, reversed: false, resting: true };
    return { localTicks: raw, reversed: false, resting: false };
  }

  const dwellTicks = steps(Math.max(0, schedule?.dwellS ?? 0));
  if (kind === 'loop') {
    const cycleTicks = schedule?.periodTicks && schedule.periodTicks > spanTicks
      ? schedule.periodTicks
      : spanTicks + dwellTicks;
    const w = clockWindow(atMoment, cycleTicks, way.departMoment);
    const inCycle = atMoment - (way.departMoment + w.number * cycleTicks);
    if (inCycle >= spanTicks) return { localTicks: spanTicks, reversed: false, resting: true };
    return { localTicks: inCycle, reversed: false, resting: false };
  }

  const halfCycle = spanTicks + dwellTicks;
  const fullCycle = schedule?.periodTicks && schedule.periodTicks >= 2n * spanTicks
    ? schedule.periodTicks
    : 2n * halfCycle;
  const half = fullCycle >> 1n;
  const w = clockWindow(atMoment, fullCycle, way.departMoment);
  const inCycle = atMoment - (way.departMoment + w.number * fullCycle);
  if (inCycle < half) {
    if (inCycle >= spanTicks) return { localTicks: spanTicks, reversed: false, resting: true };
    return { localTicks: inCycle, reversed: false, resting: false };
  }
  const backTicks = inCycle - half;
  if (backTicks >= spanTicks) return { localTicks: 0n, reversed: true, resting: true };
  return { localTicks: spanTicks - backTicks, reversed: true, resting: false };
}

export function wayAtMoment(
  way: FoundWay,
  atMoment: Moment,
  schedule?: RepeatingWaySchedule,
  obstacleGuard?: { who: WayBodyRecord; source: WayGroundSource }
): WayStateAtMoment {
  const { knots, radiusM } = way;
  if (knots.length === 1) {
    const k = knots[0]!;
    return {
      positionM: [...k.positionM] as Vec3,
      dir: [...k.dir] as Vec3,
      altitudeM: Math.hypot(...k.positionM) - radiusM,
      offsetFromSurfaceM: k.offsetFromSurfaceM,
      velocityMps: [0, 0, 0],
      speedMps: 0,
      headingRad: 0,
      layer: k.layer,
      mode: k.mode,
      progress01: 1,
      legIndex: 0,
      why: k.why,
    };
  }

  const { localTicks, reversed, resting } = effectiveElapsedTicks(way, atMoment, schedule);
  const spanTicks = way.arriveMoment - way.departMoment;
  const queryMoment = moment(way.departMoment + localTicks);

  if (localTicks <= 0n) {
    const k0 = knots[0]!, k1 = knots[1]!;
    const chord = sub3(k1.positionM, k0.positionM);
    const faceVec = reversed ? addScaled([0, 0, 0], chord, -1) : chord;
    return {
      positionM: [...k0.positionM] as Vec3,
      dir: [...k0.dir] as Vec3,
      altitudeM: Math.hypot(...k0.positionM) - radiusM,
      offsetFromSurfaceM: k0.offsetFromSurfaceM,
      velocityMps: [0, 0, 0],
      speedMps: 0,
      headingRad: headingOnSphere(k0.dir, faceVec),
      layer: k0.layer,
      mode: k0.mode,
      progress01: 0,
      legIndex: 0,
      why: k0.why,
    };
  }
  if (localTicks >= spanTicks) {
    const kn = knots[knots.length - 1]!, kp = knots[knots.length - 2]!;
    const chord = sub3(kn.positionM, kp.positionM);
    const faceVec = reversed ? addScaled([0, 0, 0], chord, -1) : chord;
    return {
      positionM: [...kn.positionM] as Vec3,
      dir: [...kn.dir] as Vec3,
      altitudeM: Math.hypot(...kn.positionM) - radiusM,
      offsetFromSurfaceM: kn.offsetFromSurfaceM,
      velocityMps: [0, 0, 0],
      speedMps: 0,
      headingRad: headingOnSphere(kn.dir, faceVec),
      layer: kn.layer,
      mode: kn.mode,
      progress01: 1,
      legIndex: knots.length - 2,
      why: kn.why,
    };
  }

  let lo = 0, hi = knots.length - 2;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (knots[mid + 1]!.arriveMoment <= queryMoment) lo = mid + 1;
    else hi = mid;
  }

  const a = knots[lo]!, b = knots[lo + 1]!;
  const legTicks = b.arriveMoment - a.arriveMoment;
  const intoLegTicks = queryMoment - a.arriveMoment;
  const u = legTicks > 0n ? Number((intoLegTicks << 53n) / legTicks) / 2 ** 53 : 0;
  const legDurationS = Number(legTicks) / Number(SECOND);

  let m0 = addScaled([0, 0, 0], knotTangent(knots, lo), legDurationS);
  let m1 = addScaled([0, 0, 0], knotTangent(knots, lo + 1), legDurationS);

  if (obstacleGuard) {
    const { who, source } = obstacleGuard;
    const cellW = Math.max(0.5, way.totalDistanceM / Math.max(1, knots.length));
    for (const testS of [0.25, 0.5, 0.75]) {
      const candidatePos = hermitePoint(a.positionM, m0, b.positionM, m1, testS);
      const candidateDir = unitDir(candidatePos);
      const sample = source.sample(candidateDir, cellW, way.departMoment);
      const interpLayer = testS < 0.5 ? a.layer : b.layer;
      const interpOffset = a.offsetFromSurfaceM + (b.offsetFromSurfaceM - a.offsetFromSurfaceM) * testS;
      if (cellTraversalSummary(who, sample, interpLayer, interpOffset).blocked) {
        m0 = sub3(b.positionM, a.positionM);
        m1 = m0;
        break;
      }
    }
  }

  const rawPos = hermitePoint(a.positionM, m0, b.positionM, m1, u);
  const dir = unitDir(rawPos);
  const rawR = Math.hypot(rawPos[0], rawPos[1], rawPos[2]);
  const linearR = Math.hypot(...a.positionM) * (1 - u) + Math.hypot(...b.positionM) * u;
  const r = a.layer === b.layer ? rawR : linearR;
  const positionM: Vec3 = [dir[0] * r, dir[1] * r, dir[2] * r];

  const rawDeriv = legDurationS > 1e-9
    ? hermiteDerivative(a.positionM, m0, b.positionM, m1, u).map(x => x / legDurationS) as Vec3
    : [0, 0, 0] as Vec3;
  const signedVel: Vec3 = resting
    ? [0, 0, 0]
    : reversed
      ? [-rawDeriv[0], -rawDeriv[1], -rawDeriv[2]]
      : rawDeriv;

  const chord = sub3(b.positionM, a.positionM);
  const fallbackFace = reversed ? addScaled([0, 0, 0], chord, -1) : chord;
  const speedMps = Math.hypot(signedVel[0], signedVel[1], signedVel[2]);
  const faceVec = speedMps > 1e-8 ? signedVel : fallbackFace;
  const tangentFace = sub3(faceVec, addScaled([0, 0, 0], dir, dot3(faceVec, dir)));
  const headingVec = Math.hypot(...tangentFace) > 1e-10 ? tangentFace : cross3([0, 0, 1], dir);

  const progress01 = Number((localTicks << 53n) / spanTicks) / 2 ** 53;
  const offsetFromSurfaceM = a.offsetFromSurfaceM + (b.offsetFromSurfaceM - a.offsetFromSurfaceM) * u;

  return {
    positionM,
    dir,
    altitudeM: r - radiusM,
    offsetFromSurfaceM,
    velocityMps: signedVel,
    speedMps,
    headingRad: headingOnSphere(dir, headingVec),
    layer: u < 0.5 ? a.layer : b.layer,
    mode: b.mode,
    progress01,
    legIndex: lo,
    why: b.why,
  };
}
