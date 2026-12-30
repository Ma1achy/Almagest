import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import {
  PI,
  TAU,
  dcos,
  dpow,
  dsin,
  mix,
  vAdd,
  vCross,
  vLen,
  vScale,
  vSub,
  vUnit,
} from '../../../../makers/shared/motion/det';
import type { FlierPose, FlierSpec } from '../../../simulate/motion/flier';
import {
  AXIS_X,
  AXIS_Y,
  AXIS_Z,
  basisApply,
  basisEuler,
  basisLook,
  basisThen,
  basisToQuat,
  vecMix,
  vecUnitScale,
  type MutableVec3,
} from '../../../simulate/motion/spring';
import { girdleFrame, type WalkerBuild, type WalkerFrame } from '../../../simulate/motion/walker';
import type { SkinnedMeshRecord, SkinnedVertex } from '../contract';

export interface WalkerMeshStyle {
  readonly coatTop: Vec3;
  readonly coatDark: Vec3;
  readonly coatBelly: Vec3;
  readonly rumpPatch?: Vec3;
  readonly hoofDown: Vec3;
  readonly hoofAir: Vec3;
  readonly clayMode?: boolean;
  readonly radialSides?: number;
  readonly roughness?: number;
}

export interface FlierMeshStyle {
  readonly bodyTop: Vec3;
  readonly bodyBelly: Vec3;
  readonly wingTip: Vec3;
  readonly beak: Vec3;
  readonly legs: Vec3;
  readonly roughness?: number;
}

interface RigidJointPair {
  readonly qNow: readonly [number, number, number, number];
  readonly tNow: readonly [number, number, number];
  readonly sNow: number;
  readonly qPrev: readonly [number, number, number, number];
  readonly tPrev: readonly [number, number, number];
  readonly sPrev: number;
}

function packJointPairs(pairs: readonly RigidJointPair[]): { readonly jointsNow: Float32Array; readonly jointsPrev: Float32Array } {
  const jointsNow = new Float32Array(Math.max(1, pairs.length) * 8);
  const jointsPrev = new Float32Array(Math.max(1, pairs.length) * 8);
  for (let i = 0; i < pairs.length; i++) {
    const p = pairs[i]!;
    const o = i * 8;
    jointsNow[o] = p.qNow[0]; jointsNow[o + 1] = p.qNow[1]; jointsNow[o + 2] = p.qNow[2]; jointsNow[o + 3] = p.qNow[3];
    jointsNow[o + 4] = p.tNow[0]; jointsNow[o + 5] = p.tNow[1]; jointsNow[o + 6] = p.tNow[2]; jointsNow[o + 7] = p.sNow;
    jointsPrev[o] = p.qPrev[0]; jointsPrev[o + 1] = p.qPrev[1]; jointsPrev[o + 2] = p.qPrev[2]; jointsPrev[o + 3] = p.qPrev[3];
    jointsPrev[o + 4] = p.tPrev[0]; jointsPrev[o + 5] = p.tPrev[1]; jointsPrev[o + 6] = p.tPrev[2]; jointsPrev[o + 7] = p.sPrev;
  }
  return { jointsNow, jointsPrev };
}

function safeUp(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  pref: readonly [number, number, number],
): readonly [number, number, number] {
  const d = vUnit(vSub(b, a), AXIS_X);
  const dot = Math.abs(d[0] * pref[0] + d[1] * pref[1] + d[2] * pref[2]);
  if (dot < 0.86) return pref;
  return Math.abs(d[2]) < 0.85 ? AXIS_Z : AXIS_X;
}

function segmentJointPair(
  aNow: readonly [number, number, number],
  bNow: readonly [number, number, number],
  aPrev: readonly [number, number, number],
  bPrev: readonly [number, number, number],
  upNow: readonly [number, number, number],
  upPrev: readonly [number, number, number],
): RigidJointPair {
  const refNow = safeUp(aNow, bNow, upNow);
  const refPrev = safeUp(aNow, bNow, upPrev);
  const bN = basisLook(vSub(bNow, aNow), refNow);
  const bP = basisLook(vSub(bPrev, aPrev), refPrev);
  return {
    qNow: basisToQuat(bN),
    tNow: aNow,
    sNow: 1,
    qPrev: basisToQuat(bP),
    tPrev: aPrev,
    sPrev: 1,
  };
}

function addLocalBoneCapsule(
  vertices: SkinnedVertex[],
  indices: number[],
  jointIdx: number,
  lenM: number,
  raM: number,
  rbM: number,
  sy: number,
  sz: number,
  topCol: Vec3,
  botCol: Vec3,
  sides: number,
  roughness: number,
  darkCol?: Vec3,
): void {
  const rows: readonly (readonly [x: number, rScale: number, nx: number])[] = [
    [-raM, 0.04, -1],
    [-raM * 0.72, 0.7, -0.7],
    [0, 1, 0],
    [0.5 * lenM, 1, 0],
    [lenM, 1, 0],
    [lenM + rbM * 0.72, 0.7, 0.7],
    [lenM + rbM, 0.04, 1],
  ];
  const base = vertices.length;
  for (let i = 0; i < rows.length; i++) {
    const [x, rs, nx] = rows[i]!;
    const r = (i < 3 ? raM : i === 3 ? 0.5 * (raM + rbM) : rbM) * rs;
    const radSin = Math.sqrt(Math.max(0.02, 1 - nx * nx));
    for (let s = 0; s < sides; s++) {
      const a = (TAU * s) / sides;
      const cs = dcos(a);
      const sn = dsin(a);
      const nrm = vUnit([nx, (cs * radSin) / Math.max(0.2, sy), (sn * radSin) / Math.max(0.2, sz)], AXIS_X);
      const upShare = Math.min(1, Math.max(0, 0.5 + 0.58 * nrm[2]));
      let alb: Vec3 = [
        mix(botCol[0], topCol[0], upShare),
        mix(botCol[1], topCol[1], upShare),
        mix(botCol[2], topCol[2], upShare),
      ];
      if (darkCol && nrm[2] > 0.55) {
        const d = Math.min(1, (nrm[2] - 0.55) / 0.45) * 0.5;
        alb = [mix(alb[0], darkCol[0], d), mix(alb[1], darkCol[1], d), mix(alb[2], darkCol[2], d)];
      }
      vertices.push({
        posM: [x, cs * r * sy, sn * r * sz],
        normal: nrm,
        joints: [jointIdx, 0, 0, 0],
        weights: [1, 0, 0, 0],
        albedo: alb,
        roughness,
      });
    }
  }
  for (let i = 0; i + 1 < rows.length; i++) {
    const r0 = base + i * sides;
    const r1 = base + (i + 1) * sides;
    for (let s = 0; s < sides; s++) {
      const sn = (s + 1) % sides;
      indices.push(r0 + s, r0 + sn, r1 + sn, r0 + s, r1 + sn, r1 + s);
    }
  }
}

function addLocalEllipsoid(
  vertices: SkinnedVertex[],
  indices: number[],
  jointIdx: number,
  centerM: Vec3,
  radiiM: Vec3,
  topCol: Vec3,
  botCol: Vec3,
  latSteps: number,
  lonSteps: number,
  roughness: number,
  rumpCol?: Vec3,
): void {
  const base = vertices.length;
  for (let i = 0; i <= latSteps; i++) {
    const t = (PI * i) / latSteps;
    const ct = dcos(t);
    const st = dsin(t);
    for (let j = 0; j <= lonSteps; j++) {
      const q = (TAU * j) / lonSteps;
      const dx = ct;
      const dy = st * dcos(q);
      const dz = st * dsin(q);
      const nrm = vUnit([dx / radiiM[0], dy / radiiM[1], dz / radiiM[2]], AXIS_Z);
      const upShare = Math.min(1, Math.max(0, 0.52 + 0.58 * nrm[2]));
      let alb: Vec3 = [
        mix(botCol[0], topCol[0], upShare),
        mix(botCol[1], topCol[1], upShare),
        mix(botCol[2], topCol[2], upShare),
      ];
      if (rumpCol && dx < -0.55 && dz < 0.35) {
        const share = Math.min(1, (-dx - 0.55) / 0.4);
        alb = [mix(alb[0], rumpCol[0], share), mix(alb[1], rumpCol[1], share), mix(alb[2], rumpCol[2], share)];
      }
      vertices.push({
        posM: [centerM[0] + dx * radiiM[0], centerM[1] + dy * radiiM[1], centerM[2] + dz * radiiM[2]],
        normal: nrm,
        joints: [jointIdx, 0, 0, 0],
        weights: [1, 0, 0, 0],
        albedo: alb,
        roughness,
      });
    }
  }
  const stride = lonSteps + 1;
  for (let i = 0; i < latSteps; i++) {
    for (let j = 0; j < lonSteps; j++) {
      const p = base + i * stride + j;
      indices.push(p, p + 1, p + stride + 1, p, p + stride + 1, p + stride);
    }
  }
}

function samplePolyline(pts: readonly MutableVec3[], u: number): readonly [pos: MutableVec3, dir: MutableVec3] {
  const n = pts.length - 1;
  const x = Math.min(n - 1e-6, Math.max(0, u * n));
  const i = Math.min(n - 1, Math.floor(x));
  const f = x - i;
  const p0 = pts[Math.max(0, i - 1)]!;
  const p1 = pts[i]!;
  const p2 = pts[i + 1]!;
  const p3 = pts[Math.min(n, i + 2)]!;
  const f2 = f * f;
  const f3 = f2 * f;
  const pos: MutableVec3 = [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * f + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * f2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * f3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * f + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * f2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * f3),
    0.5 * ((2 * p1[2]) + (-p0[2] + p2[2]) * f + (2 * p0[2] - 5 * p1[2] + 4 * p2[2] - p3[2]) * f2 + (-p0[2] + 3 * p1[2] - 3 * p2[2] + p3[2]) * f3),
  ];
  const tan: MutableVec3 = [
    0.5 * ((-p0[0] + p2[0]) + 2 * (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * f + 3 * (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * f2),
    0.5 * ((-p0[1] + p2[1]) + 2 * (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * f + 3 * (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * f2),
    0.5 * ((-p0[2] + p2[2]) + 2 * (2 * p0[2] - 5 * p1[2] + 4 * p2[2] - p3[2]) * f + 3 * (-p0[2] + 3 * p1[2] - 3 * p2[2] + p3[2]) * f2),
  ];
  return [pos, vecUnitScale(tan)];
}

// source: rosse_motion film/src/dolls.rs walker — articulated spine, MultiLimb legs, bisection grazing neck, head, eyes, flicking ears, LateChain tail.
export function buildWalkerSkinnedRecord(
  id: string,
  build: WalkerBuild,
  frameNow: WalkerFrame,
  framePrev: WalkerFrame,
  style: WalkerMeshStyle,
  emitterId: number,
): SkinnedMeshRecord {
  const vertices: SkinnedVertex[] = [];
  const indices: number[] = [];
  const joints: RigidJointPair[] = [];
  const sides = style.radialSides ?? 12;
  const rough = style.roughness ?? 0.78;
  const clay = !!style.clayMode;

  if (clay) {
    const spineSegs = 8;
    for (let i = 0; i < spineSegs; i++) {
      const s0 = -1.25 + (2.5 * i) / spineSegs;
      const s1 = -1.25 + (2.5 * (i + 1)) / spineSegs;
      const [pN, rN] = girdleFrame(frameNow.trunkM, frameNow.axes, frameNow.archRad, frameNow.bendRad, frameNow.halfM, s0);
      const [qN] = girdleFrame(frameNow.trunkM, frameNow.axes, frameNow.archRad, frameNow.bendRad, frameNow.halfM, s1);
      const [pP, rP] = girdleFrame(framePrev.trunkM, framePrev.axes, framePrev.archRad, framePrev.bendRad, framePrev.halfM, s0);
      const [qP] = girdleFrame(framePrev.trunkM, framePrev.axes, framePrev.archRad, framePrev.bendRad, framePrev.halfM, s1);
      const jIdx = joints.length;
      joints.push(segmentJointPair(pN, qN, pP, qP, rN[2], rP[2]));
      const breath = 1 + 0.03 * frameNow.breath * Math.max(0, 1 - Math.abs(s0));
      const r0 = build.wideM * Math.max(1 - 0.25 * Math.abs(s0 * 1.1) ** 3, 0.3) * breath;
      const r1 = build.wideM * Math.max(1 - 0.25 * Math.abs(s1 * 1.1) ** 3, 0.3) * breath;
      addLocalBoneCapsule(vertices, indices, jIdx, vLen(vSub(qN, pN)), r0, r1, 1, 1, style.coatTop, style.coatBelly, sides, rough);
    }
  } else {
    const rings = 18;
    const baseVert = vertices.length;
    for (let i = 0; i <= rings; i++) {
      const u = i / rings;
      const s = mix(-1.32, 1.32, u);
      const [pN, rN] = girdleFrame(frameNow.trunkM, frameNow.axes, frameNow.archRad, frameNow.bendRad, frameNow.halfM, s);
      const [pP, rP] = girdleFrame(framePrev.trunkM, framePrev.axes, framePrev.archRad, framePrev.bendRad, framePrev.halfM, s);
      const jIdx = joints.length;
      joints.push({ qNow: basisToQuat(rN), tNow: pN, sNow: 1, qPrev: basisToQuat(rP), tPrev: pP, sPrev: 1 });
      const endCap = Math.pow(Math.max(0.015, dsin(PI * Math.min(0.999, Math.max(0.001, u)))), 0.42);
      const croup = Math.exp(-(((u - 0.16) / 0.16) ** 2));
      const flank = Math.exp(-(((u - 0.46) / 0.16) ** 2));
      const chest = Math.exp(-(((u - 0.78) / 0.2) ** 2));
      const withers = Math.exp(-(((u - 0.74) / 0.13) ** 2));
      const breath = 1 + 0.03 * frameNow.breath * Math.max(0, 1 - Math.abs(s));
      const ry = build.wideM * (1.02 + 0.22 * croup + 0.18 * chest - 0.06 * flank) * endCap * breath;
      const rz = build.bellyM * (0.88 + 0.18 * chest - 0.09 * flank + 0.1 * croup) * endCap * breath;
      const zOff = -0.15 * build.bellyM * (0.65 + 0.4 * chest - 0.22 * flank) + 0.08 * build.bellyM * withers + 0.05 * build.bellyM * croup;
      const capNX = i === 0 ? -1 : i === rings ? 1 : 0;
      for (let k = 0; k < sides; k++) {
        const ang = (TAU * k) / sides;
        const cy = dcos(ang);
        const sz = dsin(ang);
        const nrm = capNX !== 0
          ? vUnit([capNX * 0.9, cy * 0.2, sz * 0.2], AXIS_X)
          : vUnit([0, cy / Math.max(0.02, ry), sz / Math.max(0.02, rz)], AXIS_Z);
        const upShare = Math.min(1, Math.max(0, 0.56 + 0.54 * sz));
        let alb: Vec3 = [
          mix(style.coatBelly[0], style.coatTop[0], upShare),
          mix(style.coatBelly[1], style.coatTop[1], upShare),
          mix(style.coatBelly[2], style.coatTop[2], upShare),
        ];
        if (sz > 0.62) {
          const d = ((sz - 0.62) / 0.38) * 0.38;
          alb = [mix(alb[0], style.coatDark[0], d), mix(alb[1], style.coatDark[1], d), mix(alb[2], style.coatDark[2], d)];
        }
        if (style.rumpPatch && u < 0.16 && sz < 0.4) {
          const rp = Math.min(1, (0.16 - u) / 0.11);
          alb = [mix(alb[0], style.rumpPatch[0], rp), mix(alb[1], style.rumpPatch[1], rp), mix(alb[2], style.rumpPatch[2], rp)];
        }
        vertices.push({
          posM: [0, cy * ry, zOff + sz * rz],
          normal: nrm,
          joints: [jIdx, 0, 0, 0],
          weights: [1, 0, 0, 0],
          albedo: alb,
          roughness: rough,
        });
      }
    }
    for (let i = 0; i < rings; i++) {
      const r0 = baseVert + i * sides;
      const r1 = baseVert + (i + 1) * sides;
      for (let k = 0; k < sides; k++) {
        const kn = (k + 1) % sides;
        indices.push(r0 + k, r0 + kn, r1 + kn, r0 + k, r1 + kn, r1 + k);
      }
    }
  }

  for (let li = 0; li < frameNow.legsM.length; li++) {
    const legN = frameNow.legsM[li]!;
    const legP = framePrev.legsM[li]!;
    const footN = frameNow.feet[li]!;
    const footP = framePrev.feet[li]!;
    const legH = Math.max(frameNow.trunkM[2] - footN.posM[2], 0.4 * build.bellyM);
    const baseR = 0.05 * legH + 0.01 * build.bellyM;
    const legTop: Vec3 = clay && li % 2 === 1 ? [style.coatTop[0] * 0.76, style.coatTop[1] * 0.76, style.coatTop[2] * 0.76] : style.coatTop;
    const legBot: Vec3 = clay && li % 2 === 1 ? [style.coatBelly[0] * 0.76, style.coatBelly[1] * 0.76, style.coatBelly[2] * 0.76] : style.coatBelly;
    const kCount = legN.length - 1;
    const isHind = li < 2;
    for (let q = 0; q < kCount; q++) {
      const t0 = q / kCount;
      const t1 = (q + 1) / kCount;
      const anchorLocal: Vec3 = [isHind ? -0.9 * build.halfM : 0.88 * build.halfM, 0, isHind ? 0.04 * build.bellyM : -0.02 * build.bellyM];
      const blendIn = isHind ? 0.28 : 0.16;
      const aN = !clay && q === 0 ? vecMix(legN[0]!, vAdd(frameNow.trunkM, basisApply(frameNow.axes, anchorLocal)), blendIn) : legN[q]!;
      const aP = !clay && q === 0 ? vecMix(legP[0]!, vAdd(framePrev.trunkM, basisApply(framePrev.axes, anchorLocal)), blendIn) : legP[q]!;
      const jIdx = joints.length;
      joints.push(segmentJointPair(aN, legN[q + 1]!, aP, legP[q + 1]!, frameNow.axes[0], framePrev.axes[0]));
      const r0 = clay
        ? baseR * mix(1.45, 0.56, t0)
        : baseR * (q === 0 ? (isHind ? 1.95 : 1.28) : q === 1 ? (isHind ? 1.08 : 0.96) : q === 2 ? (isHind ? 0.56 : 0.68) : 0.46);
      const r1 = clay
        ? baseR * mix(1.45, 0.56, t1)
        : baseR * (q === 0 ? (isHind ? 1.08 : 0.96) : q === 1 ? (isHind ? 0.58 : 0.7) : q === 2 ? (isHind ? 0.45 : 0.5) : 0.44);
      const sy = clay ? 0.86 : q === 0 ? (isHind ? 0.78 : 0.76) : q === 1 ? 0.84 : 0.92;
      const sz = clay ? 1.08 : q === 0 ? (isHind ? 1.3 : 1.04) : q === 1 ? 1.08 : 1.02;
      addLocalBoneCapsule(
        vertices, indices, jIdx, vLen(vSub(legN[q + 1]!, aN)), r0, r1, sy, sz,
        legTop, legBot, Math.max(8, sides - 2), rough,
      );
    }
    const fIdx = joints.length;
    joints.push({
      qNow: [0, 0, 0, 1],
      tNow: [footN.posM[0], footN.posM[1], footN.posM[2] + 0.34 * baseR],
      sNow: 1,
      qPrev: [0, 0, 0, 1],
      tPrev: [footP.posM[0], footP.posM[1], footP.posM[2] + 0.34 * baseR],
      sPrev: 1,
    });
    const hoofCol = footN.down ? style.hoofDown : style.hoofAir;
    addLocalEllipsoid(vertices, indices, fIdx, [0, 0, 0], [baseR * (clay ? 0.92 : 0.72), baseR * (clay ? 0.88 : 0.58), baseR * 0.56], hoofCol, hoofCol, 6, 10, 0.36);
  }

  if (clay) {
    for (let i = 0; i + 1 < frameNow.neckM.length; i++) {
      const nSegs = frameNow.neckM.length - 1;
      const jIdx = joints.length;
      joints.push(segmentJointPair(frameNow.neckM[i]!, frameNow.neckM[i + 1]!, framePrev.neckM[i]!, framePrev.neckM[i + 1]!, AXIS_Z, AXIS_Z));
      const r0 = build.wideM * mix(0.55, 0.35, i / nSegs);
      const r1 = build.wideM * mix(0.55, 0.35, (i + 1) / nSegs);
      addLocalBoneCapsule(vertices, indices, jIdx, vLen(vSub(frameNow.neckM[i + 1]!, frameNow.neckM[i]!)), r0, r1, 0.9, 1.05, style.coatTop, style.coatBelly, Math.max(8, sides - 2), rough);
    }
  } else if (frameNow.neckM.length >= 2) {
    const chestNow = vAdd(frameNow.trunkM, basisApply(frameNow.axes, [0.96 * build.halfM, 0, -0.02 * build.bellyM]));
    const chestPrev = vAdd(framePrev.trunkM, basisApply(framePrev.axes, [0.96 * build.halfM, 0, -0.02 * build.bellyM]));
    const skullNow = vAdd(frameNow.headM, basisApply(frameNow.face, [build.headM * 0.14, 0, -build.headM * 0.02]));
    const skullPrev = vAdd(framePrev.headM, basisApply(framePrev.face, [build.headM * 0.14, 0, -build.headM * 0.02]));
    const pathNow: MutableVec3[] = [chestNow, ...frameNow.neckM, skullNow];
    const pathPrev: MutableVec3[] = [chestPrev, ...framePrev.neckM, skullPrev];
    const neckRings = 12;
    const nSides = Math.max(10, sides);
    const nBase = vertices.length;
    const ptsN: MutableVec3[] = [];
    const ptsP: MutableVec3[] = [];
    for (let i = 0; i <= neckRings; i++) {
      const u = i / neckRings;
      ptsN.push(samplePolyline(pathNow, u)[0]);
      ptsP.push(samplePolyline(pathPrev, u)[0]);
    }
    for (let i = 0; i <= neckRings; i++) {
      const u = i / neckRings;
      const pN = ptsN[i]!;
      const pP = ptsP[i]!;
      const dN = vecUnitScale(vSub(ptsN[Math.min(neckRings, i + 1)]!, ptsN[Math.max(0, i - 1)]!));
      const dP = vecUnitScale(vSub(ptsP[Math.min(neckRings, i + 1)]!, ptsP[Math.max(0, i - 1)]!));
      const upN = vUnit(vCross(dN, frameNow.axes[1]), AXIS_Z);
      const upP = vUnit(vCross(dP, framePrev.axes[1]), AXIS_Z);
      const bN = basisLook(dN, upN);
      const bP = basisLook(dP, upP);
      const jIdx = joints.length;
      joints.push({ qNow: basisToQuat(bN), tNow: pN, sNow: 1, qPrev: basisToQuat(bP), tPrev: pP, sPrev: 1 });
      const ry = build.wideM * mix(0.8, 0.34, Math.pow(u, 0.75));
      const rz = build.wideM * mix(1.16, 0.42, Math.pow(u, 0.68));
      for (let k = 0; k < nSides; k++) {
        const ang = (TAU * k) / nSides;
        const cy = dcos(ang);
        const sz = dsin(ang);
        const nrm = vUnit([0, cy / Math.max(0.02, ry), sz / Math.max(0.02, rz)], AXIS_Z);
        const upShare = Math.min(1, Math.max(0, 0.56 + 0.5 * sz));
        let alb: Vec3 = [
          mix(style.coatBelly[0], style.coatTop[0], upShare),
          mix(style.coatBelly[1], style.coatTop[1], upShare),
          mix(style.coatBelly[2], style.coatTop[2], upShare),
        ];
        if (sz > 0.6) {
          const d = ((sz - 0.6) / 0.4) * 0.35;
          alb = [mix(alb[0], style.coatDark[0], d), mix(alb[1], style.coatDark[1], d), mix(alb[2], style.coatDark[2], d)];
        }
        vertices.push({
          posM: [0, cy * ry, sz * rz],
          normal: nrm,
          joints: [jIdx, 0, 0, 0],
          weights: [1, 0, 0, 0],
          albedo: alb,
          roughness: rough,
        });
      }
    }
    for (let i = 0; i < neckRings; i++) {
      const r0 = nBase + i * nSides;
      const r1 = nBase + (i + 1) * nSides;
      for (let k = 0; k < nSides; k++) {
        const kn = (k + 1) % nSides;
        indices.push(r0 + k, r0 + kn, r1 + kn, r0 + k, r1 + kn, r1 + k);
      }
    }
  }

  const headJointIdx = joints.length;
  joints.push({
    qNow: basisToQuat(frameNow.face),
    tNow: frameNow.headM,
    sNow: 1,
    qPrev: basisToQuat(framePrev.face),
    tPrev: framePrev.headM,
    sPrev: 1,
  });
  const hm = build.headM;
  if (clay) {
    addLocalEllipsoid(vertices, indices, headJointIdx, [hm * 0.4, 0, 0], [hm * 0.58, hm * 0.22, hm * 0.25], style.coatTop, style.coatBelly, 8, 12, rough);
  } else {
    addLocalEllipsoid(vertices, indices, headJointIdx, [hm * 0.2, 0, hm * 0.03], [hm * 0.34, hm * 0.22, hm * 0.23], style.coatTop, style.coatBelly, 8, 12, rough);
    addLocalEllipsoid(vertices, indices, headJointIdx, [hm * 0.56, 0, -hm * 0.03], [hm * 0.38, hm * 0.13, hm * 0.14], style.coatTop, style.coatBelly, 8, 12, rough);
    addLocalEllipsoid(vertices, indices, headJointIdx, [hm * 0.9, 0, -hm * 0.04], [hm * 0.09, hm * 0.09, hm * 0.085], style.hoofDown, style.hoofDown, 6, 8, 0.22);
  }
  for (const side of [1, -1]) {
    addLocalEllipsoid(
      vertices, indices, headJointIdx,
      [hm * 0.3, side * hm * 0.18, hm * 0.1],
      [hm * 0.052, hm * 0.03, hm * 0.052 * (1 - 0.88 * frameNow.lid)],
      [0.03, 0.03, 0.035], [0.02, 0.02, 0.025], 5, 8, 0.08,
    );
    const eNow = frameNow.ears[side > 0 ? 0 : 1];
    const ePrev = framePrev.ears[side > 0 ? 0 : 1];
    const earAnchorLocal: Vec3 = [hm * 0.01, side * hm * 0.15, hm * 0.18];
    const earDir = (e: number): MutableVec3 => vecUnitScale([-0.75 * e + 0.12, side * (0.72 - 0.28 * e), 0.66]);
    const aN = vAdd(frameNow.headM, basisApply(frameNow.face, earAnchorLocal));
    const bN = vAdd(aN, basisApply(frameNow.face, earDir(eNow)), hm * (clay ? 0.46 : 0.54));
    const aP = vAdd(framePrev.headM, basisApply(framePrev.face, earAnchorLocal));
    const bP = vAdd(aP, basisApply(framePrev.face, earDir(ePrev)), hm * (clay ? 0.46 : 0.54));
    const eIdx = joints.length;
    joints.push(segmentJointPair(aN, bN, aP, bP, frameNow.face[2], framePrev.face[2]));
    addLocalBoneCapsule(vertices, indices, eIdx, hm * (clay ? 0.46 : 0.54), hm * 0.058, hm * 0.016, 0.48, 1.38, style.coatDark, style.coatBelly, 6, rough);
  }

  if (frameNow.tailM.length >= 2) {
    const tailTopCol = style.coatDark;
    const tailBotCol = style.coatBelly;
    for (let i = 0; i + 1 < frameNow.tailM.length; i++) {
      const nT = frameNow.tailM.length - 1;
      const jIdx = joints.length;
      const aN = i === 0 && !clay ? vAdd(frameNow.tailM[0]!, basisApply(frameNow.axes, [0.06 * build.halfM, 0, -0.02 * build.bellyM])) : frameNow.tailM[i]!;
      const aP = i === 0 && !clay ? vAdd(framePrev.tailM[0]!, basisApply(framePrev.axes, [0.06 * build.halfM, 0, -0.02 * build.bellyM])) : framePrev.tailM[i]!;
      joints.push(segmentJointPair(aN, frameNow.tailM[i + 1]!, aP, framePrev.tailM[i + 1]!, frameNow.axes[0], framePrev.axes[0]));
      const r0 = build.wideM * mix(0.24, 0.08, i / nT);
      const r1 = build.wideM * mix(0.24, 0.08, (i + 1) / nT);
      addLocalBoneCapsule(vertices, indices, jIdx, vLen(vSub(frameNow.tailM[i + 1]!, aN)), r0, r1, 0.85, 1.0, tailTopCol, tailBotCol, 6, rough);
    }
  }

  const { jointsNow, jointsPrev } = packJointPairs(joints);
  return { id, vertices, indices, jointsNow, jointsPrev, emitterId };
}

function wingSectionPoint(
  spec: FlierSpec,
  pose: FlierPose,
  wingIdx: 0 | 1,
  side: number,
  u: number,
  v: number,
): MutableVec3 {
  const l = 0.42 * spec.spanM * (spec.massKg > 1 ? 0.9 : 0.8);
  const hb = 0.5 * spec.spanM;
  const chord = spec.areaM2 / spec.spanM;
  const w = pose.wing[wingIdx];
  const root: MutableVec3 = [0.12 * l, side * 0.09 * l, 0.06 * l];
  const op = w.open;
  const arm = 0.45 * hb;
  const hand = 0.55 * hb;
  const ua = Math.min(u / 0.45, 1);
  const uh = Math.max((u - 0.45) / 0.55, 0);
  const sw0 = mix(1.35, -0.12, op);
  const sw1 = mix(2.9, w.sweepRad, op) + w.sweepRad * 0.5;
  const d0: MutableVec3 = [-dsin(sw0), side * dcos(sw0) * dcos(w.upRad), dsin(w.upRad) * mix(0.1, 1, op)];
  const e = w.upRad + w.handRad + 0.5 * w.bend;
  const lift = 2.2 * w.bend * uh * uh;
  const d1: MutableVec3 = [-dsin(sw1), side * dcos(sw1) * dcos(e + lift), dsin(e + lift) * mix(0.1, 1, op)];
  const p = vAdd(vAdd(root, d0, arm * ua), d1, hand * uh);
  const up = u < 0.45 ? w.upRad : e + lift;
  const ch = chord * 1.25 * (1 - 0.75 * dpow(Math.max(u - 0.35, 0) / 0.65, 1.6)) * mix(0.55, 1, op);
  const tw = -w.twistRad * (0.4 + 0.6 * u);
  const n: MutableVec3 = [0, -side * dsin(up), dcos(up)];
  const chordVec: MutableVec3 = [-dcos(tw) + n[0] * dsin(tw), n[1] * dsin(tw), n[2] * dsin(tw)];
  const local = vAdd(vAdd(p, chordVec, ch * (v - 0.2)), n, ch * w.belly * 4 * v * (1 - v));
  return vAdd(pose.posM, basisApply(pose.axes, local));
}

// source: rosse_motion film/src/dolls.rs bird — articulated folded/cambered/swept two-part wing sheets, fanned tail, crouched/tucked legs.
export function buildFlierSkinnedRecord(
  id: string,
  spec: FlierSpec,
  poseNow: FlierPose,
  posePrev: FlierPose,
  style: FlierMeshStyle,
  emitterId: number,
): SkinnedMeshRecord {
  const vertices: SkinnedVertex[] = [];
  const indices: number[] = [];
  const joints: RigidJointPair[] = [];
  const rough = style.roughness ?? 0.64;
  const l = 0.42 * spec.spanM * (spec.massKg > 1 ? 0.9 : 0.8);

  const bodyIdx = joints.length;
  joints.push({
    qNow: basisToQuat(poseNow.axes),
    tNow: poseNow.posM,
    sNow: 1,
    qPrev: basisToQuat(posePrev.axes),
    tPrev: posePrev.posM,
    sPrev: 1,
  });
  addLocalEllipsoid(vertices, indices, bodyIdx, [0, 0, 0], [0.3 * l, 0.115 * l, 0.115 * l], style.bodyTop, style.bodyBelly, 10, 14, rough);

  const headWorldBasisNow = basisThen(poseNow.axes, poseNow.head);
  const headWorldBasisPrev = basisThen(posePrev.axes, posePrev.head);
  const nkNow = vAdd(poseNow.posM, basisApply(poseNow.axes, [0.26 * l, 0, 0.05 * l]));
  const nkPrev = vAdd(posePrev.posM, basisApply(posePrev.axes, [0.26 * l, 0, 0.05 * l]));
  const headIdx = joints.length;
  joints.push({
    qNow: basisToQuat(headWorldBasisNow),
    tNow: nkNow,
    sNow: 1,
    qPrev: basisToQuat(headWorldBasisPrev),
    tPrev: nkPrev,
    sPrev: 1,
  });
  const hdOff: Vec3 = [0.14 * l, 0, 0.07 * l];
  addLocalEllipsoid(vertices, indices, headIdx, [0.07 * l, 0, 0.035 * l], [0.095 * l, 0.068 * l, 0.068 * l], style.bodyTop, style.bodyBelly, 8, 10, rough);
  addLocalEllipsoid(vertices, indices, headIdx, hdOff, [0.072 * l, 0.056 * l, 0.056 * l], style.bodyTop, style.bodyBelly, 8, 10, rough);
  addLocalEllipsoid(vertices, indices, headIdx, [hdOff[0] + 0.08 * l, 0, hdOff[2] - 0.008 * l], [0.072 * l, 0.022 * l, 0.022 * l], style.beak, style.beak, 6, 8, 0.35);

  const nu = 12;
  const nv = 4;
  for (const [wi, side] of [[0, 1], [1, -1]] as const) {
    const stripJointBase = joints.length;
    for (let i = 0; i <= nu; i++) {
      const u = i / nu;
      const leN = wingSectionPoint(spec, poseNow, wi, side, u, 0);
      const teN = wingSectionPoint(spec, poseNow, wi, side, u, 1);
      const leP = wingSectionPoint(spec, posePrev, wi, side, u, 0);
      const teP = wingSectionPoint(spec, posePrev, wi, side, u, 1);
      const nextU = Math.min(1, u + 1 / nu);
      const prevU = Math.max(0, u - 1 / nu);
      const spanN = vSub(wingSectionPoint(spec, poseNow, wi, side, nextU, 0.3), wingSectionPoint(spec, poseNow, wi, side, prevU, 0.3));
      const spanP = vSub(wingSectionPoint(spec, posePrev, wi, side, nextU, 0.3), wingSectionPoint(spec, posePrev, wi, side, prevU, 0.3));
      const chordN = vSub(teN, leN);
      const chordP = vSub(teP, leP);
      const upN = vScale(vCross(chordN, spanN), side);
      const upP = vScale(vCross(chordP, spanP), side);
      joints.push(segmentJointPair(leN, teN, leP, teP, upN, upP));
    }
    const baseVert = vertices.length;
    for (let i = 0; i <= nu; i++) {
      const u = i / nu;
      const leN = wingSectionPoint(spec, poseNow, wi, side, u, 0);
      const teN = wingSectionPoint(spec, poseNow, wi, side, u, 1);
      const chordLen = Math.max(0.01, vLen(vSub(teN, leN)));
      const colTop: Vec3 = [
        mix(style.bodyTop[0], style.wingTip[0], u * u),
        mix(style.bodyTop[1], style.wingTip[1], u * u),
        mix(style.bodyTop[2], style.wingTip[2], u * u),
      ];
      const jIdx = stripJointBase + i;
      for (let j = 0; j <= nv; j++) {
        const v = j / nv;
        const camber = 0.045 * chordLen * 4 * v * (1 - v);
        vertices.push({
          posM: [v * chordLen, 0, camber],
          normal: [0, 0, 1],
          joints: [jIdx, 0, 0, 0],
          weights: [1, 0, 0, 0],
          albedo: colTop,
          roughness: rough,
        });
      }
    }
    const stride = nv + 1;
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const k = baseVert + i * stride + j;
        indices.push(k, k + stride, k + stride + 1, k, k + stride + 1, k + 1);
        indices.push(k, k + stride + 1, k + stride, k, k + 1, k + stride + 1);
      }
    }
  }

  const tailFanN = 0.1 + 0.42 * poseNow.fan;
  const tailBase = vertices.length;
  for (let i = 0; i <= 3; i++) {
    const u = i / 3;
    for (let j = 0; j <= 6; j++) {
      const v = j / 6;
      const g = tailFanN * (2 * v - 1);
      vertices.push({
        posM: [-0.26 * l - 0.24 * l * u * dcos(g), 0.24 * l * u * dsin(g), 0.02 * l + 0.24 * l * u * poseNow.tailRad],
        normal: [0, 0, 1],
        joints: [bodyIdx, 0, 0, 0],
        weights: [1, 0, 0, 0],
        albedo: style.wingTip,
        roughness: rough,
      });
    }
  }
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 6; j++) {
      const k = tailBase + i * 7 + j;
      indices.push(k, k + 7, k + 8, k, k + 8, k + 1);
      indices.push(k, k + 8, k + 7, k, k + 1, k + 8);
    }
  }

  if (poseNow.tuck < 0.95) {
    const legPts = (pose: FlierPose, side: number): readonly [MutableVec3, MutableVec3, MutableVec3, MutableVec3] => {
      const hip = vAdd(pose.posM, basisApply(pose.axes, [0, side * 0.06 * l, -0.06 * l]));
      const yaw = Math.atan2(pose.axes[0][1], pose.axes[0][0]);
      const down = basisEuler(yaw, 0, 0);
      const foot0 = vSub(vAdd(pose.posM, basisApply(down, [0.05 * l, side * 0.06 * l, 0])), vScale(AXIS_Z, spec.legM * (1 - pose.crouch * 0.55 * (pose.down ? 1 : 0))));
      let foot = vecMix(foot0, vAdd(pose.posM, basisApply(pose.axes, [-0.25 * l, side * 0.04 * l, -0.09 * l])), pose.tuck);
      foot = vAdd(foot, basisApply(down, [0.5 * spec.legM * pose.reach * (pose.down ? 0 : 1), 0, 0]));
      const d = vSub(foot, hip);
      const full = 1.15 * spec.legM;
      const bow = Math.sqrt(Math.max(0.25 * (full * full - (d[0] * d[0] + d[1] * d[1] + d[2] * d[2])), 0)) * 0.6;
      const knee = vAdd(vAdd(hip, d, 0.5), basisApply(down, [-bow, 0, 0]));
      const toe = vAdd(foot, basisApply(down, [0.07 * l, 0, 0]));
      return [hip, knee, foot, toe];
    };
    for (const side of [1, -1]) {
      const [hN, kN, fN, tN] = legPts(poseNow, side);
      const [hP, kP, fP, tP] = legPts(posePrev, side);
      const segs: readonly [MutableVec3, MutableVec3, MutableVec3, MutableVec3, number, number][] = [
        [hN, kN, hP, kP, 0.022 * l, 0.015 * l],
        [kN, fN, kP, fP, 0.015 * l, 0.01 * l],
        [fN, tN, fP, tP, 0.01 * l, 0.006 * l],
      ];
      for (const [aN, bN, aP, bP, r0, r1] of segs) {
        const jIdx = joints.length;
        joints.push(segmentJointPair(aN, bN, aP, bP, AXIS_Y, AXIS_Y));
        addLocalBoneCapsule(vertices, indices, jIdx, vLen(vSub(bN, aN)), r0, r1, 1, 1, style.legs, style.legs, 6, 0.65);
      }
    }
  }

  const { jointsNow, jointsPrev } = packJointPairs(joints);
  return { id, vertices, indices, jointsNow, jointsPrev, emitterId };
}
