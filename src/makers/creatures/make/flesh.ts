import type { BaseBodyDesign } from '../growth/bases';
import type { EvaluatedIndividual } from '../growth/individual';
import type { BodyJoint, BodyKind, BoneSegment, FleshMass, Vec3, WorldLimitsInput } from '../growth/types';
import { lerp3, sub3, type RawJointEntry } from './graph';

export interface FleshAndJointsResult {
  readonly flesh: FleshMass[];
  readonly joints: BodyJoint[];
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export function buildFleshAndJoints(params: {
  readonly base: BaseBodyDesign;
  readonly kind: BodyKind;
  readonly ind: EvaluatedIndividual;
  readonly world: WorldLimitsInput;
  readonly totalMassKg: number;
  readonly heightScale: number;
  readonly gas: boolean;
  readonly bones: readonly BoneSegment[];
  readonly leavesPts: readonly Vec3[];
  readonly rawJoints: readonly RawJointEntry[];
  readonly jointById: ReadonlyMap<string, RawJointEntry>;
}): FleshAndJointsResult {
  const { base, kind, ind, world, totalMassKg, heightScale, gas, bones, leavesPts, rawJoints, jointById } = params;
  const rawFlesh: {
    readonly id: string;
    readonly attachedJointId: string;
    readonly centerM: Vec3;
    readonly radiiM: Vec3;
    readonly rawMass: number;
    readonly densityKgM3: number;
    readonly role: FleshMass['role'];
    readonly cause: string;
  }[] = [];

  const bodyDensity = base.densityKgM3;
  for (const b of bones) {
    const mid = lerp3(b.startM, b.endM, 0.48);
    const meanR = Math.max(0.002, 0.5 * (b.radiusStartM + b.radiusEndM));
    const bulkInflate = b.role === 'trunk' ? 1.55 : b.role === 'leg' || b.role === 'arm' ? 1.28 * Math.sqrt(ind.muscleConditionScale) : 1.12;
    const rx = Math.max(0.004, b.lengthM * 0.54);
    const ry = meanR * bulkInflate;
    const rz = meanR * bulkInflate * (b.role === 'trunk' ? 1.12 : 1);
    const vol = (4 / 3) * Math.PI * rx * ry * rz;
    const fleshRole: FleshMass['role'] = kind === 'plant'
      ? 'wood'
      : kind === 'lith'
        ? 'stone'
        : base.coatWord === 'shell'
          ? 'shell'
          : gas && b.role === 'trunk'
            ? 'float-gas'
            : b.role === 'trunk'
              ? 'trunk'
              : b.role === 'head'
                ? 'organ'
                : 'muscle';
    rawFlesh.push({
      id: `flesh_${b.id}`,
      attachedJointId: b.jointFromId,
      centerM: mid,
      radiiM: [rx, ry, rz],
      rawMass: Math.max(1e-7, vol * bodyDensity),
      densityKgM3: bodyDensity,
      role: fleshRole,
      cause: `${fleshRole} envelope around ${b.id}`,
    });
  }

  if (kind === 'animal' && ind.fatReserveShare > 0.03) {
    const rootJ = jointById.get('root')!;
    const rFat = Math.max(0.01, rootJ.radiusM * (0.9 + ind.fatReserveShare));
    rawFlesh.push({
      id: 'flesh_seasonal_fat',
      attachedJointId: 'root',
      centerM: [rootJ.worldPosM[0], rootJ.worldPosM[1], rootJ.worldPosM[2] - rFat * 0.25],
      radiiM: [rFat * 1.4, rFat, rFat * 0.85],
      rawMass: Math.max(1e-6, (4 / 3) * Math.PI * rFat * rFat * rFat * bodyDensity * ind.fatReserveShare * 2),
      densityKgM3: bodyDensity,
      role: 'fat',
      cause: `seasonal & trophic adipose store (${(ind.fatReserveShare * 100).toFixed(0)}%)`,
    });
  }

  if (kind === 'plant' && leavesPts.length > 0 && ind.foliageShare > 0.05) {
    const clumpStep = Math.max(1, Math.floor(leavesPts.length / 8));
    for (let li = 0; li < leavesPts.length; li += clumpStep) {
      const pt = leavesPts[li]!;
      const cr = Math.max(0.04, base.canopyRadiusM * heightScale * 0.24 * Math.sqrt(ind.foliageShare));
      let nearestId = 'root';
      let nearestDist = Infinity;
      for (const j of rawJoints) {
        const d = Math.hypot(j.worldPosM[0] - pt[0], j.worldPosM[1] - pt[1], j.worldPosM[2] - pt[2]);
        if (d < nearestDist) {
          nearestDist = d;
          nearestId = j.id;
        }
      }
      const clumpKg = Math.max(1e-6, cr * cr * 0.45 * ind.foliageShare);
      const radiiM: Vec3 = [cr, cr, cr * 0.72];
      rawFlesh.push({
        id: `foliage_clump_${li}`,
        attachedJointId: nearestId,
        centerM: pt,
        radiiM,
        rawMass: clumpKg,
        densityKgM3: clumpKg / ((4 / 3) * Math.PI * radiiM[0] * radiiM[1] * radiiM[2]),
        role: 'foliage',
        cause: `photosynthetic crown foliage (season share ${ind.foliageShare.toFixed(2)})`,
      });
    }
  }

  const rawMassSum = rawFlesh.reduce((s, f) => s + f.rawMass, 0);
  const massNormFactor = rawMassSum > 0 ? totalMassKg / rawMassSum : 1;

  const flesh: FleshMass[] = [];
  let runningMassKg = 0;
  for (let i = 0; i < rawFlesh.length; i++) {
    const rf = rawFlesh[i]!;
    const exactPieceKg = i === rawFlesh.length - 1
      ? Math.max(1e-9, totalMassKg - runningMassKg)
      : rf.rawMass * massNormFactor;
    runningMassKg += exactPieceKg;
    flesh.push({
      id: rf.id,
      attachedJointId: rf.attachedJointId,
      centerM: rf.centerM,
      radiiM: rf.radiiM,
      massKg: exactPieceKg,
      densityKgM3: rf.densityKgM3,
      role: rf.role,
      cause: rf.cause,
    });
    const hostJoint = jointById.get(rf.attachedJointId) ?? rawJoints[0]!;
    hostJoint.massAccKg += exactPieceKg;
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  // source: Alexander 2003 Principles of Animal Locomotion vertebrate skeletal muscle peak isometric stress ~250 kPa
  const peakMuscleStressPa = kind === 'lith' ? 1.8e6 : 2.5e5;
  const maxMaterialStressPa = kind === 'lith' ? 7.0e6 : base.coatWord === 'chitin' ? 9.5e7 : kind === 'plant' ? 4.5e7 : 1.9e8;

  const joints: BodyJoint[] = rawJoints.map(rj => {
    const parentEntry = rj.parent ? jointById.get(rj.parent) : undefined;
    const restOffsetM: Vec3 = parentEntry ? sub3(rj.worldPosM, parentEntry.worldPosM) : rj.worldPosM;
    minX = Math.min(minX, rj.worldPosM[0] - rj.radiusM);
    maxX = Math.max(maxX, rj.worldPosM[0] + rj.radiusM);
    minY = Math.min(minY, rj.worldPosM[1] - rj.radiusM);
    maxY = Math.max(maxY, rj.worldPosM[1] + rj.radiusM);
    minZ = Math.min(minZ, rj.worldPosM[2] - rj.radiusM);
    maxZ = Math.max(maxZ, rj.worldPosM[2] + rj.radiusM);

    const muscleAreaM2 = Math.PI * rj.radiusM * rj.radiusM * 1.45 * ind.muscleConditionScale;
    const leverArmM = Math.max(0.004, 0.32 * rj.radiusM + 0.08 * rj.lengthM);
    const posturalFloorNm = totalMassKg * world.gravityMS2 * Math.max(0.02, rj.lengthM * 0.38);
    const strengthNm = Math.max(0.05, muscleAreaM2 * peakMuscleStressPa * leverArmM, posturalFloorNm * 0.65);

    const footSpec = rj.foot
      ? {
          soleRadiusM: rj.foot.soleRadiusM,
          printLengthM: rj.foot.printLengthM,
          grip: rj.foot.grip,
          pad: rj.foot.kind === 'pad',
        }
      : undefined;

    return {
      id: rj.id,
      parent: rj.parent,
      restOffsetM,
      restDir: rj.restDir,
      lengthM: rj.lengthM,
      radiusM: rj.radiusM,
      massKg: rj.massAccKg,
      limitsRad: {
        min: [
          Math.min(rj.limitsMinRad[0], rj.limitsMaxRad[0]),
          Math.min(rj.limitsMinRad[1], rj.limitsMaxRad[1]),
          Math.min(rj.limitsMinRad[2], rj.limitsMaxRad[2]),
        ],
        max: [
          Math.max(rj.limitsMinRad[0], rj.limitsMaxRad[0]),
          Math.max(rj.limitsMinRad[1], rj.limitsMaxRad[1]),
          Math.max(rj.limitsMinRad[2], rj.limitsMaxRad[2]),
        ],
      },
      ...(footSpec ? { foot: footSpec } : {}),
      strengthNm,
      maxStressPa: maxMaterialStressPa,
      cause: rj.cause,
    };
  });

  return { flesh, joints, minX, maxX, minY, maxY, minZ, maxZ };
}
