import { inspectMotionAt } from '../../engine/simulate/motion/inspect.dev';
import { MOTION_BASES } from '../../makers/shared/motion/bases';
import { easyCruiseSpeedMps } from '../../makers/shared/motion/gait';
import { TAU } from '../../makers/shared/motion/det';
import { compileBody, type EnvironmentSpec } from '../../makers/shared/motion/record';
import type { LoopKnot, MotionWay } from '../../makers/shared/motion/way';
import type { Moment } from '../../universe/time/clock';
import { usage } from '../verbs.mjs';

const LEVEL_GROUND: EnvironmentSpec = { gravityMps2: 9.81, windSpeedMps: 5, seed: 1 };
const RING_M = 6;

const onRing = (share: number): LoopKnot => ({ atM: [RING_M * Math.cos(TAU * share), RING_M * Math.sin(TAU * share)], share });

export function motionOf(name: string | undefined, moment: Moment) {
  const names = Object.keys(MOTION_BASES), record = name && MOTION_BASES[name];
  if (!record) usage('Use physics motion with ' + names.join(', '));
  const body = compileBody(record);
  if (!body.ok) return { body: name, fault: body.error };
  const way: MotionWay = record.grounded
    ? { kind: 'still', atM: [0, 0], yawRad: 0 }
    : { kind: 'loop', periodS: (TAU * RING_M) / easyCruiseSpeedMps(body.value, LEVEL_GROUND.gravityMps2), knots: [onRing(0), onRing(0.25), onRing(0.5), onRing(0.75)] };
  return { ...inspectMotionAt(body.value, way, LEVEL_GROUND, moment), stands: 'on a test ground, not in the universe: no world places moving bodies yet' };
}
