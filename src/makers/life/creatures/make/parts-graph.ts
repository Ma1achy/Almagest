import { cos, sin } from '../../../../core/math/det';
import type { BaseBodyDesign, BasePartSpec } from '../growth/bases';
import { partSproutScale, type EvaluatedIndividual } from '../growth/individual';
import type { CheckedPlanMetrics } from '../growth/limits';
import type { BodyKind, BoneSegment, ChainRecord, FootOrgan, Vec3 } from '../growth/types';
import { varyTreePoint } from '../growth/vary-tree';
import {
  add3,
  chainId,
  directionFromAngles,
  lerp3,
  mapBaseRoleToBoneRole,
  scale3,
  type RawJointEntry,
} from './graph';
import type { NormalizedSpecies } from './normalize';

// source: ours: a foot whose last joint is drawn on the ground itself still has this much of its half width under it
const THIN_SOLE = 0.1;

interface ExpandedPart {
  readonly key: string;
  readonly spec: BasePartSpec;
  readonly side: -1 | 0 | 1;
  readonly ringIdx: number;
  readonly jointIds: readonly string[];
  readonly boneIds: readonly string[];
  readonly jointPositionsM: readonly Vec3[];
}

export interface PartsGraphContext {
  readonly base: BaseBodyDesign;
  readonly norm: NormalizedSpecies;
  readonly kind: BodyKind;
  readonly checked: CheckedPlanMetrics;
  readonly ind: EvaluatedIndividual;
  readonly totalMassKg: number;
  readonly heightScale: number;
  readonly limbRadiusBoost: number;
  readonly wingSpanBoost: number;
  readonly legCount: number;
  readonly rooted: boolean;
  readonly slithers: boolean;
  readonly winds: boolean;
}

export function buildPartsGraph(
  ctx: PartsGraphContext,
  rawJoints: RawJointEntry[],
  bones: BoneSegment[],
  chains: ChainRecord[],
  feet: FootOrgan[],
  leavesPts: Vec3[],
): { headJointId: string; neckJointId: string } {
  const { base, norm, kind, checked, ind, totalMassKg, heightScale, limbRadiusBoost, wingSpanBoost, legCount, rooted, slithers, winds } = ctx;
  const rootZ = rooted ? 0 : base.rootPosM[2] * heightScale * ind.limbProportionScale;
  const rootWorldM: Vec3 = [0, 0, rootZ];
  const rootRadiusM = Math.max(0.006, (base.parts[0]?.segments[0]?.radiusM ?? 0.05) * heightScale);

  rawJoints.push({
    id: 'root',
    parent: null,
    worldPosM: rootWorldM,
    restDir: kind === 'plant' ? [0, 0, 1] : [1, 0, 0],
    lengthM: Math.max(0.01, rootRadiusM),
    radiusM: rootRadiusM,
    limitsMinRad: [-0.2, -0.2, -0.15],
    limitsMaxRad: [0.2, 0.2, 0.15],
    cause: kind === 'plant' ? 'root collar anchored in soil' : 'pelvic-lumbar centre of mass frame',
    massAccKg: 0,
  });

  const expandedByPartId = new Map<string, ExpandedPart[]>();
  const spineJointIds: string[] = ['root'];
  const lookJointIds: string[] = [];
  let headJointId = 'root';
  let neckJointId = 'root';

  const treeFrame = {
    R: Math.max(0.15, base.canopyRadiusM * heightScale * ind.treeCrownNarrowScale),
    H: Math.max(0.15, checked.heightM * ind.linearScale),
  };
  const transformPlantPoint = (pt: Vec3): Vec3 => {
    if (kind !== 'plant') return pt;
    const varied = varyTreePoint(pt, ind.treeNumber, treeFrame, ind.treeLean);
    return [varied[0], varied[1], varied[2] * ind.treeBrokenTopShare];
  };

  for (const part of base.parts) {
    const sprout = partSproutScale(ind.ageShare, part.sproutAgeShare);
    const sides: readonly (-1 | 0 | 1)[] = part.mirrorPair ? [1, -1] : [0];
    const rings = Math.max(1, part.ringCount);
    const parentList = part.parentPartId ? expandedByPartId.get(part.parentPartId) : undefined;
    const created: ExpandedPart[] = [];

    for (const side of sides) {
      for (let rIdx = 0; rIdx < rings; rIdx++) {
        const beside = parentList?.filter(p => p.side === side || p.side === 0) ?? [];
        const matchedParent = (beside.length === rings ? beside[rIdx] : beside[0]) ?? parentList?.[0];

        let anchorJointId = 'root';
        let anchorPosM: Vec3 = rootWorldM;
        if (matchedParent && matchedParent.jointIds.length > 0) {
          const maxJ = matchedParent.jointIds.length - 1;
          const exactPos = part.attachShare * maxJ;
          const loIdx = Math.min(maxJ, Math.max(0, Math.floor(exactPos)));
          const hiIdx = Math.min(maxJ, loIdx + 1);
          const frac = exactPos - loIdx;
          anchorJointId = matchedParent.jointIds[Math.round(exactPos)]!;
          anchorPosM = lerp3(matchedParent.jointPositionsM[loIdx]!, matchedParent.jointPositionsM[hiIdx]!, frac);
        }

        const ringSpinDeg = rings > 1 ? (360 * rIdx) / rings : 0;
        const sideSign = side === 0 ? 1 : side;
        const spin = ringSpinDeg * Math.PI / 180;
        const ahead = (part.forwardOffsetM ?? 0) * heightScale;
        const aside = part.sideOffsetM * heightScale * sideSign;
        const offsetWorldM: Vec3 = [ahead * cos(spin) - aside * sin(spin), ahead * sin(spin) + aside * cos(spin), part.upOffsetM * heightScale];

        const suffix = `${part.mirrorPair ? (side === 1 ? '_l' : '_r') : ''}${rings > 1 ? `_c${rIdx}` : ''}`;
        const partKey = `${part.id}${suffix}`;
        const wound = ind.woundsByTarget.get(partKey) ?? ind.woundsByTarget.get(part.id);
        const woundLenFactor = wound ? 1 - 0.55 * wound.severityShare : 1;
        const woundStiffFactor = wound ? 1 - 0.6 * wound.severityShare * (1 - 0.5 * wound.healedShare) : 1;

        const limitsAt = (piece: number) => {
          const [least, most] = part.segments[Math.min(piece, part.segments.length - 1)]!.limitsRad ?? [part.limitsMinRad, part.limitsMaxRad];
          const [min, max] = side < 0 ? [[-most[0], least[1], -most[2]] as const, [-least[0], most[1], -least[2]] as const] : [least, most];
          return { limitsMinRad: scale3(min, woundStiffFactor), limitsMaxRad: scale3(max, woundStiffFactor) };
        };
        let roleLenScale = heightScale * sprout * woundLenFactor;
        let roleRadScale = heightScale * Math.sqrt(sprout);
        if (part.role === 'leg') {
          roleLenScale *= ind.limbProportionScale;
          roleRadScale *= limbRadiusBoost * Math.sqrt(ind.muscleConditionScale);
        } else if (part.role === 'stem') {
          roleRadScale *= limbRadiusBoost;
        } else if (part.role === 'bough') {
          roleLenScale *= ind.treeCrownNarrowScale;
        } else if (part.role === 'head') {
          roleLenScale *= ind.headNeotenyScale;
          roleRadScale *= ind.headNeotenyScale;
        } else if (part.role === 'horn') {
          roleLenScale *= Math.max(0.1, ind.hornDimorphismScale);
          roleRadScale *= Math.max(0.2, Math.sqrt(Math.max(0.04, ind.hornDimorphismScale)));
        } else if (part.role === 'wing') {
          roleLenScale *= wingSpanBoost;
        }

        const jIds: string[] = [];
        const bIds: string[] = [];
        const jPos: Vec3[] = [];

        let curPos = transformPlantPoint(add3(anchorPosM, offsetWorldM));
        let prevJointId = anchorJointId;
        let prevBoneId: string | null = matchedParent?.boneIds[matchedParent.boneIds.length - 1] ?? null;

        if (part.parentPartId !== null) {
          const proxId = `${partKey}_0`;
          const firstSeg = part.segments[0]!;
          const dir0 = directionFromAngles(
            firstSeg.pitchDeg - (ind.postureStoopRad * 180) / Math.PI * (part.role === 'neck' || part.role === 'trunk' ? 1 : 0),
            firstSeg.yawDeg + ringSpinDeg,
            side,
          );
          rawJoints.push({
            id: proxId,
            parent: prevJointId,
            worldPosM: curPos,
            restDir: dir0,
            lengthM: Math.max(0.002, firstSeg.lengthM * roleLenScale),
            radiusM: Math.max(0.0012, firstSeg.radiusM * roleRadScale),
            ...limitsAt(0),
            cause: `${part.role} proximal joint (${norm.id})`,
            massAccKg: 0,
          });
          jIds.push(proxId);
          jPos.push(curPos);
          prevJointId = proxId;
        } else {
          jIds.push('root');
          jPos.push(rootWorldM);
          curPos = rootWorldM;
        }

        for (let si = 0; si < part.segments.length; si++) {
          const seg = part.segments[si]!;
          const segLenM = Math.max(0.002, seg.lengthM * roleLenScale);
          const segRadM = Math.max(0.0012, seg.radiusM * roleRadScale);
          const stoopDeg = (part.role === 'neck' || part.role === 'trunk') ? (ind.postureStoopRad * 180) / Math.PI : 0;
          const dir = directionFromAngles(seg.pitchDeg - stoopDeg, seg.yawDeg + ringSpinDeg, side);
          const rawEnd = add3(curPos, scale3(dir, segLenM));
          const nextPos = kind === 'plant' ? transformPlantPoint(rawEnd) : rawEnd;
          const tipJointId = `${partKey}_${si + 1}`;
          const isLast = si === part.segments.length - 1;

          let footOrgan: FootOrgan | undefined;
          if (isLast && part.footKind) {
            const soleWideM = Math.max(0.008, segRadM * (part.footKind === 'pad' ? 1.8 : part.footKind === 'hoof' ? 1.25 : 1.45));
            const soleRadiusM = Math.min(soleWideM, Math.max(nextPos[2], soleWideM * THIN_SOLE));
            footOrgan = {
              id: `foot_${partKey}`,
              jointId: tipJointId,
              side,
              pair: part.pairIndex,
              kind: part.footKind,
              soleRadiusM,
              printLengthM: soleWideM * (part.footKind === 'hoof' ? 1.9 : 2.3),
              grip: part.footKind === 'claw' ? 0.92 : part.footKind === 'holdfast' || part.footKind === 'root-crown' ? 0.98 : 0.82,
              maxLoadN: (totalMassKg * norm.world.gravityMS2 * 2.4) / Math.max(1, legCount),
              cause: `${part.footKind} sized to bear peak ground reaction in ${norm.world.gravityMS2.toFixed(2)} m/s^2`,
            };
            feet.push(footOrgan);
          }

          rawJoints.push({
            id: tipJointId,
            parent: prevJointId,
            worldPosM: nextPos,
            restDir: dir,
            lengthM: isLast ? Math.max(0.002, segRadM) : segLenM,
            radiusM: segRadM * 0.84,
            ...limitsAt(si + 1),
            ...(footOrgan ? { foot: footOrgan } : {}),
            cause: `${part.role} segment ${si + 1} (${wound ? 'healed scar' : 'grown'})`,
            massAccKg: 0,
          });

          const boneId = `bone_${partKey}_${si}`;
          const actualLenM = Math.max(0.001, Math.hypot(nextPos[0] - curPos[0], nextPos[1] - curPos[1], nextPos[2] - curPos[2]));
          bones.push({
            id: boneId,
            parentBoneId: prevBoneId,
            jointFromId: prevJointId,
            jointToId: tipJointId,
            startM: curPos,
            endM: nextPos,
            lengthM: actualLenM,
            radiusStartM: segRadM,
            radiusEndM: segRadM * 0.82,
            ...(seg.acrossM ? { acrossM: seg.acrossM * roleRadScale } : {}),
            role: mapBaseRoleToBoneRole(part.role),
            safetyFactor: checked.boneSafetyFactor,
            cause: part.role === 'leg' || part.role === 'stem'
              ? `supports ${totalMassKg.toFixed(2)} kg under ${norm.world.gravityMS2.toFixed(2)} m/s^2 (SF ${checked.boneSafetyFactor.toFixed(1)})`
              : `${part.role} lever segment`,
          });

          jIds.push(tipJointId);
          bIds.push(boneId);
          jPos.push(nextPos);
          if (part.role === 'trunk' || part.role === 'stem') spineJointIds.push(tipJointId);
          if (part.role === 'neck') {
            neckJointId = tipJointId;
            lookJointIds.push(tipJointId);
          }
          if (part.role === 'head') {
            headJointId = tipJointId;
            lookJointIds.push(tipJointId);
          }
          if (kind === 'plant' && part.role === 'bough' && ind.foliageShare > 0.05) {
            leavesPts.push(nextPos);
            if (si === 0) leavesPts.push(lerp3(curPos, nextPos, 0.65));
          }

          prevJointId = tipJointId;
          prevBoneId = boneId;
          curPos = nextPos;
        }

        created.push({
          key: partKey,
          spec: part,
          side,
          ringIdx: rIdx,
          jointIds: jIds,
          boneIds: bIds,
          jointPositionsM: jPos,
        });

        if (jIds.length >= 2) {
          if (part.role === 'leg') {
            const chainJoints = jIds.length >= 3 ? jIds : [anchorJointId, ...jIds];
            chains.push({
              id: chainId('leg', partKey),
              role: 'leg',
              joints: chainJoints,
              side,
              pair: part.pairIndex,
              canGallop: legCount === 4 && part.footKind !== 'pad',
              poleDir: [1, 0, 0],
            });
          } else if (part.role === 'arm') {
            chains.push({
              id: chainId('arm', partKey),
              role: 'arm',
              joints: jIds,
              poleDir: [0, 0, -1],
              gripperJoint: jIds[jIds.length - 1]!,
            });
          } else if (part.role === 'wing' && side !== 0) {
            chains.push({
              id: chainId('wing', partKey),
              role: 'wing',
              joints: jIds,
              side,
              spanM: checked.wingSpanM * 0.5,
              areaM2: checked.wingAreaM2 * 0.5,
              glideShare: 0.32,
            });
          } else if (part.role === 'fin') {
            chains.push({
              id: chainId('fin', partKey),
              role: side === 0 ? 'swim' : 'fin',
              joints: jIds,
              side,
              amplitudeShare: 0.18,
              eelShare: 0.35,
            });
          } else if (part.role === 'tail' || part.role === 'ear' || part.role === 'feeler' || part.role === 'bough') {
            const swingKind = part.role === 'tail'
              ? 'tail'
              : part.role === 'ear'
                ? 'ear'
                : part.role === 'bough'
                  ? 'bough'
                  : 'tentacle';
            const totalLen = part.segments.reduce((s, x) => s + x.lengthM, 0) * roleLenScale;
            // source: natural pendulum/cantilever frequency f ~ (1 / 2pi) * sqrt(g / L)
            const naturalHz = Math.max(0.18, Math.min(8, (1 / (2 * Math.PI)) * Math.sqrt(norm.world.gravityMS2 / Math.max(0.05, totalLen)) * 2.2));
            chains.push({
              id: chainId('swing', partKey),
              role: 'swing',
              kind: swingKind,
              joints: jIds,
              naturalHz,
              dampingRatio: part.role === 'bough' ? 0.18 : 0.3,
              windAreaM2: part.role === 'bough' ? Math.max(0.02, totalLen * totalLen * 0.28 * ind.foliageShare) : totalLen * 0.04,
            });
          }
        }
      }
    }
    expandedByPartId.set(part.id, created);
  }

  if (kind === 'animal' && winds) {
    const swimJoints = [...spineJointIds];
    for (const c of chains) {
      if (c.role === 'swing' && c.kind === 'tail') {
        for (const tj of c.joints) {
          if (!swimJoints.includes(tj)) swimJoints.push(tj);
        }
      }
    }
    if (swimJoints.length >= 2) {
      chains.push({
        id: 'body-wave',
        role: 'swim',
        joints: swimJoints,
        side: 0,
        amplitudeShare: slithers ? 0.24 : 0.16,
        eelShare: slithers ? 0.85 : 0.45,
      });
    }
  }

  if (lookJointIds.length >= 1) {
    const lookChain = lookJointIds.length >= 2 ? lookJointIds : ['root', lookJointIds[0]!];
    chains.push({
      id: 'look-head',
      role: 'look',
      joints: lookChain,
      meanSaccadeS: 1.3,
      rangeRad: 0.9,
    });
  }

  return { headJointId, neckJointId };
}
