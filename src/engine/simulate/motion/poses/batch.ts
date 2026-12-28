import type { Quat, Vec3 } from '../../../../makers/shared/motion/det';
import { poseLimbJoints, poseSwayJoint } from '../../../../makers/shared/motion/law.twin';
import { JOINT_WORDS } from '../../../run/things/joints';

export const TASK_FLOATS = 32;

export interface LimbBatchTask {
  kind: 'limb';
  jointSlot: number;
  rootPosM: Vec3;
  rootQuat: Quat;
  hipRestM: Vec3;
  thighRestVecM: Vec3;
  shinRestVecM: Vec3;
  goalPosM: Vec3;
  hingeAxis: Vec3;
  hingeLimitsRad: readonly [minRad: number, maxRad: number];
}

export interface SwayBatchTask {
  kind: 'sway';
  jointSlot: number;
  anchorWorldM: Vec3;
  restPivotM: Vec3;
  diameterM: number;
  heightM: number;
  windMeanMps: Vec3;
  gustAmpMps: Vec3;
  gustOmegaRadS: number;
  gustPhaseRad: number;
  dampingRatio: number;
  compliance: number;
  maxBendRad: number;
}

export type BatchPoseTask = LimbBatchTask | SwayBatchTask;

export function packBatchTasks(tasks: readonly BatchPoseTask[]): { buffer: Float32Array<ArrayBuffer>; outputJointCount: number } {
  const buf = new Float32Array(Math.max(1, tasks.length) * TASK_FLOATS);
  let maxJointSlot = 0;

  for (let i = 0; i < tasks.length; i++) {
    const task = tasks[i]!;
    const o = i * TASK_FLOATS;
    const vec4Offset = task.jointSlot * 2;
    if (task.kind === 'limb') {
      maxJointSlot = Math.max(maxJointSlot, task.jointSlot + 2);
      buf.set([0, vec4Offset, tasks.length, 0], o);
      buf.set([task.rootPosM[0], task.rootPosM[1], task.rootPosM[2], task.hingeLimitsRad[0]], o + 4);
      buf.set(task.rootQuat, o + 8);
      buf.set([task.hipRestM[0], task.hipRestM[1], task.hipRestM[2], task.hingeLimitsRad[1]], o + 12);
      buf.set([task.thighRestVecM[0], task.thighRestVecM[1], task.thighRestVecM[2], 0], o + 16);
      buf.set([task.shinRestVecM[0], task.shinRestVecM[1], task.shinRestVecM[2], 0], o + 20);
      buf.set([task.goalPosM[0], task.goalPosM[1], task.goalPosM[2], 0], o + 24);
      buf.set([task.hingeAxis[0], task.hingeAxis[1], task.hingeAxis[2], 0], o + 28);
    } else {
      maxJointSlot = Math.max(maxJointSlot, task.jointSlot + 1);
      buf.set([1, vec4Offset, tasks.length, 0], o);
      buf.set([task.anchorWorldM[0], task.anchorWorldM[1], task.anchorWorldM[2], task.diameterM], o + 4);
      buf.set([task.restPivotM[0], task.restPivotM[1], task.restPivotM[2], task.heightM], o + 8);
      buf.set([task.windMeanMps[0], task.windMeanMps[1], task.windMeanMps[2], task.gustOmegaRadS], o + 12);
      buf.set([task.gustAmpMps[0], task.gustAmpMps[1], task.gustAmpMps[2], task.gustPhaseRad], o + 16);
      buf.set([task.dampingRatio, task.compliance, task.maxBendRad, 0], o + 20);
    }
  }
  return { buffer: buf, outputJointCount: maxJointSlot };
}

export function poseBatchOnProcessor(tasks: readonly BatchPoseTask[], outJoints?: Float32Array): Float32Array {
  let maxSlot = 0;
  for (const t of tasks) maxSlot = Math.max(maxSlot, t.jointSlot + (t.kind === 'limb' ? 2 : 1));
  const out = outJoints ?? new Float32Array(maxSlot * JOINT_WORDS);

  for (const task of tasks) {
    const dst = task.jointSlot * JOINT_WORDS;
    if (task.kind === 'limb') {
      const posed = poseLimbJoints(
        task.rootPosM,
        task.rootQuat,
        task.hipRestM,
        task.thighRestVecM,
        task.shinRestVecM,
        task.goalPosM,
        task.hingeAxis,
        task.hingeLimitsRad,
      );
      out.set(posed, dst);
    } else {
      const posed = poseSwayJoint(
        task.anchorWorldM,
        task.restPivotM,
        task.diameterM,
        task.heightM,
        task.windMeanMps,
        task.gustAmpMps,
        task.gustOmegaRadS,
        task.gustPhaseRad,
        task.dampingRatio,
        task.compliance,
        task.maxBendRad,
      );
      out.set(posed, dst);
    }
  }
  return out;
}
