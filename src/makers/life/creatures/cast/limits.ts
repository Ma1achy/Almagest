import { cross, dot, len, scale, unit, type Vector3 } from '../../../../core/math/vec';
import type { Vec3 } from '../growth/types';
import type { TextBone } from './bones';

const RAD = Math.PI / 180, STRAIGHT = 0.05;

// source: src/makers/life/fauna/cast/rust/body/src/bones.rs, Fr::turned: a bone's three ranges are bend towards its front, splay outwards and twist along itself
export function limitsOf(bone: TextBone, before: TextBone | undefined): [Vec3, Vec3] {
  const along: Vector3 = [...bone.along], front: Vector3 = [...bone.front], bent = before ? cross([...before.along], along) : [0, 0, 0] as Vector3;
  const hinge = len(bent) > STRAIGHT ? unit(bent) : unit(cross(along, front)), towards = dot(cross(hinge, along), front) > 0;
  const hand = dot(cross(along, front), [...bone.out]) > 0 ? 1 : -1;
  const least: [number, number, number] = [0, 0, 0], most: [number, number, number] = [0, 0, 0], free = new Set([0, 1, 2]);
  for (const [own, axis] of [[0, scale(hinge, towards ? 1 : -1)], [2, scale(along, hand)], [1, scale(front, -hand)]] as const) {
    const main = [...free].reduce((best, k) => Math.abs(axis[k]!) > Math.abs(axis[best]!) ? k : best), [lo, hi] = [bone.minDeg[own]! * RAD, bone.maxDeg[own]! * RAD];
    free.delete(main);
    [least[main], most[main]] = axis[main]! >= 0 ? [lo, hi] : [-hi, -lo];
  }
  return [least, most];
}

// source: the ranges written in green-lizard.body for a limb held sideways and, both ways of a knee and an elbow taken together, in brachiosaurus.body for a limb held upright
const HELD_ASIDE = [[-90, 90, -90, 90, -90, 90], [-120, 60, -8, 8, -8, 8], [-90, 90, -90, 90, -90, 90]] as const;
const HELD_UPRIGHT = [[-45, 45, -10, 16, -8, 8], [-60, 70, -3, 3, -4, 4], [-60, 50, -3, 3, -3, 3]] as const;
const ASIDE_SINE = 0.35;

export function rangedLeg(bones: readonly TextBone[]): readonly TextBone[] {
  const [first] = bones, usual = first && Math.abs(first.along[1]) > ASIDE_SINE ? HELD_ASIDE : HELD_UPRIGHT;
  return bones.map((bone, i) => {
    if (bone.ranged) return bone;
    const [bendLo, bendHi, asideLo, asideHi, twistLo, twistHi] = usual[Math.min(i, usual.length - 1)]!;
    return { ...bone, minDeg: [bendLo, asideLo, twistLo], maxDeg: [bendHi, asideHi, twistHi] };
  });
}

export function limitsOver(bones: readonly TextBone[], before: TextBone | undefined): [Vec3, Vec3] {
  const all = bones.map((bone, i) => limitsOf(bone, bones[i - 1] ?? before)), sum = (side: 0 | 1) => all.reduce<Vec3>((total, { [side]: limit }) => [total[0] + limit[0], total[1] + limit[1], total[2] + limit[2]], [0, 0, 0]);
  return [sum(0), sum(1)];
}
