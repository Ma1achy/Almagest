import { clamp, datan2, qArc, qAxisAngle, qConj, qMul, qTurn, qUnit, vAdd, vLen, vSub, wrapRad, type Quat, type Vec3 } from '../../../../makers/shared/motion/det';
import { foldedBy, type FoldedLimb } from '../../../../makers/shared/motion/folding';
import type { CompiledBody } from '../../../../makers/shared/motion/record';
import type { IkChainSolution } from './ik';

// source: ESTIMATE from films of walking horses, at the end of its stance a hoof stands on its toe, some seventy degrees over, and is set down with the toe raised by no more than thirty
const TIPPED_RAD = [-0.5, 1.25] as const;
function soleOn({ soleM, mostM }: FoldedLimb, aimM: Vec3, trailRad: number): Quat {
  const tipped = (rad: number) => qAxisAngle([0, 1, 0], rad), beyond = (rad: number) => vLen(vSub(aimM, qTurn(soleM, tipped(rad)))) - mostM;
  if (vLen(soleM) === 0 || beyond(trailRad) <= 0) return tipped(trailRad);
  let flat = trailRad, over = clamp(wrapRad(datan2(aimM[0], aimM[2]) - datan2(soleM[0], soleM[2])), ...TIPPED_RAD);
  if (beyond(over) < 0) for (let round = 0; round < 24; round++) { const middle = (flat + over) / 2; if (beyond(middle) > 0) flat = middle; else over = middle; }
  return tipped(over);
}

const ROUNDS = 40, NEAR_M = 1e-7;

export function solveFoldedLimb(body: CompiledBody, limb: FoldedLimb, jointIndices: readonly number[], rootWorldPosM: Vec3, parentWorldRot: Quat, targetWorldPosM: Vec3, trailRad: number): IkChainSolution {
  const aimM = qTurn(vSub(targetWorldPosM, rootWorldPosM), qConj(parentWorldRot));
  const sole = soleOn(limb, aimM, trailRad), to = vSub(aimM, qTurn(limb.soleM, sole)), wantM = vLen(to);
  let low = limb.openShare, high = limb.closeShare, share = 0, iterations = 0;
  if (wantM >= limb.mostM) share = low;
  else if (wantM <= limb.leastM) share = high;
  else {
    let above = limb.mostM - wantM, below = limb.leastM - wantM;
    for (; iterations < ROUNDS; iterations++) {
      share = iterations % 3 === 2 ? (low + high) / 2 : low + (high - low) * above / (above - below);
      const off = vLen(foldedBy(limb, share).endM) - wantM;
      if (Math.abs(off) < NEAR_M) break;
      if (off > 0) { low = share; above = off; } else { high = share; below = off; }
    }
  }
  const { endM, turns } = foldedBy(limb, share), root = qArc(endM, to), localRotations: [number, number, number, number][] = [[...root]];
  let turn: Quat = root;
  for (const own of turns) { localRotations.push([...own]); turn = qUnit(qMul(turn, own)); }
  if (localRotations.length < jointIndices.length) localRotations.push([...qMul(qConj(turn), sole)]);
  while (localRotations.length < jointIndices.length) localRotations.push([0, 0, 0, 1]);
  const worldPositionsM: [number, number, number][] = [[rootWorldPosM[0], rootWorldPosM[1], rootWorldPosM[2]]], worldRotations: [number, number, number, number][] = [];
  let rot: Quat = parentWorldRot;
  localRotations.forEach((own, k) => {
    rot = qUnit(qMul(rot, own));
    worldRotations.push([...rot]);
    const next = jointIndices[k + 1];
    if (next !== undefined) worldPositionsM.push(vAdd(worldPositionsM[k]!, qTurn(body.joints[next]!.record.restOffsetM, rot)));
  });
  return { localRotations, worldPositionsM, worldRotations, shortfallM: vLen(vSub(targetWorldPosM, worldPositionsM.at(-1)!)), iterations };
}
