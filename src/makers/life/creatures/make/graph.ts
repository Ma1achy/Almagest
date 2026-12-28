import { cos, sin } from '../../../../core/math/det';
import type { Lines, Skeleton } from '../../../shared/skeleton/index';
import type { BaseBodyDesign, BasePartSpec } from '../growth/bases';
import type { BodyKind, BoneSegment, ChainRecord, FootOrgan, MaterialRecord, Vec3 } from '../growth/types';

export interface RawJointEntry {
  readonly id: string;
  readonly parent: string | null;
  worldPosM: Vec3;
  readonly restDir: Vec3;
  readonly lengthM: number;
  readonly radiusM: number;
  readonly limitsMinRad: Vec3;
  readonly limitsMaxRad: Vec3;
  readonly foot?: FootOrgan;
  readonly cause: string;
  massAccKg: number;
}

export const chainId = (role: string, key: string): string => (
  `${role}-${key}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-+$/, '')
);

export function directionFromAngles(pitchDeg: number, yawDeg: number, side: -1 | 0 | 1): Vec3 {
  const p = (pitchDeg * Math.PI) / 180;
  const y = ((side === -1 ? -yawDeg : yawDeg) * Math.PI) / 180;
  return [cos(p) * cos(y), cos(p) * sin(y), sin(p)];
}

export function sub3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function add3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function scale3(a: Vec3, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}

export function lerp3(a: Vec3, b: Vec3, t: number): Vec3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function norm3(a: Vec3): Vec3 {
  const l = Math.hypot(a[0], a[1], a[2]);
  return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : [1, 0, 0];
}

export function mapBaseRoleToBoneRole(role: BasePartSpec['role']): BoneSegment['role'] {
  if (role === 'ear' || role === 'feeler') return 'head';
  if (role === 'float') return 'trunk';
  return role;
}

export function buildSkeletonLevels(
  bones: readonly BoneSegment[],
  leavesPts: readonly Vec3[],
  crownM: Skeleton['crownM'],
): Skeleton {
  const maxLen = bones.reduce((m, b) => Math.max(m, b.lengthM), 0.1);
  const thresholds = [maxLen * 0.55, maxLen * 0.25, maxLen * 0.08, 0];
  const levels: Lines[] = thresholds.map(errM => {
    const kept = errM <= 0 ? bones : bones.filter(b => b.lengthM >= errM || b.parentBoneId === null);
    const active = kept.length > 0 ? kept : bones.slice(0, 1);
    const ends = new Float32Array(active.length * 6);
    const radiiM = new Float32Array(active.length);
    active.forEach((b, i) => {
      ends[6 * i] = b.startM[0];
      ends[6 * i + 1] = b.startM[1];
      ends[6 * i + 2] = b.startM[2];
      ends[6 * i + 3] = b.endM[0];
      ends[6 * i + 4] = b.endM[1];
      ends[6 * i + 5] = b.endM[2];
      radiiM[i] = 0.5 * (b.radiusStartM + b.radiusEndM);
    });
    return { errorM: errM, ends, radiiM };
  });

  const leaves = new Float32Array(leavesPts.length * 3);
  leavesPts.forEach((pt, i) => {
    leaves[3 * i] = pt[0];
    leaves[3 * i + 1] = pt[1];
    leaves[3 * i + 2] = pt[2];
  });
  return { levels, leaves, crownM };
}

export function materialForBody(base: BaseBodyDesign, kind: BodyKind): MaterialRecord {
  if (kind === 'plant') {
    // source: Niklas 1992 Plant Biomechanics green hardwood density ~640 kg/m^3, E ~ 9.5 GPa, damping ~0.08
    return { substance: 'wood', densityKgM3: base.densityKgM3, modulusPa: 9.5e9, dampingRatio: 0.08 };
  }
  if (kind === 'lith') {
    // source: lith.ts basalt-silicone composite density ~1800 kg/m^3, shear/elastic modulus ~1.8 GPa
    return { substance: 'silicone-stone', densityKgM3: base.densityKgM3, modulusPa: 1.8e9, dampingRatio: 0.35 };
  }
  if (base.coatWord === 'shell') {
    // source: Currey 2002 Bones & Aragonite Coral Skeleton density ~1950 kg/m^3, E ~ 35 GPa
    return { substance: 'aragonite', densityKgM3: base.densityKgM3, modulusPa: 3.5e10, dampingRatio: 0.05 };
  }
  if (base.coatWord === 'chitin') {
    // source: Vincent & Wegst 2004 Arthropod cuticle E ~ 4.5 GPa
    return { substance: 'chitin', densityKgM3: base.densityKgM3, modulusPa: 4.5e9, dampingRatio: 0.16 };
  }
  if (base.coatWord === 'jelly') {
    return { substance: 'mesoglea', densityKgM3: base.densityKgM3, modulusPa: 1.2e5, dampingRatio: 0.45 };
  }
  // source: Currey 2002 vertebrate bone-and-flesh composite whole-body density ~1030 kg/m^3, bone E ~ 17 GPa
  return { substance: 'flesh-and-bone', densityKgM3: base.densityKgM3, modulusPa: 1.7e10, dampingRatio: 0.22 };
}

// source: ours: legs whose feet stand this near one line across the body, in leg lengths, step as one row
const ONE_ROW = 0.15;

export function standInRows(chains: ChainRecord[], jointById: ReadonlyMap<string, RawJointEntry>): void {
  const at = (id: string): Vec3 => jointById.get(id)!.worldPosM;
  const single = chains.flatMap((chain, i) => (
    chain.role === 'leg' && chain.side === 0
      ? [{ i, chain, foot: at(chain.joints.at(-1)!), longM: Math.hypot(...sub3(at(chain.joints[0]!), at(chain.joints.at(-1)!))) }]
      : []
  ));
  if (single.length < 2) return;
  const paired = new Set(chains.flatMap(c => (c.role === 'leg' && c.side !== 0 ? [c.pair] : [])));
  const widest = Math.max(...single.map(l => Math.abs(l.foot[1])));
  let pair = -1;
  let rowX = Infinity;
  for (const { i, chain, foot, longM } of single.sort((a, b) => b.foot[0] - a.foot[0])) {
    if (rowX - foot[0] > ONE_ROW * longM) {
      rowX = foot[0];
      do pair++; while (paired.has(pair));
    }
    chains[i] = { ...chain, pair, side: Math.abs(foot[1]) > ONE_ROW * widest ? (foot[1] > 0 ? 1 : -1) : 0 };
  }
}
