import { clamp, datan2, vAdd, vCross, vDot, vLen, vScale, vSub, type Vec3 } from '../../../../makers/shared/motion/det';
import {
  AXIS_Y,
  IDENTITY_BASIS,
  basisAbout,
  basisApply,
  basisArc,
  basisBack,
  basisThen,
  vecUnitScale,
  type Basis3,
  type MutableVec3,
} from '../spring';

interface LimbTurn {
  readonly axis: MutableVec3;
  readonly angleRad: number;
}

// source: rosse_motion limb.rs Limb — N-joint resting-bend preserving bisection IK.
export class MultiLimb {
  readonly lengthsM: readonly number[];
  readonly restVecM: MutableVec3;
  readonly fullLengthM: number;
  private readonly firstDir: MutableVec3;
  private readonly turns: readonly LimbTurn[];

  constructor(restJointsM: readonly Vec3[], poleDir: Vec3) {
    const n = restJointsM.length - 1;
    const lengths: number[] = [];
    const dirs: MutableVec3[] = [];
    let full = 0;
    for (let i = 0; i < n; i++) {
      const span = vSub(restJointsM[i + 1]!, restJointsM[i]!);
      const len = vLen(span);
      lengths.push(len);
      full += len;
      dirs.push(vecUnitScale(span));
    }
    const turns: LimbTurn[] = [];
    let frame: Basis3 = IDENTITY_BASIS;
    for (let i = 1; i < n; i++) {
      const k = vCross(dirs[i - 1]!, dirs[i]!);
      const s = vLen(k);
      let ax: MutableVec3;
      let angleRad: number;
      if (s < 0.05) {
        const side = vCross(poleDir, dirs[i - 1]!);
        ax = vLen(side) > 1e-6 ? vScale(vecUnitScale(side), i % 2 === 1 ? 1 : -1) : [AXIS_Y[0], AXIS_Y[1], AXIS_Y[2]];
        angleRad = 0.05;
      } else {
        ax = vScale(k, 1 / s);
        angleRad = datan2(s, vDot(dirs[i - 1]!, dirs[i]!));
      }
      turns.push({ axis: basisBack(frame, ax), angleRad });
      frame = basisThen(basisAbout(ax, angleRad), frame);
    }
    this.lengthsM = lengths;
    this.fullLengthM = full;
    this.firstDir = dirs[0] ?? [0, 0, -1];
    this.turns = turns;
    this.restVecM = vSub(restJointsM[n]!, restJointsM[0]!);
  }

  private walk(foldScale: number, extraFoldRad: readonly number[], out: MutableVec3[]): void {
    out.length = 0;
    out.push([0, 0, 0]);
    let p: MutableVec3 = [0, 0, 0];
    let frame: Basis3 = IDENTITY_BASIS;
    let d: MutableVec3 = [this.firstDir[0], this.firstDir[1], this.firstDir[2]];
    p = vAdd(p, d, this.lengthsM[0]!);
    out.push(p);
    for (let i = 0; i < this.turns.length; i++) {
      const turn = this.turns[i]!;
      const w = basisApply(frame, turn.axis);
      const sign = turn.angleRad >= 0 ? 1 : -1;
      const b = clamp(foldScale * turn.angleRad + sign * (extraFoldRad[i] ?? 0), -2.75, 2.75);
      const r = basisAbout(w, b);
      d = basisApply(r, d);
      frame = basisThen(r, frame);
      p = vAdd(p, d, this.lengthsM[i + 1]!);
      out.push(p);
    }
  }

  reach(
    rootM: Vec3,
    endM: Vec3,
    axes: Basis3,
    extraFoldRad: readonly number[] = [],
  ): { readonly jointsM: MutableVec3[]; readonly shortfallM: number } {
    const to = basisBack(axes, vSub(endM, rootM));
    const want = vLen(to);
    const localJoints: MutableVec3[] = [];
    let top = 1e9;
    for (const turn of this.turns) {
      top = Math.min(top, 2.7 / Math.max(Math.abs(turn.angleRad), 1e-3));
    }
    top = Math.max(1, top);
    let lo = 0;
    let hi = top;
    this.walk(lo, extraFoldRad, localJoints);
    const far = vLen(localJoints[localJoints.length - 1]!);
    if (want >= far) {
      hi = 0;
    } else {
      for (let iter = 0; iter < 30; iter++) {
        const mid = 0.5 * (lo + hi);
        this.walk(mid, extraFoldRad, localJoints);
        if (vLen(localJoints[localJoints.length - 1]!) > want) lo = mid;
        else hi = mid;
      }
    }
    this.walk(hi, extraFoldRad, localJoints);
    const tip = localJoints[localJoints.length - 1]!;
    const shortfallM = Math.max(0, want - vLen(tip));
    const rot = basisArc(tip, to);
    const jointsM = localJoints.map(pt => vAdd(rootM, basisApply(axes, basisApply(rot, pt))));
    return { jointsM, shortfallM };
  }
}
