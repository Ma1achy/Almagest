import { clamp, datan2, qArc, qAxisAngle, qConj, qMul, qTurn, qUnit, vAdd, vLen, vSub, wrapRad, type Quat, type Vec3 } from '../../../../makers/shared/motion/det';
import { foldedBy, type FoldedLimb } from '../../../../makers/shared/motion/folding';
import type { CompiledBody } from '../../../../makers/shared/motion/record';
import { clampRotationToLimits, jointLimitMarginRad, type IkChainSolution } from './ik';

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

function shareFor(limb: FoldedLimb, wantM: number): { readonly share: number; readonly iterations: number } {
  if (wantM >= limb.mostM) return { share: limb.openShare, iterations: 0 };
  if (wantM <= limb.leastM) return { share: limb.closeShare, iterations: 0 };
  let low = limb.openShare, high = limb.closeShare, share = 0, above = limb.mostM - wantM, below = limb.leastM - wantM, iterations = 0;
  for (; iterations < ROUNDS; iterations++) {
    share = iterations % 3 === 2 ? (low + high) / 2 : low + (high - low) * above / (above - below);
    const off = vLen(foldedBy(limb, share).endM) - wantM;
    if (Math.abs(off) < NEAR_M) break;
    if (off > 0) { low = share; above = off; } else { high = share; below = off; }
  }
  return { share, iterations };
}

function foldedTo(limb: FoldedLimb, aimM: Vec3, sole: Quat) {
  const to = vSub(aimM, qTurn(limb.soleM, sole)), { share, iterations } = shareFor(limb, vLen(to));
  const { endM, turns } = foldedBy(limb, share), root = qArc(endM, to);
  return { root, turns, iterations, turn: turns.reduce<Quat>((turn, own) => qUnit(qMul(turn, own)), root) };
}

// source: OURS, a sole that its ankle cannot hold flat on a steep place stands as far over as the ankle lets it, and the leg folds anew to where that brings it
const ANKLE_ROUNDS = 8;

export function solveFoldedLimb(body: CompiledBody, limb: FoldedLimb, jointIndices: readonly number[], rootWorldPosM: Vec3, parentWorldRot: Quat, targetWorldPosM: Vec3, trailRad: number): IkChainSolution {
  const aimM = qTurn(vSub(targetWorldPosM, rootWorldPosM), qConj(parentWorldRot)), ankle = jointIndices[limb.bends.length + 1];
  let sole = soleOn(limb, aimM, trailRad), fold = foldedTo(limb, aimM, sole), { iterations } = fold, held: Quat = qMul(qConj(fold.turn), sole);
  if (ankle !== undefined) {
    const { limitsRad } = body.joints[ankle]!.record;
    for (let round = 0; round < ANKLE_ROUNDS && jointLimitMarginRad(held, limitsRad) < 0; round++) {
      sole = qUnit(qMul(fold.turn, clampRotationToLimits(held, limitsRad)));
      fold = foldedTo(limb, aimM, sole);
      iterations += fold.iterations;
      held = qMul(qConj(fold.turn), sole);
    }
    if (jointLimitMarginRad(held, limitsRad) < 0) held = clampRotationToLimits(held, limitsRad);
  }
  const localRotations: [number, number, number, number][] = [fold.root, ...fold.turns].map(own => [...own]);
  if (ankle !== undefined) localRotations.push([...held]);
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
