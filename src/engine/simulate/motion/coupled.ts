import { failed, succeeded, type Result } from '../../../core/result';
import { seconds, type Moment } from '../../../universe/time/clock';
import {
  TAU,
  clamp,
  datan2,
  frac,
  hermiteVec3,
  mix,
  qEulerZyx,
  qMul,
  qTurn,
  qUnit,
  vAdd,
  vLen,
  vScale,
  vSub,
  vUnit,
  type Vec3,
} from '../../../makers/shared/motion/det';
import type { CompiledBody, EnvironmentSpec } from '../../../makers/shared/motion/record';
import { rolledTurns } from '../../../makers/shared/motion/way';
import { JOINT_WORDS, setJoint } from '../../run/things/joints';
import { clampRotationToLimits } from './limbs/ik';
import type { MotionPose } from './pose';
import type { MotionLevel, PosedJoint } from './reach';
import { jointRows } from './rows';
import type { WheelContactState } from './trunk';

export interface TrackKnot {
  readonly posM: Vec3;
  readonly bankRad?: number;
}

export interface TrackSpline {
  readonly id: string;
  readonly knots: readonly TrackKnot[];
  readonly closed: boolean;
}

export interface TrackSample {
  readonly posM: [number, number, number];
  readonly tangent: [number, number, number];
  readonly bankRad: number;
  readonly curvaturePerM: number;
  readonly arcM: number;
}

export interface CoupledUnitSpec {
  readonly id: string;
  readonly body: CompiledBody;
  readonly lengthM: number;
  readonly wheelRadiusM: number;
  readonly bogieSpanM: number;
  readonly gapM: number;
}

export interface CoupledConvoySpec {
  readonly id: string;
  readonly track: TrackSpline;
  readonly units: readonly CoupledUnitSpec[];
  readonly startArcM: number;
  readonly speedMps: number;
  readonly originMoment: Moment;
}

export interface CoupledUnitPose {
  readonly id: string;
  readonly unitIndex: number;
  readonly arcM: number;
  readonly pose: MotionPose;
  readonly frontContactM: [number, number, number];
  readonly rearContactM: [number, number, number];
  readonly bankRad: number;
  readonly wheelSpinRad: number;
}

export interface CoupledConvoyState {
  readonly id: string;
  readonly moment: Moment;
  readonly level: MotionLevel;
  readonly units: readonly CoupledUnitPose[];
  readonly totalWorkJoints: number;
}

export interface CoupledOptions {
  readonly level?: MotionLevel;
  readonly distanceM?: number;
  readonly focalPx?: number;
  readonly maxErrorPx?: number;
}

export type CoupledFault = { readonly kind: 'outside-law'; readonly law: 'coupled-motion'; readonly says: string };

interface TrackTable {
  readonly totalLengthM: number;
  readonly closed: boolean;
  readonly samples: number;
  readonly arcsM: Float64Array;
  readonly xs: Float64Array;
  readonly ys: Float64Array;
  readonly zs: Float64Array;
  readonly banksRad: Float64Array;
}

const TRACK_SAMPLES_PER_SPAN = 32;
const trackCache = new WeakMap<TrackSpline, TrackTable>();

function buildTrackTable(track: TrackSpline): Result<TrackTable, CoupledFault> {
  const existing = trackCache.get(track);
  if (existing) return succeeded(existing);
  const count = track.knots.length;
  if (count < 2) {
    return failed({ kind: 'outside-law', law: 'coupled-motion', says: 'Supply at least two knots for a track spline.' });
  }
  const spans = track.closed ? count : count - 1;
  const totalSamples = spans * TRACK_SAMPLES_PER_SPAN;
  const xs = new Float64Array(totalSamples + 1);
  const ys = new Float64Array(totalSamples + 1);
  const zs = new Float64Array(totalSamples + 1);
  const banksRad = new Float64Array(totalSamples + 1);
  const arcsM = new Float64Array(totalSamples + 1);

  const knotAt = (idx: number): TrackKnot => {
    if (track.closed) return track.knots[((idx % count) + count) % count]!;
    return track.knots[clamp(idx, 0, count - 1)]!;
  };
  const tangentAt = (idx: number): Vec3 => vScale(vSub(knotAt(idx + 1).posM, knotAt(idx - 1).posM), 0.5);

  let cursor = 0;
  let arc = 0;
  for (let s = 0; s < spans; s++) {
    const a = knotAt(s), b = knotAt(s + 1);
    const va = tangentAt(s), vb = tangentAt(s + 1);
    const bankA = a.bankRad ?? 0, bankB = b.bankRad ?? 0;
    const stepsHere = s === spans - 1 ? TRACK_SAMPLES_PER_SPAN + 1 : TRACK_SAMPLES_PER_SPAN;
    for (let k = 0; k < stepsHere; k++) {
      const u = k / TRACK_SAMPLES_PER_SPAN;
      const p = hermiteVec3(a.posM, va, b.posM, vb, 1, u);
      xs[cursor] = p[0];
      ys[cursor] = p[1];
      zs[cursor] = p[2];
      banksRad[cursor] = mix(bankA, bankB, u);
      if (cursor > 0) {
        arc += vLen([xs[cursor]! - xs[cursor - 1]!, ys[cursor]! - ys[cursor - 1]!, zs[cursor]! - zs[cursor - 1]!]);
      }
      arcsM[cursor] = arc;
      cursor++;
    }
  }
  if (!(arc > 1e-4)) {
    return failed({ kind: 'outside-law', law: 'coupled-motion', says: 'Track spline must have positive length.' });
  }
  const table: TrackTable = { totalLengthM: arc, closed: track.closed, samples: totalSamples, arcsM, xs, ys, zs, banksRad };
  trackCache.set(track, table);
  return succeeded(table);
}

function sampleTableAt(table: TrackTable, rawArcM: number): TrackSample {
  const L = table.totalLengthM;
  const arcM = table.closed ? ((rawArcM % L) + L) % L : clamp(rawArcM, 0, L);
  let lo = 0, hi = table.samples;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (table.arcsM[mid]! <= arcM) lo = mid; else hi = mid;
  }
  const spanM = Math.max(1e-9, table.arcsM[hi]! - table.arcsM[lo]!);
  const f = clamp((arcM - table.arcsM[lo]!) / spanM, 0, 1);
  const posM: [number, number, number] = [
    mix(table.xs[lo]!, table.xs[hi]!, f),
    mix(table.ys[lo]!, table.ys[hi]!, f),
    mix(table.zs[lo]!, table.zs[hi]!, f),
  ];
  const prevIdx = Math.max(0, lo - 1);
  const nextIdx = Math.min(table.samples, hi + 1);
  const tangent = vUnit([
    table.xs[nextIdx]! - table.xs[prevIdx]!,
    table.ys[nextIdx]! - table.ys[prevIdx]!,
    table.zs[nextIdx]! - table.zs[prevIdx]!,
  ], [1, 0, 0]);
  const t0 = vUnit([table.xs[hi]! - table.xs[lo]!, table.ys[hi]! - table.ys[lo]!, table.zs[hi]! - table.zs[lo]!], tangent);
  const t1 = vUnit([table.xs[nextIdx]! - table.xs[hi]!, table.ys[nextIdx]! - table.ys[hi]!, table.zs[nextIdx]! - table.zs[hi]!], tangent);
  const segLen = Math.max(1e-4, table.arcsM[nextIdx]! - table.arcsM[lo]!);
  const curvaturePerM = vLen(vSub(t1, t0)) / segLen;
  return { posM, tangent, bankRad: mix(table.banksRad[lo]!, table.banksRad[hi]!, f), curvaturePerM, arcM };
}

export function sampleTrackAt(track: TrackSpline, arcM: number): Result<TrackSample, CoupledFault> {
  const table = buildTrackTable(track);
  if (!table.ok) return table;
  return succeeded(sampleTableAt(table.value, arcM));
}

export function evaluateCoupledAt(
  spec: CoupledConvoySpec,
  env: EnvironmentSpec,
  t: Moment,
  options: CoupledOptions = {},
): Result<CoupledConvoyState, CoupledFault> {
  if (!spec.units.length) {
    return failed({ kind: 'outside-law', law: 'coupled-motion', says: 'Supply at least one unit for a coupled convoy.' });
  }
  const built = buildTrackTable(spec.track);
  if (!built.ok) return built;
  const table = built.value;
  const elapsedS = seconds(t - spec.originMoment);
  const leadTravelM = spec.startArcM + spec.speedMps * elapsedS;

  const firstUnit = spec.units[0]!;
  const level: MotionLevel = options.level
    ?? (options.distanceM !== undefined && options.focalPx !== undefined
      ? (firstUnit.wheelRadiusM * options.focalPx) / Math.max(0.1, options.distanceM) < (options.maxErrorPx ?? 1)
        ? 'mark'
        : (firstUnit.body.secondaryExcursionM * options.focalPx) / Math.max(0.1, options.distanceM) < (options.maxErrorPx ?? 1)
          ? 'coarse'
          : 'full'
      : 'full');

  const units: CoupledUnitPose[] = [];
  let totalWorkJoints = 0;
  let offsetBehindM = 0;

  for (let uIdx = 0; uIdx < spec.units.length; uIdx++) {
    const unit = spec.units[uIdx]!;
    if (uIdx > 0) {
      const prev = spec.units[uIdx - 1]!;
      offsetBehindM += 0.5 * (prev.lengthM + unit.lengthM) + prev.gapM;
    }
    const unitArcM = leadTravelM - offsetBehindM;
    const halfBogie = 0.5 * Math.min(unit.bogieSpanM, unit.lengthM);
    const front = sampleTableAt(table, unitArcM + halfBogie);
    const rear = sampleTableAt(table, unitArcM - halfBogie);
    const mid = sampleTableAt(table, unitArcM);
    const chord = vSub(front.posM, rear.posM);
    const chordLen = Math.max(1e-4, vLen(chord));
    const dir = vScale(chord, 1 / chordLen);
    const yawRad = datan2(dir[1], dir[0]);
    const horiz = Math.max(1e-6, Math.hypot(dir[0], dir[1]));
    const pitchRad = -datan2(dir[2], horiz);
    const bankRad = 0.5 * (front.bankRad + rear.bankRad);
    const rootRot = qEulerZyx(yawRad, pitchRad, bankRad);

    const { body } = unit;
    const rootRestZM = body.joints[0]!.restWorldM[2];
    const centerOnTrack: Vec3 = [
      0.5 * (front.posM[0] + rear.posM[0]),
      0.5 * (front.posM[1] + rear.posM[1]),
      0.5 * (front.posM[2] + rear.posM[2]),
    ];
    const upLocal = qTurn([0, 0, 1], rootRot);
    const rootPosM = vAdd(centerOnTrack, upLocal, rootRestZM);

    const circumferenceM = TAU * Math.max(1e-3, unit.wheelRadiusM);
    const laps = table.closed ? BigInt(Math.floor(unitArcM / table.totalLengthM)) : 0n;
    const alongM = table.closed ? unitArcM - Number(laps) * table.totalLengthM : unitArcM;
    const wheelTurns = rolledTurns({ laps, lapM: table.totalLengthM, alongM }, circumferenceM);
    const wheelSpinRad = TAU * wheelTurns;
    const frontSteerRad = clamp(datan2(front.tangent[1], front.tangent[0]) - yawRad, -0.45, 0.45);
    const rearSteerRad = clamp(datan2(rear.tangent[1], rear.tangent[0]) - yawRad, -0.45, 0.45);

    const nJoints = body.joints.length;
    const wheels: WheelContactState[] = [];
    let pose: MotionPose;

    if (level === 'mark') {
      const root = body.joints[0]!;
      const engineJoints = new Float32Array(nJoints * JOINT_WORDS);
      for (let i = 0; i < nJoints; i++) setJoint(engineJoints, i, rootRot, root.restWorldM, vSub(rootPosM, root.restWorldM), 1);
      const rootPosed: PosedJoint = {
        index: 0,
        id: root.record.id,
        parentIndex: -1,
        worldPosM: rootPosM,
        worldEndM: vAdd(rootPosM, qTurn(vScale(root.restDirWorld, root.record.lengthM), rootRot)),
        worldRot: rootRot,
        localRot: rootRot,
        radiusM: root.record.radiusM,
        limitMarginRad: 1,
      };
      pose = {
        bodyId: unit.id,
        level: 'mark',
        errorM: unit.wheelRadiusM,
        phase: frac(wheelTurns),
        strideStep: BigInt(Math.floor(unitArcM / Math.max(0.1, circumferenceM))),
        gait: { speedMps: Math.abs(spec.speedMps), froude: 0, strideM: circumferenceM, frequencyHz: Math.abs(spec.speedMps) / circumferenceM, duty: 1, runShare: 0, gallopShare: 0, standingShare: 0, legLags: [], name: 'rail' },
        rootPosM,
        rootRot,
        comWorldM: vAdd(rootPosM, qTurn(vSub(body.comRestM, root.restWorldM), rootRot)),
        joints: [rootPosed],
        engineJoints,
        feet: [],
        wheels,
        targets: [],
        unreached: [],
        swingBounds: [],
        cost: { jointsSolved: 1, ikIterations: 0, groundSamples: 2, oscillatorModes: 0, windowSteps: 0, bytes: engineJoints.byteLength },
        reasons: [`coupled unit ${uIdx} at arc ${unitArcM.toFixed(2)} m, level 'mark'`],
      };
      totalWorkJoints += 1;
    } else {
      const localRots: [number, number, number, number][] = Array.from({ length: nJoints }, () => [0, 0, 0, 1]);
      const worldPos: [number, number, number][] = Array.from({ length: nJoints }, () => [0, 0, 0]);
      const worldRots: [number, number, number, number][] = Array.from({ length: nJoints }, () => [0, 0, 0, 1]);
      localRots[0] = rootRot;
      worldPos[0] = rootPosM;
      worldRots[0] = rootRot;

      for (const chain of body.record.chains) {
        if (chain.role !== 'wheel') continue;
        const axleIdx = body.indexById.get(chain.axleJoint)!;
        const isFront = body.joints[axleIdx]!.restWorldM[0] >= 0;
        const steerRad = isFront ? frontSteerRad : rearSteerRad;
        if (chain.steerJoint) {
          const sIdx = body.indexById.get(chain.steerJoint)!;
          localRots[sIdx] = clampRotationToLimits(qEulerZyx(steerRad, 0, 0), body.joints[sIdx]!.record.limitsRad);
        }
        const ownCircumM = TAU * Math.max(1e-3, chain.radiusM);
        const ownSpin = TAU * rolledTurns({ laps, lapM: table.totalLengthM, alongM }, ownCircumM);
        localRots[axleIdx] = clampRotationToLimits(qEulerZyx(0, ownSpin, 0), body.joints[axleIdx]!.record.limitsRad);
        const contactSample = isFront ? front : rear;
        wheels.push({
          chainId: chain.id,
          worldContactM: contactSample.posM,
          spinAngleRad: ownSpin,
          steerAngleRad: steerRad,
        });
      }

      for (let i = 1; i < nJoints; i++) {
        const cj = body.joints[i]!;
        const pRot = worldRots[cj.parentIndex]!;
        const pPos = worldPos[cj.parentIndex]!;
        worldPos[i] = vAdd(pPos, qTurn(cj.record.restOffsetM, pRot));
        worldRots[i] = qUnit(qMul(pRot, localRots[i]!));
      }

      const { engineJoints, posedJoints, comWorldM } = jointRows(body, worldPos, worldRots, localRots, yawRad);
      pose = {
        bodyId: unit.id,
        level,
        errorM: 0,
        phase: frac(wheelTurns),
        strideStep: BigInt(Math.floor(unitArcM / Math.max(0.1, circumferenceM))),
        gait: { speedMps: Math.abs(spec.speedMps), froude: 0, strideM: circumferenceM, frequencyHz: Math.abs(spec.speedMps) / circumferenceM, duty: 1, runShare: 0, gallopShare: 0, standingShare: 0, legLags: [], name: 'rail' },
        rootPosM,
        rootRot,
        comWorldM,
        joints: posedJoints,
        engineJoints,
        feet: [],
        wheels,
        targets: [],
        unreached: [],
        swingBounds: [],
        cost: { jointsSolved: nJoints, ikIterations: 0, groundSamples: 2, oscillatorModes: 0, windowSteps: 0, bytes: engineJoints.byteLength },
        reasons: [`coupled unit ${uIdx} at arc ${unitArcM.toFixed(2)} m, bank ${(bankRad * 180 / Math.PI).toFixed(1)} deg, g=${env.gravityMps2.toFixed(2)} m/s^2`],
      };
      totalWorkJoints += nJoints;
    }

    units.push({
      id: unit.id,
      unitIndex: uIdx,
      arcM: mid.arcM,
      pose,
      frontContactM: front.posM,
      rearContactM: rear.posM,
      bankRad,
      wheelSpinRad,
    });
  }

  return succeeded({
    id: spec.id,
    moment: t,
    level,
    units,
    totalWorkJoints,
  });
}
