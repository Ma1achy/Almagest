import { phase, rate, seconds, steps, turns, type Moment, type Rate } from '../../../universe/time/clock';
import { clamp, datan2, dexp, dsin, ease5, ease5Rate, frac, hermiteScalar, mix, smoothStep, vLen, vSub, wrapRad, type Vec3 } from './det';
import { tableAt, shareAtStrides, strideTable, type StrideTable } from './stride-table';
import type { CompiledBody } from './record';
import { trackAt, trackShareAtStride, trackTableOf, type TrackWay } from './track';

export interface StrideCoordinate {
  stepBase: bigint;
  phase: number;
}

export interface Travelled {
  laps: bigint;
  lapM: number;
  alongM: number;
}

export interface WaySample {
  posM: [number, number];
  altitudeOffsetM: number;
  yawRad: number;
  yawRateRadPerS: number;
  speedMps: number;
  accelMps2: number;
  climbAccelMps2: number;
  stride: StrideCoordinate;
  travelled: Travelled;
  grazeShare: number;
  crouchShare: number;
  touchdownElapsedS: number | null;
  targets: Readonly<Record<string, Vec3>>;
}

export interface StillWay {
  kind: 'still';
  atM: readonly [number, number];
  yawRad: number;
  grazeShare?: number;
  crouchShare?: number;
  targets?: Readonly<Record<string, Vec3>>;
}

export interface LoopKnot {
  atM: readonly [number, number];
  share: number;
}

export interface LoopWay {
  kind: 'loop';
  periodS: number;
  phase0?: number;
  knots: readonly [LoopKnot, LoopKnot, ...LoopKnot[]];
  targets?: Readonly<Record<string, Vec3>>;
}

export interface WaypointPiece {
  atS: number;
  posM: readonly [number, number];
  yawRad?: number;
  pauseS?: number;
  grazeShare?: number;
  crouchShare?: number;
  targets?: Readonly<Record<string, Vec3>>;
}

export interface PiecesWay {
  kind: 'pieces';
  originMoment: Moment;
  waypoints: readonly [WaypointPiece, ...WaypointPiece[]];
}

export interface DescentWay {
  kind: 'descent';
  touchdownMoment: Moment;
  landingSiteM: readonly [number, number];
  yawRad: number;
  initialAltitudeM: number;
  descentDurationS: number;
}

export type { TrackWay };
export type MotionWay = StillWay | LoopWay | PiecesWay | DescentWay | TrackWay;

const EMPTY_TARGETS: Readonly<Record<string, Vec3>> = {};
const HERE: Travelled = { laps: 0n, lapM: 0, alongM: 0 };

const standingAt = (atM: readonly [number, number], yawRad: number): WaySample => ({
  posM: [atM[0], atM[1]],
  altitudeOffsetM: 0,
  yawRad,
  yawRateRadPerS: 0,
  speedMps: 0,
  accelMps2: 0,
  climbAccelMps2: 0,
  stride: { stepBase: 0n, phase: 0 },
  travelled: HERE,
  grazeShare: 0,
  crouchShare: 0,
  touchdownElapsedS: null,
  targets: EMPTY_TARGETS,
});

function perBody<W extends object, T>(build: (way: W, body: CompiledBody, gravityMps2: number) => T) {
  const kept = new WeakMap<W, WeakMap<CompiledBody, Map<number, T>>>();
  return (way: W, body: CompiledBody, gravityMps2: number): T => {
    let bodies = kept.get(way);
    if (!bodies) kept.set(way, bodies = new WeakMap());
    let gravities = bodies.get(body);
    if (!gravities) bodies.set(body, gravities = new Map());
    let had = gravities.get(gravityMps2);
    if (had === undefined) gravities.set(gravityMps2, had = build(way, body, gravityMps2));
    return had;
  };
}

const trackTable = perBody(trackTableOf);
const onTrack = (way: TrackWay, table: ReturnType<typeof trackTable>, share: number): WaySample => {
  const { posM, yawRad, ...rest } = trackAt(way, table, share);
  return { ...standingAt(posM, yawRad), ...rest };
};

const LOOP_SAMPLES = 256;

interface LoopTable extends StrideTable {
  turnRate: Rate;
  xs: Float64Array;
  ys: Float64Array;
  yaws: Float64Array;
  yawRates: Float64Array;
  speeds: Float64Array;
  accels: Float64Array;
  stridesPerLap: number;
}

const loopTable = perBody((way: LoopWay, body, gravityMps2): LoopTable => {
  const count = way.knots.length;
  const wrapped = (i: number) => ((i % count) + count) % count;
  const knot = (i: number) => way.knots[wrapped(i)]!.atM;
  const shareOf = (i: number) => way.knots[wrapped(i)]!.share + Math.floor(i / count);
  const pullAt = (i: number): [number, number] => {
    const before = knot(i - 1), after = knot(i + 1);
    const span = Math.max(1e-6, shareOf(i + 1) - shareOf(i - 1));
    return [(after[0] - before[0]) / span, (after[1] - before[1]) / span];
  };

  const n = LOOP_SAMPLES;
  const xs = new Float64Array(n + 1), ys = new Float64Array(n + 1);
  for (let s = 0; s < n; s++) {
    const u = s / n;
    let from = count - 1;
    while (from >= 0 && shareOf(from) > u) from--;
    const start = shareOf(from), span = Math.max(1e-6, shareOf(from + 1) - start);
    const a = knot(from), b = knot(from + 1), va = pullAt(from), vb = pullAt(from + 1);
    const along = clamp((u - start) / span, 0, 1);
    xs[s] = hermiteScalar(a[0], va[0], b[0], vb[0], span, along);
    ys[s] = hermiteScalar(a[1], va[1], b[1], vb[1], span, along);
  }
  xs[n] = xs[0]!;
  ys[n] = ys[0]!;

  const stepS = way.periodS / n;
  const speeds = new Float64Array(n + 1), yaws = new Float64Array(n + 1);
  const yawRates = new Float64Array(n + 1), accels = new Float64Array(n + 1);
  for (let s = 0; s <= n; s++) {
    const before = (s - 1 + n) % n, after = (s + 1) % n;
    const vx = (xs[after]! - xs[before]!) / (2 * stepS), vy = (ys[after]! - ys[before]!) / (2 * stepS);
    speeds[s] = vLen([vx, vy, 0]);
    yaws[s] = datan2(vy, vx);
  }
  for (let s = 0; s <= n; s++) {
    const before = (s - 1 + n) % n, after = (s + 1) % n;
    yawRates[s] = wrapRad(yaws[after]! - yaws[before]!) / (2 * stepS);
    accels[s] = (speeds[after]! - speeds[before]!) / (2 * stepS);
  }

  const { strides, travelledM } = strideTable(body, gravityMps2, speeds, yawRates, stepS);
  const lap = strides[n]!;
  const stridesPerLap = lap > 0 ? Math.max(1, Math.round(lap)) : 0;
  if (lap > 0) for (let s = 0; s <= n; s++) strides[s]! *= stridesPerLap / lap;
  return { turnRate: rate(way.periodS), xs, ys, yaws, yawRates, speeds, accels, strides, travelledM, stridesPerLap };
});

function loopAt(way: LoopWay, table: LoopTable, laps: bigint, share: number): WaySample {
  const at = clamp(share, 0, 1) * LOOP_SAMPLES;
  const k = Math.min(LOOP_SAMPLES - 1, Math.floor(at)), f = at - k;
  const between = (values: Float64Array) => mix(values[k]!, values[k + 1]!, f);
  const strides = between(table.strides), whole = Math.floor(strides);
  return {
    ...standingAt([between(table.xs), between(table.ys)], wrapRad(table.yaws[k]! + f * wrapRad(table.yaws[k + 1]! - table.yaws[k]!))),
    yawRateRadPerS: between(table.yawRates),
    speedMps: between(table.speeds),
    accelMps2: between(table.accels),
    stride: { stepBase: laps * BigInt(table.stridesPerLap) + BigInt(whole), phase: strides - whole },
    travelled: { laps, lapM: table.travelledM[LOOP_SAMPLES]!, alongM: between(table.travelledM) },
    targets: way.targets ?? EMPTY_TARGETS,
  };
}

const LEG_SAMPLES = 64;
const TURNING_SHARE = 0.35;

interface Leg extends StrideTable {
  startS: number;
  spanS: number;
  from: readonly [number, number];
  to: readonly [number, number];
  distanceM: number;
  yawFromRad: number;
  turnRad: number;
  turningShare: number;
  strides0: number;
  travelled0M: number;
  graze: readonly [number, number];
  crouch: readonly [number, number];
  targets: Readonly<Record<string, Vec3>>;
}

const legSpeedMps = (leg: Pick<Leg, 'distanceM' | 'spanS'>, u: number) => (leg.distanceM * ease5Rate(u)) / leg.spanS;
const legYawRate = (leg: Pick<Leg, 'turnRad' | 'spanS' | 'turningShare'>, u: number) =>
  (leg.turnRad * ease5Rate(u / leg.turningShare)) / (leg.turningShare * leg.spanS);

const headingBetween = (from: readonly [number, number], to: readonly [number, number]) => {
  const way = vSub([to[0], to[1], 0], [from[0], from[1], 0]), distanceM = vLen(way);
  return { distanceM, yawRad: distanceM > 1e-5 ? datan2(way[1], way[0]) : undefined };
};

const piecesLegs = perBody((way: PiecesWay, body, gravityMps2): Leg[] => {
  const legs: Leg[] = [];
  const points = way.waypoints, first = points[0];
  let yawRad = first.yawRad ?? (points[1] && headingBetween(first.posM, points[1].posM).yawRad) ?? 0;

  const add = (from: WaypointPiece, to: WaypointPiece, startS: number, endS: number, wantedYawRad: number, turningShare: number) => {
    const before = legs.at(-1);
    const shape = {
      startS,
      spanS: Math.max(1e-3, endS - startS),
      from: from.posM,
      to: to.posM,
      distanceM: headingBetween(from.posM, to.posM).distanceM,
      yawFromRad: yawRad,
      turnRad: wrapRad(wantedYawRad - yawRad),
      turningShare,
    };
    const speeds = new Float64Array(LEG_SAMPLES + 1), yawRates = new Float64Array(LEG_SAMPLES + 1);
    for (let k = 0; k <= LEG_SAMPLES; k++) {
      speeds[k] = legSpeedMps(shape, k / LEG_SAMPLES);
      yawRates[k] = legYawRate(shape, k / LEG_SAMPLES);
    }
    legs.push({
      ...shape,
      ...strideTable(body, gravityMps2, speeds, yawRates, shape.spanS / LEG_SAMPLES),
      strides0: before ? before.strides0 + before.strides[LEG_SAMPLES]! : 0,
      travelled0M: before ? before.travelled0M + before.distanceM : 0,
      graze: [from.grazeShare ?? 0, to.grazeShare ?? 0],
      crouch: [from.crouchShare ?? 0, to.crouchShare ?? 0],
      targets: from.targets ?? to.targets ?? EMPTY_TARGETS,
    });
    yawRad = wantedYawRad;
  };

  points.forEach((here, i) => {
    const next = points[i + 1], pauseS = Math.max(0, here.pauseS ?? 0);
    const ahead = next && headingBetween(here.posM, next.posM).yawRad;
    if (pauseS > 0 || !next) add(here, here, here.atS, here.atS + pauseS, ahead ?? here.yawRad ?? yawRad, 1);
    if (next) add(here, next, here.atS + pauseS, next.atS, ahead ?? next.yawRad ?? yawRad, TURNING_SHARE);
  });
  return legs;
});

function legAt(leg: Leg, u: number): WaySample {
  const s = ease5(u);
  const strides = leg.strides0 + tableAt(leg.strides, u), whole = Math.floor(strides);
  return {
    ...standingAt([mix(leg.from[0], leg.to[0], s), mix(leg.from[1], leg.to[1], s)], wrapRad(leg.yawFromRad + leg.turnRad * ease5(u / leg.turningShare))),
    yawRateRadPerS: legYawRate(leg, u),
    speedMps: legSpeedMps(leg, u),
    accelMps2: (leg.distanceM * 60 * u * (1 - u) * (1 - 2 * u)) / (leg.spanS * leg.spanS),
    stride: { stepBase: BigInt(whole), phase: strides - whole },
    travelled: { laps: 0n, lapM: 0, alongM: leg.travelled0M + s * leg.distanceM },
    grazeShare: mix(leg.graze[0], leg.graze[1], s),
    crouchShare: mix(leg.crouch[0], leg.crouch[1], s),
    targets: leg.targets,
  };
}

function descentAt(way: DescentWay, body: CompiledBody, t: Moment): WaySample {
  const sinceS = seconds(t - way.touchdownMoment);
  const spanS = Math.max(0.1, way.descentDurationS);
  const still = { ...standingAt(way.landingSiteM, way.yawRad), touchdownElapsedS: sinceS };
  if (sinceS >= 0) {
    const naturalRadPerS = 7.5, damping = 0.45;
    return {
      ...still,
      altitudeOffsetM: -0.14 * body.hipHeightM * dexp(-damping * naturalRadPerS * sinceS) * dsin(naturalRadPerS * Math.sqrt(1 - damping * damping) * sinceS),
      crouchShare: smoothStep(0, 0.25, sinceS) * (1 - smoothStep(0.3, 1.4, sinceS)) * 0.35,
    };
  }
  const left = clamp(-sinceS / spanS, 0, 1);
  return {
    ...still,
    altitudeOffsetM: way.initialAltitudeM * left * left * (1.4 - 0.4 * left),
    climbAccelMps2: left < 1 ? (way.initialAltitudeM * (2.8 - 2.4 * left)) / (spanS * spanS) : 0,
  };
}

export function evaluateWayAt(way: MotionWay, body: CompiledBody, gravityMps2: number, t: Moment): WaySample {
  switch (way.kind) {
    case 'still':
      return {
        ...standingAt(way.atM, way.yawRad),
        grazeShare: way.grazeShare ?? 0,
        crouchShare: way.crouchShare ?? 0,
        targets: way.targets ?? EMPTY_TARGETS,
      };
    case 'loop': {
      const table = loopTable(way, body, gravityMps2);
      const share = phase(t, table.turnRate) + (way.phase0 ?? 0), carry = Math.floor(share);
      return loopAt(way, table, turns(t, table.turnRate) + BigInt(carry), share - carry);
    }
    case 'pieces': {
      const legs = piecesLegs(way, body, gravityMps2), atS = seconds(t - way.originMoment);
      const leg = legs.find(l => atS < l.startS + l.spanS) ?? legs.at(-1)!;
      return legAt(leg, clamp((atS - leg.startS) / leg.spanS, 0, 1));
    }
    case 'track':
      return onTrack(way, trackTable(way, body, gravityMps2), seconds(t - way.originMoment) / (way.stepS * (way.xM.length - 1)));
    case 'descent':
      return descentAt(way, body, t);
  }
}

export function evaluateWayAtStride(
  way: MotionWay,
  body: CompiledBody,
  gravityMps2: number,
  stepNumber: bigint,
  strideShare: number,
  nearMoment: Moment,
): WaySample {
  switch (way.kind) {
    case 'still':
    case 'descent':
      return evaluateWayAt(way, body, gravityMps2, nearMoment);
    case 'track': {
      const table = trackTable(way, body, gravityMps2);
      return onTrack(way, table, trackShareAtStride(way, table, stepNumber, strideShare));
    }
    case 'loop': {
      const table = loopTable(way, body, gravityMps2);
      if (!table.stridesPerLap) return evaluateWayAt(way, body, gravityMps2, nearMoment);
      const whole = Math.floor(strideShare), wanted = stepNumber + BigInt(whole), perLap = BigInt(table.stridesPerLap);
      const within = ((wanted % perLap) + perLap) % perLap;
      return loopAt(way, table, (wanted - within) / perLap, shareAtStrides(table.strides, Number(within) + frac(strideShare)));
    }
    case 'pieces': {
      const legs = piecesLegs(way, body, gravityMps2), wanted = Number(stepNumber) + strideShare;
      const leg = legs.find(l => wanted < l.strides0 + l.strides[LEG_SAMPLES]!) ?? legs.at(-1)!;
      return legAt(leg, shareAtStrides(leg.strides, wanted - leg.strides0));
    }
  }
}

export function rolledTurns({ laps, lapM, alongM }: Travelled, circumferenceM: number): number {
  return frac(Number(laps) * frac(lapM / circumferenceM) + frac(alongM / circumferenceM));
}

export function sampleWayPath(
  way: MotionWay,
  body: CompiledBody,
  gravityMps2: number,
  centerMoment: Moment,
  halfWindowS = 4,
  pointCount = 25,
): [number, number, number][] {
  const count = Math.max(2, pointCount);
  return Array.from({ length: count }, (_, i) => {
    const s = evaluateWayAt(way, body, gravityMps2, centerMoment + steps(-halfWindowS + (2 * halfWindowS * i) / (count - 1)));
    return [s.posM[0], s.posM[1], s.altitudeOffsetM];
  });
}
