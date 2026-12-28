import type { Skeleton } from '../skeleton';
import { failed, succeeded, type Result } from '../../../core/result';
import { chance01, mix, vLen, vSub, vUnit, type Vec3 } from './det';
import { MATERIALS, ballLimits } from './parts';
import type { BodyRecord, ChainRecord, JointRecord } from './record';

export function varyBodyRecord(
  base: BodyRecord,
  seed: number,
  variantId = `${base.id}-v${seed >>> 0}`,
): BodyRecord {
  const r = base.ranges ?? {};
  const pickRange = (key: string, idx: number, fallback: readonly [number, number] = [0.85, 1.18]) => {
    const [lo, hi] = r[key] ?? fallback;
    return mix(lo, hi, chance01(seed, 'motion.vary', idx));
  };
  const overallScale = pickRange('trunkScale', 1);
  const legScale = pickRange('legScale', 2, [0.85, 1.2]);
  const massFactor = pickRange('massScale', 3, [0.8, 1.25]);
  const legJointIds = new Set(base.chains.filter(c => c.role === 'leg').flatMap(c => c.joints));

  const joints: JointRecord[] = base.joints.map(j => {
    const s = legJointIds.has(j.id) ? legScale : overallScale;
    return {
      ...j,
      restOffsetM: [j.restOffsetM[0] * s, j.restOffsetM[1] * s, j.restOffsetM[2] * s],
      lengthM: j.lengthM * s,
      radiusM: j.radiusM * Math.sqrt(s),
      ...(j.massKg !== undefined && { massKg: j.massKg * massFactor * s * s * s }),
      ...(j.foot && {
        foot: {
          ...j.foot,
          soleRadiusM: j.foot.soleRadiusM * Math.sqrt(s),
          printLengthM: j.foot.printLengthM * s,
        },
      }),
    };
  });

  return {
    ...base,
    id: variantId,
    trunkHalfLengthM: base.trunkHalfLengthM * overallScale,
    trunkHalfWidthM: base.trunkHalfWidthM * overallScale,
    bellyClearanceM: base.bellyClearanceM * legScale,
    joints,
  };
}

export function blendBodyRecords(
  a: BodyRecord,
  b: BodyRecord,
  share: number,
  blendedId = `${a.id}-blend-${b.id}`,
): BodyRecord {
  const bById = new Map(b.joints.map(j => [j.id, j]));
  const joints: JointRecord[] = a.joints.map(ja => {
    const jb = bById.get(ja.id);
    if (!jb) return ja;
    return {
      ...ja,
      restOffsetM: [
        mix(ja.restOffsetM[0], jb.restOffsetM[0], share),
        mix(ja.restOffsetM[1], jb.restOffsetM[1], share),
        mix(ja.restOffsetM[2], jb.restOffsetM[2], share),
      ],
      lengthM: mix(ja.lengthM, jb.lengthM, share),
      radiusM: mix(ja.radiusM, jb.radiusM, share),
      limitsRad: {
        min: [
          mix(ja.limitsRad.min[0], jb.limitsRad.min[0], share),
          mix(ja.limitsRad.min[1], jb.limitsRad.min[1], share),
          mix(ja.limitsRad.min[2], jb.limitsRad.min[2], share),
        ],
        max: [
          mix(ja.limitsRad.max[0], jb.limitsRad.max[0], share),
          mix(ja.limitsRad.max[1], jb.limitsRad.max[1], share),
          mix(ja.limitsRad.max[2], jb.limitsRad.max[2], share),
        ],
        ...(ja.limitsRad.spinAxis && { spinAxis: ja.limitsRad.spinAxis }),
      },
    };
  });
  return {
    ...a,
    id: blendedId,
    trunkHalfLengthM: mix(a.trunkHalfLengthM, b.trunkHalfLengthM, share),
    trunkHalfWidthM: mix(a.trunkHalfWidthM, b.trunkHalfWidthM, share),
    bellyClearanceM: mix(a.bellyClearanceM, b.bellyClearanceM, share),
    joints,
  };
}

export interface NoRods { kind: 'no-rods'; body: string }

export function boughBodyFromSkeleton(id: string, skeleton: Skeleton, maxRods = 32): Result<BodyRecord, NoRods> {
  const coarse = skeleton.levels[0];
  if (!coarse?.radiiM.length) return failed({ kind: 'no-rods', body: id });
  const ends = Array.from({ length: Math.min(maxRods, coarse.radiiM.length) }, (_, i): { a: Vec3; b: Vec3; r: number } => {
    const end = (k: number): Vec3 => [coarse.ends[6 * i + k]!, coarse.ends[6 * i + k + 1]!, coarse.ends[6 * i + k + 2]!];
    return { a: end(0), b: end(3), r: Math.max(0.008, coarse.radiiM[i]!) };
  });
  const joints: JointRecord[] = [];
  const chains: ChainRecord[] = [];
  for (let i = 0; i < ends.length; i++) {
    const seg = ends[i]!;
    let parentIdx = -1;
    let bestDist = Infinity;
    for (let p = 0; p < i; p++) {
      const d = vLen(vSub(seg.a, ends[p]!.b));
      if (d < bestDist) {
        bestDist = d;
        parentIdx = p;
      }
    }
    const parentId = parentIdx >= 0 ? `rod.${parentIdx}` : null;
    const parentOrigin = parentIdx >= 0 ? ends[parentIdx]!.a : ([0, 0, 0] as Vec3);
    const span = vSub(seg.b, seg.a);
    const len = Math.max(0.05, vLen(span));
    const lim = parentIdx < 0 ? 0.16 : 0.42;
    const jointId = `rod.${i}`;
    joints.push({
      id: jointId,
      parent: parentId,
      restOffsetM: vSub(seg.a, parentOrigin),
      restDir: vUnit(span, [0, 0, 1]),
      lengthM: len,
      radiusM: seg.r,
      limitsRad: ballLimits(lim, lim, 0.5 * lim),
    });
    chains.push({
      id: `bough.${i}`,
      role: 'swing',
      kind: 'bough',
      joints: [jointId],
      windAreaM2: Math.max(0.1, 6 * len * seg.r),
      dampingRatio: parentIdx < 0 ? 0.09 : 0.15,
    });
  }
  return succeeded({
    id,
    material: MATERIALS.wood!,
    grounded: true,
    trunkHalfLengthM: ends[0]?.r ?? 0.2,
    trunkHalfWidthM: ends[0]?.r ?? 0.2,
    bellyClearanceM: 0,
    joints,
    chains,
  });
}
