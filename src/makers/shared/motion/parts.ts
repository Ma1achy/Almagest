import { densityOf } from '../../../core/physics/matter/substances/face';
import type { ChainRecord, JointLimitsRad, JointRecord, MaterialRecord } from './record';

// source: Wainwright et al. 1976, Mechanical Design in Organisms; Ashby 2011, Materials Selection in Mechanical Design.
export const MATERIALS: Readonly<Record<string, MaterialRecord>> = {
  vertebrate: { substance: 'flesh-and-bone', densityKgM3: densityOf('animal tissue'), modulusPa: 1.2e10, dampingRatio: 0.22 },
  arthropod: { substance: 'chitin', densityKgM3: densityOf('arthropod cuticle'), modulusPa: 6.0e9, dampingRatio: 0.28 },
  wood: { substance: 'green-wood', densityKgM3: densityOf('green wood'), modulusPa: 9.5e9, dampingRatio: 0.09 },
  hemp: { substance: 'braided-fibre', densityKgM3: densityOf('hemp fibre'), modulusPa: 1.5e9, dampingRatio: 0.14 },
  alloy: { substance: 'aluminium-truss', densityKgM3: densityOf('aluminium'), modulusPa: 6.9e10, dampingRatio: 0.06 },
  steel: { substance: 'structural-steel', densityKgM3: densityOf('steel'), modulusPa: 2.0e11, dampingRatio: 0.04 },
};

export const ballLimits = (rx: number, ry: number, rz: number): JointLimitsRad => ({
  min: [-rx, -ry, -rz],
  max: [rx, ry, rz],
});

export const hingePitch = (minRad: number, maxRad: number): JointLimitsRad => ({
  min: [-0.08, minRad, -0.08],
  max: [0.08, maxRad, 0.08],
});

export const fixedJointLimits: JointLimitsRad = { min: [0, 0, 0], max: [0, 0, 0] };

export function makeLegPair(
  pair: number,
  xM: number,
  yAbsM: number,
  hipZM: number,
  thighM: number,
  shinM: number,
  footM: number,
  radiusM: number,
  canGallop = false,
): { joints: JointRecord[]; chains: ChainRecord[] } {
  const joints: JointRecord[] = [];
  const chains: ChainRecord[] = [];
  for (const side of [1, -1] as const) {
    const tag = `${pair}.${side > 0 ? 'l' : 'r'}`;
    const hipId = `hip.${tag}`;
    const kneeId = `knee.${tag}`;
    const ankleId = `ankle.${tag}`;
    const footId = `foot.${tag}`;
    const poleX = footM > 0 && pair === 0 ? -1 : 1;
    const kneeLimits = poleX >= 0 ? hingePitch(-0.05, 2.35) : hingePitch(-2.35, 0.05);
    joints.push(
      {
        id: hipId,
        parent: 'root',
        restOffsetM: [xM, side * yAbsM, hipZM],
        restDir: [0.06 * poleX, 0, -1],
        lengthM: thighM,
        radiusM,
        limitsRad: ballLimits(0.85, 1.55, 0.75),
      },
      {
        id: kneeId,
        parent: hipId,
        restOffsetM: [0.05 * poleX * thighM, 0, -0.998 * thighM],
        restDir: [-0.08 * poleX, 0, -1],
        lengthM: shinM,
        radiusM: 0.78 * radiusM,
        limitsRad: kneeLimits,
      },
    );
    const footJoint = (parent: string, restOffsetM: [number, number, number]): JointRecord => ({
      id: footId,
      parent,
      restOffsetM,
      lengthM: 0.04,
      radiusM: 0.7 * radiusM,
      limitsRad: ballLimits(0.45, 0.75, 0.35),
      foot: { soleRadiusM: 0.6 * radiusM, printLengthM: 2.2 * radiusM, grip: 0.85 },
    });
    if (footM > 0) {
      joints.push(
        {
          id: ankleId,
          parent: kneeId,
          restOffsetM: [-0.06 * poleX * shinM, 0, -0.998 * shinM],
          restDir: [0.2 * poleX, 0, -1],
          lengthM: footM,
          radiusM: 0.62 * radiusM,
          limitsRad: ballLimits(0.65, 1.55, 0.55),
        },
        footJoint(ankleId, [0.05 * poleX * footM, 0, -0.998 * footM]),
      );
      chains.push({
        id: `leg.${tag}`,
        role: 'leg',
        joints: [hipId, kneeId, ankleId, footId],
        side,
        pair,
        poleDir: [poleX, 0.1 * side, 0],
        canGallop,
      });
    } else {
      joints.push(footJoint(kneeId, [-0.05 * shinM, 0, -0.998 * shinM]));
      chains.push({
        id: `leg.${tag}`,
        role: 'leg',
        joints: [hipId, kneeId, footId],
        side,
        pair,
        poleDir: [1, 0.15 * side, 0],
        canGallop,
      });
    }
  }
  return { joints, chains };
}
