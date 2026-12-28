import type { Moment } from '../../../universe/time/clock';
import type { Joints } from '../../run/things/joints';
import type { CompiledBody, EnvironmentSpec } from '../../../makers/shared/motion/record';
import type { MotionWay } from '../../../makers/shared/motion/way';
import { poseBodyAt } from './pose';
import type { MotionLevel } from './reach';

export interface MotionSpec {
  body: CompiledBody;
  way: MotionWay;
  env: EnvironmentSpec;
  level?: MotionLevel;
}

export function motionJoints<R>(specOf: (record: R) => MotionSpec): Joints<R, Moment> {
  return {
    count: (record: R) => specOf(record).body.joints.length,
    at(record: R, t: Moment, out: Float32Array): void {
      const { body, way, env, level } = specOf(record);
      const pose = poseBodyAt(body, way, env, t, { level: level ?? 'full' });
      out.set(pose.engineJoints.subarray(0, out.length));
    },
  };
}
