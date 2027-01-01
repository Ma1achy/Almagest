import { bonesOf, limbs as growAnatomyLimbs } from '../../fauna/plans/anatomy';
import { DEFAULT_LIMITS_BY_ROLE, type BaseBodyDesign } from '../growth/bases';
import type { CheckedPlanMetrics } from '../growth/limits';
import type { BoneSegment, ChainRecord, FootOrgan, Vec3, WorldLimitsInput } from '../growth/types';
import { chainId, norm3, sub3, type RawJointEntry } from './graph';

export function buildExactAnatomyOriginalGraph(
  base: BaseBodyDesign,
  checked: CheckedPlanMetrics,
  rawJoints: RawJointEntry[],
  bones: BoneSegment[],
  chains: ChainRecord[],
  feet: FootOrgan[],
  world: WorldLimitsInput,
): { rootWorldM: Vec3; headJointId: string; neckJointId: string } {
  const plan = base.anatomyPlan!;
  const grownLimbs = growAnatomyLimbs(plan);
  const exactBones = bonesOf(grownLimbs);
  const rootPosM = grownLimbs[0]?.joints[0] ?? base.rootPosM;

  rawJoints.push({
    id: 'root',
    parent: null,
    worldPosM: [rootPosM[0], rootPosM[1], rootPosM[2]],
    restDir: [1, 0, 0],
    lengthM: 0.02,
    radiusM: Math.max(0.01, grownLimbs[0]?.st[0]?.w ?? 0.08),
    limitsMinRad: [-0.25, -0.25, -0.2],
    limitsMaxRad: [0.25, 0.25, 0.2],
    cause: `original ${base.id} root`,
    massAccKg: 0,
  });

  const limbJointIds = new Map<string, string[]>();
  let headJointId = 'root';
  let neckJointId = 'root';
  let legPairIdx = 0;

  for (const limb of grownLimbs) {
    const role = limb.a.does === 'bear'
      ? 'leg'
      : limb.a.does === 'head'
        ? 'head'
        : limb.a.does === 'neck'
          ? 'neck'
          : limb.a.does === 'reach' || limb.a.does === 'hold'
            ? 'arm'
            : limb.a.does === 'sail'
              ? 'wing'
              : limb.a.does === 'steer'
                ? 'tail'
                : 'trunk';
    let parentJointId = 'root';
    if (limb.parent) {
      const pIds = limbJointIds.get(limb.parent.key);
      if (pIds && pIds.length > 0) {
        const idx = Math.min(pIds.length - 1, Math.max(0, Math.round(limb.at * (pIds.length - 1))));
        parentJointId = pIds[idx]!;
      }
    }

    const ids: string[] = [];
    for (let j = 0; j < limb.joints.length; j++) {
      const pt = limb.joints[j]!;
      const nextPt = limb.joints[Math.min(limb.joints.length - 1, j + 1)]!;
      const prevPt = limb.joints[Math.max(0, j - 1)]!;
      const segLen = j < limb.joints.length - 1
        ? Math.hypot(nextPt[0] - pt[0], nextPt[1] - pt[1], nextPt[2] - pt[2])
        : Math.hypot(pt[0] - prevPt[0], pt[1] - prevPt[1], pt[2] - prevPt[2]) * 0.25;
      const stIdx = Math.min(limb.st.length - 1, Math.round((j / Math.max(1, limb.joints.length - 1)) * (limb.st.length - 1)));
      const rad = Math.max(0.002, limb.st[stIdx]?.w ?? 0.02);
      const jId = `${limb.key}_j${j}`;
      const isFoot = role === 'leg' && j === limb.joints.length - 1;
      const side: -1 | 0 | 1 = limb.a.pair ? limb.side : 0;

      let footOrgan: FootOrgan | undefined;
      if (isFoot) {
        footOrgan = {
          id: `foot_${limb.key}`,
          jointId: jId,
          side,
          pair: limb.i,
          kind: limb.a.sole !== undefined ? 'pad' : 'claw',
          soleRadiusM: Math.max(0.012, rad * 1.6),
          printLengthM: Math.max(0.02, rad * 2.8),
          grip: 0.85,
          maxLoadN: checked.massKg * world.gravityMS2 * 1.8,
          cause: `ground contact of ${limb.key}`,
        };
        feet.push(footOrgan);
      }

      rawJoints.push({
        id: jId,
        parent: j === 0 ? parentJointId : ids[j - 1]!,
        worldPosM: [pt[0], pt[1], pt[2]],
        restDir: norm3(sub3(nextPt, pt)),
        lengthM: Math.max(0.002, segLen),
        radiusM: rad,
        limitsMinRad: role === 'leg' ? DEFAULT_LIMITS_BY_ROLE.leg[0] : [-0.55, -0.55, -0.4],
        limitsMaxRad: role === 'leg' ? DEFAULT_LIMITS_BY_ROLE.leg[1] : [0.55, 0.55, 0.4],
        ...(footOrgan ? { foot: footOrgan } : {}),
        cause: `original axis ${limb.key}`,
        massAccKg: 0,
      });
      ids.push(jId);
      if (role === 'head') headJointId = jId;
      if (role === 'neck') neckJointId = jId;
    }
    limbJointIds.set(limb.key, ids);

    if (ids.length >= 2) {
      if (role === 'leg') {
        chains.push({
          id: chainId('leg', limb.key),
          role: 'leg',
          joints: ids,
          side: limb.a.pair ? limb.side : 0,
          pair: limb.a.row ? limb.i : legPairIdx++,
          poleDir: [1, 0, 0],
        });
      } else if (role === 'arm') {
        chains.push({
          id: chainId('arm', limb.key),
          role: 'arm',
          joints: ids,
          poleDir: [0, 0, -1],
          gripperJoint: ids[ids.length - 1]!,
        });
      } else if (role === 'wing') {
        chains.push({
          id: chainId('wing', limb.key),
          role: 'wing',
          joints: ids,
          side: limb.side,
          spanM: checked.wingSpanM * 0.5 || checked.lengthM * 0.7,
          areaM2: (checked.wingAreaM2 || checked.lengthM * checked.heightM * 0.3) * 0.5,
          glideShare: 0.35,
        });
      } else if (role === 'tail') {
        chains.push({
          id: chainId('tail', limb.key),
          role: 'swing',
          kind: 'tail',
          joints: ids,
          naturalHz: 1.8,
          dampingRatio: 0.32,
        });
      }
    }
  }

  exactBones.forEach((b, bi) => {
    const ids = limbJointIds.get(b.limb.key) ?? ['root'];
    const localIdx = bi - b.limb.bone0;
    const fromId = ids[Math.max(0, Math.min(ids.length - 1, localIdx))]!;
    const toId = ids[Math.max(0, Math.min(ids.length - 1, localIdx + 1))]!;
    const stA = b.limb.st[Math.min(b.limb.st.length - 1, Math.round((localIdx / Math.max(1, b.limb.a.pieces.length)) * (b.limb.st.length - 1)))]!;
    const stB = b.limb.st[Math.min(b.limb.st.length - 1, Math.round(((localIdx + 1) / Math.max(1, b.limb.a.pieces.length)) * (b.limb.st.length - 1)))]!;
    const boneRole: BoneSegment['role'] = b.limb.a.does === 'bear'
      ? 'leg'
      : b.limb.a.does === 'head'
        ? 'head'
        : b.limb.a.does === 'neck'
          ? 'neck'
          : b.limb.a.does === 'reach' || b.limb.a.does === 'hold'
            ? 'arm'
            : b.limb.a.does === 'sail'
              ? 'wing'
              : b.limb.a.does === 'steer'
                ? 'tail'
                : 'trunk';
    bones.push({
      id: `bone_${bi}`,
      parentBoneId: b.parent >= 0 ? `bone_${b.parent}` : null,
      jointFromId: fromId,
      jointToId: toId,
      startM: [b.a[0], b.a[1], b.a[2]],
      endM: [b.b[0], b.b[1], b.b[2]],
      lengthM: Math.hypot(b.b[0] - b.a[0], b.b[1] - b.a[1], b.b[2] - b.a[2]),
      radiusStartM: Math.max(0.002, stA.w),
      radiusEndM: Math.max(0.002, stB.w),
      role: boneRole,
      safetyFactor: checked.boneSafetyFactor,
      cause: `exact bone ${bi} of ${b.limb.key}`,
    });
  });

  if (headJointId !== 'root') {
    chains.push({
      id: 'look-head',
      role: 'look',
      joints: neckJointId !== 'root' && neckJointId !== headJointId ? [neckJointId, headJointId] : ['root', headJointId],
      meanSaccadeS: 1.4,
      rangeRad: 0.85,
    });
  }

  return { rootWorldM: [rootPosM[0], rootPosM[1], rootPosM[2]], headJointId, neckJointId };
}
