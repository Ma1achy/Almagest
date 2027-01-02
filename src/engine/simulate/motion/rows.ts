import { qConj, qEulerZyx, qMul, qTurn, vAdd, vScale, vSub } from '../../../makers/shared/motion/det';
import type { CompiledBody } from '../../../makers/shared/motion/record';
import { JOINT_WORDS, setJoint } from '../../run/things/joints';
import { jointLimitMarginRad } from './limbs/ik';
import type { PosedJoint } from './reach';

export function jointRows(
  body: CompiledBody,
  worldPosM: readonly PosedJoint['worldPosM'][],
  worldRots: readonly PosedJoint['worldRot'][],
  localRots: readonly PosedJoint['localRot'][],
  yawRad: number,
) {
  const nJoints = body.joints.length;
  const engineJoints = new Float32Array(nJoints * JOINT_WORDS);
  const posedJoints: PosedJoint[] = [];
  let comX = 0, comY = 0, comZ = 0;

  for (let i = 0; i < nJoints; i++) {
    const cj = body.joints[i]!;
    const wPos = worldPosM[i]!;
    const wRot = worldRots[i]!;
    const endPos = vAdd(wPos, qTurn(vScale(cj.restDirWorld, cj.record.lengthM), wRot));
    const margin = i === 0
      ? jointLimitMarginRad(qMul(qConj(qEulerZyx(yawRad, 0, 0)), wRot), cj.record.limitsRad)
      : jointLimitMarginRad(localRots[i]!, cj.record.limitsRad);

    const by = vSub(wPos, cj.restWorldM);
    setJoint(engineJoints, i, wRot, cj.restWorldM, by, 1);

    const segMid = vAdd(wPos, qTurn(vScale(cj.restDirWorld, 0.5 * cj.record.lengthM), wRot));
    comX += cj.massKg * segMid[0];
    comY += cj.massKg * segMid[1];
    comZ += cj.massKg * segMid[2];

    posedJoints.push({
      index: i,
      id: cj.record.id,
      parentIndex: cj.parentIndex,
      worldPosM: wPos,
      worldEndM: endPos,
      worldRot: wRot,
      localRot: localRots[i]!,
      radiusM: cj.record.radiusM,
      limitMarginRad: margin,
    });
  }

  const comWorldM: [number, number, number] = [comX / body.totalMassKg, comY / body.totalMassKg, comZ / body.totalMassKg];

  return { engineJoints, posedJoints, comWorldM };
}
