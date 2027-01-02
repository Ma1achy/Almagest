import { clamp, mix, vAdd, vSub } from '../../../../makers/shared/motion/det';
import type { CompiledBody, EnvironmentSpec } from '../../../../makers/shared/motion/record';
import type { TrackWay } from '../../../../makers/shared/motion/track';
import { evaluateWayAt } from '../../../../makers/shared/motion/way';
import type { WindField } from '../../../../makers/shared/motion/wind';
import { SECOND, seconds, type Moment } from '../../../../universe/time/clock';
import { JOINT_WORDS, turned } from '../../../run/things/joints';
import { poseBodyAt, type MotionPose } from '../pose';

export const STRETCH_S = 4;
export const STRETCH = BigInt(STRETCH_S) * SECOND;
const TURN_AT = 7;

function turnBetween(a: Float32Array, at: number, b: Float32Array, bt: number, share: number, out: Float64Array) {
  const along = a[at]! * b[bt]! + a[at + 1]! * b[bt + 1]! + a[at + 2]! * b[bt + 2]! + a[at + 3]! * b[bt + 3]!, sign = along < 0 ? -1 : 1;
  let square = 0;
  for (let k = 0; k < 4; k++) { const v = out[k] = mix(a[at + k]!, sign * b[bt + k]!, share); square += v * v; }
  const by = 1 / Math.sqrt(square);
  for (let k = 0; k < 4; k++) out[k]! *= by;
}

export interface KeptSteps {
  readonly from: Moment;
  readonly atS: Float64Array;
  readonly placesM: Float64Array;
  readonly joints: Float32Array;
}
export interface Walker {
  readonly body: CompiledBody;
  readonly way: TrackWay;
  readonly environment: EnvironmentSpec & { readonly groundHeightM: (xM: number, yM: number) => number };
  readonly wind: WindField;
}

interface Key { readonly at: Moment; readonly stridesPerS: number; readonly footMps: number; readonly contacts: string; readonly placeM: readonly [number, number, number]; readonly joints: Float32Array }

// source: ESTIMATE, a standing animal is looked at twice a second, a stride four times; a foot swings some three times as fast as the body, and a footfall is found to a frame of a fast screen
const REST = SECOND / 2n, PER_STRIDE = 4, SWING = 3, CONTACT = SECOND / 256n;

const contactsOf = ({ feet }: MotionPose) => feet.map(({ down, stepNumber }) => down ? String(stepNumber) : '-').join(' ');

export function keepSteps({ body, way, environment, wind }: Walker, from: Moment, errorM: number): KeptSteps {
  const count = body.joints.length, keys: Key[] = [];
  const solve = (at: Moment): Key => {
    const pose = poseBodyAt(body, way, environment, at, { wind, distanceM: 1, focalPx: 1, maxErrorPx: errorM });
    const { posM: [x, y] } = evaluateWayAt(way, body, environment.gravityMps2, at), placeM = [x, y, environment.groundHeightM(x, y)] as const;
    const joints = new Float32Array(count * TURN_AT), [root] = pose.joints, rootRestM = body.joints[0]!.restWorldM;
    body.joints.forEach(({ restWorldM }, i) => {
      const { worldRot, worldPosM } = pose.joints[i] ?? { worldRot: root!.worldRot, worldPosM: vAdd(root!.worldPosM, turned(vSub(restWorldM, rootRestM), root!.worldRot)) };
      joints.set(worldRot, i * TURN_AT);
      joints.set(vSub(worldPosM, placeM), i * TURN_AT + 4);
    });
    const { speedMps, strideM } = pose.gait;
    return { at, stridesPerS: strideM > 0 ? speedMps / strideM : 0, footMps: SWING * speedMps, contacts: contactsOf(pose), placeM, joints };
  };
  const turn = new Float64Array(4);
  const strays = (a: Key, m: Key, b: Key) => {
    for (let i = 0; i < count; i++) {
      const o = i * TURN_AT, { record } = body.joints[i]!;
      let away2 = 0, dot = 0;
      turnBetween(a.joints, o, b.joints, o, 0.5, turn);
      for (let k = 0; k < 3; k++) away2 += ((a.placeM[k]! + a.joints[o + 4 + k]! + b.placeM[k]! + b.joints[o + 4 + k]!) / 2 - m.placeM[k]! - m.joints[o + 4 + k]!) ** 2;
      for (let k = 0; k < 4; k++) dot += turn[k]! * m.joints[o + k]!;
      if (Math.sqrt(away2) + 2 * Math.sqrt(Math.max(0, 1 - dot * dot)) * Math.max(record.lengthM, record.radiusM) > errorM) return true;
    }
    return false;
  };
  const still = body.limbExcursionM <= errorM;
  const between = (a: Key, b: Key) => {
    const gap = b.at - a.at;
    if (gap <= CONTACT) return;
    const strode = still ? 0 : Math.max(a.stridesPerS, b.stridesPerS) * seconds(gap), middle = solve(a.at + gap / 2n);
    const footfall = (a.contacts !== b.contacts || a.contacts !== middle.contacts) && Math.max(a.footMps, b.footMps) * seconds(gap) > errorM;
    if (strode * PER_STRIDE <= 1 && !footfall && !strays(a, middle, b)) return;
    between(a, middle); keys.push(middle); between(middle, b);
  };
  let last = solve(from);
  keys.push(last);
  for (let at = from + REST; at <= from + STRETCH; at += REST) {
    const next = solve(at);
    between(last, next);
    keys.push(last = next);
  }
  const joints = new Float32Array(keys.length * count * TURN_AT);
  keys.forEach((key, n) => joints.set(key.joints, n * count * TURN_AT));
  return { from, atS: Float64Array.from(keys, ({ at }) => seconds(at - from)), placesM: Float64Array.from(keys.flatMap(({ placeM }) => placeM)), joints };
}

function shareAt({ from, atS }: KeptSteps, moment: Moment): [index: number, share: number] {
  const s = clamp(seconds(moment - from), 0, atS.at(-1)!);
  let low = 0, high = atS.length - 1;
  while (high - low > 1) { const middle = (low + high) >> 1; if (atS[middle]! <= s) low = middle; else high = middle; }
  return [low, (s - atS[low]!) / (atS[high]! - atS[low]!)];
}

export function placeKept(kept: KeptSteps, moment: Moment): [number, number, number] {
  const [n, share] = shareAt(kept, moment), { placesM: p } = kept;
  return [0, 1, 2].map(k => mix(p[3 * n + k]!, p[3 * n + 3 + k]!, share)) as [number, number, number];
}

const between = new Float64Array(4);
export function jointsKept(kept: KeptSteps, restM: Float64Array, moment: Moment, out: Float32Array): void {
  const [n, share] = shareAt(kept, moment), { joints } = kept, count = restM.length / 3, row = count * TURN_AT;
  for (let i = 0, a = n * row, o = 0, r = 0; o < out.length; i++, a += TURN_AT, o += JOINT_WORDS, r += 3) {
    turnBetween(joints, a, joints, a + row, share, between);
    const x = between[0]!, y = between[1]!, z = between[2]!, w = between[3]!, u = restM[r]!, v = restM[r + 1]!, t = restM[r + 2]!;
    const p = 2 * (y * t - z * v), q = 2 * (z * u - x * t), s = 2 * (x * v - y * u);
    out[o] = x; out[o + 1] = y; out[o + 2] = z; out[o + 3] = w;
    out[o + 4] = mix(joints[a + 4]!, joints[a + row + 4]!, share) - u - w * p - y * s + z * q;
    out[o + 5] = mix(joints[a + 5]!, joints[a + row + 5]!, share) - v - w * q - z * p + x * s;
    out[o + 6] = mix(joints[a + 6]!, joints[a + row + 6]!, share) - t - w * s - x * q + y * p;
    out[o + 7] = 1;
  }
}
