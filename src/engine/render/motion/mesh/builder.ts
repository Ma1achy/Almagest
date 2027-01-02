import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import {
  PI,
  TAU,
  chance01,
  dcos,
  dsin,
  mix,
  vAdd,
  vCross,
  vDot,
  vLen,
  vScale,
  vSub,
  vUnit,
} from '../../../../makers/shared/motion/det';
import type { CompiledBody } from '../../../../makers/shared/motion/record';
import type { BellState } from '../../../simulate/motion/crowd';
import { sampleTrackAt, type TrackSpline } from '../../../simulate/motion/coupled';
import { grassBladeLean, stemArcPoint, type WindWaveField } from '../../../simulate/motion/plant';
import type { PieceMeshTemplate, SkinnedVertex, StaticSurfaceRecord, SurfacePattern } from '../contract';

export interface BodyPalette {
  readonly primary: Vec3;
  readonly secondary?: Vec3;
  readonly belly?: Vec3;
  readonly extremity?: Vec3;
  readonly footByJoint?: Readonly<Record<string, Vec3>>;
  readonly foliage?: Vec3;
  readonly radialSides?: number;
  readonly lengthRings?: number;
  readonly foliageClusters?: number;
  readonly carriageCoach?: boolean;
  readonly leadCoach?: boolean;
  readonly emissiveScale?: number;
  readonly roughness?: number;
}

export interface BuiltSkinnedGeometry {
  readonly vertices: readonly SkinnedVertex[];
  readonly indices: readonly number[];
}

function orthonormalBasis(axis: Vec3): [Vec3, Vec3, Vec3] {
  const z = vUnit(axis, [0, 0, 1]);
  const ref: Vec3 = Math.abs(z[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const x = vUnit(vCross(ref, z), [1, 0, 0]);
  const y = vUnit(vCross(z, x), [0, 1, 0]);
  return [x, y, z];
}

function addSculptedCapsule(
  vertices: SkinnedVertex[],
  indices: number[],
  startM: Vec3,
  endM: Vec3,
  rStartM: number,
  rEndM: number,
  scaleX: number,
  scaleY: number,
  jointA: number,
  jointB: number,
  albedoTop: Vec3,
  albedoBottom: Vec3,
  sides: number,
  bodyRings: number,
  profile?: (u: number) => readonly [radScale: number, sxScale: number, syScale: number, upShiftM: number],
  rumpPatch?: Vec3,
  emissiveScale = 0,
  roughness?: number,
  dorsalDark?: Vec3,
): void {
  const span = vSub(endM, startM);
  const len = Math.max(1e-4, vLen(span));
  const [ax, ay, az] = orthonormalBasis(span);
  const upDir: Vec3 = Math.abs(vDot(ay, [0, 0, 1])) >= Math.abs(vDot(ax, [0, 0, 1])) ? ay : ax;
  const baseVert = vertices.length;

  const capSteps = bodyRings <= 3 ? 1 : 3;
  const totalRings = capSteps * 2 + bodyRings;

  for (let r = 0; r <= totalRings; r++) {
    let alongM: number;
    let rad: number;
    let sx = scaleX;
    let sy = scaleY;
    let upShift = 0;
    let capNormalZ = 0;
    let uBody = 0;

    if (r < capSteps) {
      const ang = (0.5 * PI * r) / capSteps;
      const p0 = profile ? profile(0) : [1, 1, 1, 0] as const;
      alongM = -rStartM * p0[0] * dcos(ang);
      rad = Math.max(1e-4, rStartM * p0[0] * dsin(ang));
      sx = scaleX * p0[1];
      sy = scaleY * p0[2];
      upShift = p0[3];
      capNormalZ = -dcos(ang);
      uBody = 0;
    } else if (r > capSteps + bodyRings) {
      const k = r - (capSteps + bodyRings);
      const ang = (0.5 * PI * (capSteps - k)) / capSteps;
      const p1 = profile ? profile(1) : [1, 1, 1, 0] as const;
      alongM = len + rEndM * p1[0] * dcos(ang);
      rad = Math.max(1e-4, rEndM * p1[0] * dsin(ang));
      sx = scaleX * p1[1];
      sy = scaleY * p1[2];
      upShift = p1[3];
      capNormalZ = dcos(ang);
      uBody = 1;
    } else {
      uBody = (r - capSteps) / Math.max(1, bodyRings);
      alongM = uBody * len;
      const p = profile ? profile(uBody) : [1 + 0.06 * dsin(PI * uBody), 1, 1, 0] as const;
      rad = Math.max(1e-4, mix(rStartM, rEndM, uBody) * p[0]);
      sx = scaleX * p[1];
      sy = scaleY * p[2];
      upShift = p[3];
      capNormalZ = 0;
    }

    const wB = jointA === jointB ? 0 : Math.min(1, Math.max(0, 1 - 2.6 * uBody));
    const wA = 1 - wB;
    const center = vAdd(vAdd(startM, az, alongM), upDir, upShift);
    const sinCap = Math.sqrt(Math.max(0.02, 1 - capNormalZ * capNormalZ));

    for (let s = 0; s < sides; s++) {
      const ang = (TAU * s) / sides;
      const cs = dcos(ang), sn = dsin(ang);
      const radial = vAdd(vScale(ax, cs * rad * sx), ay, sn * rad * sy);
      const posM = vAdd(center, radial);
      const nrm = vUnit(
        vAdd(
          vAdd(vScale(ax, (cs * sinCap) / Math.max(0.2, sx)), ay, (sn * sinCap) / Math.max(0.2, sy)),
          az,
          capNormalZ,
        ),
        az,
      );
      const upShare = Math.min(1, Math.max(0, 0.52 + 0.62 * nrm[2]));
      let alb: Vec3 = [
        mix(albedoBottom[0], albedoTop[0], upShare),
        mix(albedoBottom[1], albedoTop[1], upShare),
        mix(albedoBottom[2], albedoTop[2], upShare),
      ];
      if (dorsalDark && nrm[2] > 0.55) {
        const dShare = Math.min(1, (nrm[2] - 0.55) / 0.45) * 0.55;
        alb = [mix(alb[0], dorsalDark[0], dShare), mix(alb[1], dorsalDark[1], dShare), mix(alb[2], dorsalDark[2], dShare)];
      }
      if (rumpPatch && uBody < 0.09 && nrm[2] < 0.35) {
        const patch = Math.max(0, 1 - uBody / 0.09) * Math.max(0, -nrm[0] * 0.75 + 0.45);
        alb = [mix(alb[0], rumpPatch[0], patch), mix(alb[1], rumpPatch[1], patch), mix(alb[2], rumpPatch[2], patch)];
      }
      vertices.push({
        posM,
        normal: nrm,
        joints: [jointA, jointB, 0, 0],
        weights: [wA, wB, 0, 0],
        albedo: alb,
        emissiveScale,
        ...(roughness !== undefined ? { roughness } : {}),
      });
    }
  }

  for (let r = 0; r < totalRings; r++) {
    const row0 = baseVert + r * sides;
    const row1 = baseVert + (r + 1) * sides;
    for (let s = 0; s < sides; s++) {
      const sn = (s + 1) % sides;
      indices.push(row0 + s, row0 + sn, row1 + sn);
      indices.push(row0 + s, row1 + sn, row1 + s);
    }
  }
}

function addWheelDisc(
  vertices: SkinnedVertex[],
  indices: number[],
  centerM: Vec3,
  axis: Vec3,
  radiusM: number,
  widthM: number,
  jointIdx: number,
  rimAlbedo: Vec3,
  hubAlbedo: Vec3,
  sides: number,
): void {
  const [ax, ay, az] = orthonormalBasis(axis);
  const halfW = 0.5 * widthM;
  const base = vertices.length;
  for (const sideSign of [-1, 1] as const) {
    const cPos = vAdd(centerM, az, sideSign * halfW);
    for (let s = 0; s < sides; s++) {
      const ang = (TAU * s) / sides;
      const radial = vAdd(vScale(ax, dcos(ang)), ay, dsin(ang));
      const posM = vAdd(cPos, radial, radiusM);
      const spoke = s % 2 === 0 ? 0.72 : 1.12;
      vertices.push({
        posM,
        normal: vUnit(vAdd(radial, az, 0.22 * sideSign), radial),
        joints: [jointIdx, 0, 0, 0],
        weights: [1, 0, 0, 0],
        albedo: [rimAlbedo[0] * spoke, rimAlbedo[1] * spoke, rimAlbedo[2] * spoke],
        roughness: 0.24,
      });
    }
  }
  const hubLeft = vertices.length;
  vertices.push({ posM: vAdd(centerM, az, -halfW), normal: vScale(az, -1), joints: [jointIdx, 0, 0, 0], weights: [1, 0, 0, 0], albedo: hubAlbedo, roughness: 0.3 });
  const hubRight = vertices.length;
  vertices.push({ posM: vAdd(centerM, az, halfW), normal: az, joints: [jointIdx, 0, 0, 0], weights: [1, 0, 0, 0], albedo: hubAlbedo, roughness: 0.3 });

  for (let s = 0; s < sides; s++) {
    const sn = (s + 1) % sides;
    indices.push(base + s, base + sn, base + sides + sn);
    indices.push(base + s, base + sides + sn, base + sides + s);
    indices.push(hubLeft, base + sn, base + s);
    indices.push(hubRight, base + sides + s, base + sides + sn);
  }
}

function addBoxPart(
  vertices: SkinnedVertex[],
  indices: number[],
  centerM: Vec3,
  halfM: Vec3,
  jointIdx: number,
  albedo: Vec3,
  emissiveScale = 0,
  roughness?: number,
): void {
  const [hx, hy, hz] = halfM;
  const faces: readonly { readonly n: Vec3; readonly pts: readonly Vec3[] }[] = [
    { n: [1, 0, 0], pts: [[hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz], [hx, -hy, hz]] },
    { n: [-1, 0, 0], pts: [[-hx, hy, -hz], [-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz]] },
    { n: [0, 1, 0], pts: [[hx, hy, -hz], [-hx, hy, -hz], [-hx, hy, hz], [hx, hy, hz]] },
    { n: [0, -1, 0], pts: [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]] },
    { n: [0, 0, 1], pts: [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]] },
    { n: [0, 0, -1], pts: [[-hx, hy, -hz], [hx, hy, -hz], [hx, -hy, -hz], [-hx, -hy, -hz]] },
  ];
  for (const f of faces) {
    const o = vertices.length;
    for (const p of f.pts) {
      vertices.push({
        posM: vAdd(centerM, p),
        normal: f.n,
        joints: [jointIdx, 0, 0, 0],
        weights: [1, 0, 0, 0],
        albedo,
        emissiveScale,
        ...(roughness !== undefined ? { roughness } : {}),
      });
    }
    indices.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
}

function addRailCoachBody(
  vertices: SkinnedVertex[],
  indices: number[],
  startM: Vec3,
  halfL: number,
  halfW: number,
  primary: Vec3,
  trim: Vec3,
  underCol: Vec3,
  isLead: boolean,
): void {
  const glassCol: Vec3 = [0.09, 0.14, 0.19];
  const steelCol: Vec3 = [0.34, 0.36, 0.39];

  addBoxPart(vertices, indices, vAdd(startM, [0, 0, -0.06]), [halfL * 1.04, halfW * 0.84, 0.09], 0, underCol, 0, 0.65);
  addBoxPart(vertices, indices, vAdd(startM, [0, 0, 0.22]), [halfL, halfW, 0.22], 0, primary, 0, 0.32);
  addBoxPart(vertices, indices, vAdd(startM, [0, 0, 0.45]), [halfL * 1.005, halfW * 1.01, 0.03], 0, trim, 0, 0.35);
  addBoxPart(vertices, indices, vAdd(startM, [0, 0, 0.62]), [halfL * 0.96, halfW * 0.96, 0.15], 0, glassCol, 0, 0.08);

  const bays = 4;
  for (let b = 0; b <= bays; b++) {
    const xPos = mix(-halfL * 0.95, halfL * 0.95, b / bays);
    const pillarW = b === 0 || b === bays ? 0.09 : 0.045;
    addBoxPart(vertices, indices, vAdd(startM, [xPos, 0, 0.62]), [pillarW, halfW * 0.995, 0.16], 0, trim, 0, 0.35);
  }
  addBoxPart(vertices, indices, vAdd(startM, [0, 0, 0.78]), [halfL * 1.01, halfW * 1.01, 0.04], 0, trim, 0, 0.35);
  addBoxPart(vertices, indices, vAdd(startM, [0, 0, 0.86]), [halfL * 1.04, halfW * 1.02, 0.055], 0, [0.42, 0.44, 0.47], 0, 0.52);
  addBoxPart(vertices, indices, vAdd(startM, [0, 0, 0.95]), [halfL * 0.8, halfW * 0.62, 0.055], 0, [0.36, 0.38, 0.41], 0, 0.55);

  for (const endSign of [-1, 1] as const) {
    addBoxPart(vertices, indices, vAdd(startM, [endSign * (halfL + 0.18), 0, -0.05]), [0.2, 0.07, 0.05], 0, steelCol, 0, 0.25);
    for (const sideSign of [-1, 1] as const) {
      addBoxPart(vertices, indices, vAdd(startM, [endSign * (halfL + 0.08), sideSign * halfW * 0.56, -0.04]), [0.09, 0.07, 0.07], 0, steelCol, 0, 0.25);
    }
  }
  for (const sideSign of [-1, 1] as const) {
    addBoxPart(vertices, indices, vAdd(startM, [0, sideSign * (halfW * 0.86), -0.14]), [halfL * 0.76, 0.05, 0.08], 0, underCol, 0, 0.5);
  }
  if (isLead) {
    addBoxPart(vertices, indices, vAdd(startM, [halfL + 0.04, 0, 0.26]), [0.05, 0.11, 0.11], 0, [1.0, 0.94, 0.74], 2.2, 0.1);
    addBoxPart(vertices, indices, vAdd(startM, [0, 0, 1.04]), [0.36, 0.03, 0.025], 0, steelCol, 0, 0.25);
    addBoxPart(vertices, indices, vAdd(startM, [0, 0, 1.18]), [0.04, 0.34, 0.02], 0, steelCol, 0, 0.25);
    addSculptedCapsule(
      vertices, indices,
      vAdd(startM, [halfL * 0.52, 0, 0.94]), vAdd(startM, [halfL * 0.52, 0, 1.38]),
      0.11, 0.14, 1, 1, 0, 0, [0.16, 0.17, 0.19], [0.12, 0.13, 0.15], 10, 2, undefined, undefined, 0, 0.35,
    );
  }
}

function addWingBlade(
  vertices: SkinnedVertex[],
  indices: number[],
  startM: Vec3,
  endM: Vec3,
  chordM: number,
  thicknessM: number,
  jointA: number,
  jointB: number,
  albedoTop: Vec3,
  albedoBottom: Vec3,
  step: number,
  count: number,
  rings = 5,
  roughness?: number,
): void {
  const span = vSub(endM, startM);
  const [ax, ay, az] = orthonormalBasis(span);
  const chordRaw = Math.abs(vDot(ax, [1, 0, 0])) > Math.abs(vDot(ay, [1, 0, 0])) ? ax : ay;
  const chordDir = vDot(chordRaw, [1, 0, 0]) >= 0 ? chordRaw : vScale(chordRaw, -1);
  const upDir = vUnit(vCross(az, chordDir), [0, 0, 1]);
  const crossPts: readonly [number, number][] = [
    [0.36 * chordM, 0],
    [0.14 * chordM, thicknessM],
    [-0.22 * chordM, 0.8 * thicknessM],
    [-0.72 * chordM, 0.04 * thicknessM],
    [-0.22 * chordM, -0.25 * thicknessM],
    [0.14 * chordM, -0.35 * thicknessM],
  ];
  const base = vertices.length;
  const segRings = Math.max(1, Math.min(5, rings));
  const segStart = step / Math.max(1, count);
  const segEnd = (step + 1) / Math.max(1, count);
  for (let r = 0; r <= segRings; r++) {
    const t = r / segRings;
    const sSpan = mix(segStart, segEnd, t);
    const planform = Math.max(0.14, Math.sqrt(Math.max(0.02, 1 - 0.9 * sSpan * sSpan)) * (0.9 + 0.16 * dsin(PI * sSpan)));
    const sweepBack = -0.22 * chordM * sSpan * sSpan;
    const origin = vAdd(vAdd(startM, span, t), chordDir, sweepBack);
    const wB = jointA === jointB ? 0 : Math.max(0, 1 - 2.2 * t);
    for (let s = 0; s < crossPts.length; s++) {
      const [cx, cy] = crossPts[s]!;
      const posM = vAdd(vAdd(origin, chordDir, cx * planform), upDir, cy * planform);
      const isBottom = s >= 4;
      const nrm = vUnit(vAdd(vScale(chordDir, s === 0 ? 0.9 : s === 3 ? -0.9 : 0), upDir, isBottom ? -1 : 1), upDir);
      const tipShade = 1 - 0.24 * sSpan;
      const srcCol = isBottom ? albedoBottom : albedoTop;
      vertices.push({
        posM,
        normal: nrm,
        joints: [jointA, jointB, 0, 0],
        weights: [1 - wB, wB, 0, 0],
        albedo: [srcCol[0] * tipShade, srcCol[1] * tipShade, srcCol[2] * tipShade],
        ...(roughness !== undefined ? { roughness } : {}),
      });
    }
  }
  const nCross = crossPts.length;
  for (let r = 0; r < segRings; r++) {
    const row0 = base + r * nCross, row1 = base + (r + 1) * nCross;
    for (let s = 0; s < nCross; s++) {
      const sn = (s + 1) % nCross;
      indices.push(row0 + s, row0 + sn, row1 + sn, row0 + s, row1 + sn, row1 + s);
    }
  }
}

function addTailFin(
  vertices: SkinnedVertex[],
  indices: number[],
  originM: Vec3,
  backDir: Vec3,
  upDir: Vec3,
  spanM: number,
  lengthM: number,
  jointIdx: number,
  albedo: Vec3,
  roughness?: number,
): void {
  const b = vUnit(backDir, [-1, 0, 0]);
  const u = vUnit(upDir, [0, 0, 1]);
  const s = vUnit(vCross(b, u), [0, 1, 0]);
  const pts: readonly Vec3[] = [
    originM,
    vAdd(vAdd(originM, b, lengthM), u, 0.58 * spanM),
    vAdd(originM, b, 0.48 * lengthM),
    vAdd(vAdd(originM, b, lengthM), u, -0.58 * spanM),
  ];
  for (const side of [-1, 1] as const) {
    const nrm = vScale(s, side);
    const o = vertices.length;
    for (const p of pts) {
      vertices.push({
        posM: vAdd(p, s, side * 0.003),
        normal: nrm,
        joints: [jointIdx, 0, 0, 0],
        weights: [1, 0, 0, 0],
        albedo,
        ...(roughness !== undefined ? { roughness } : {}),
      });
    }
    if (side > 0) {
      indices.push(o, o + 1, o + 2, o, o + 2, o + 3);
    } else {
      indices.push(o, o + 2, o + 1, o, o + 3, o + 2);
    }
  }
}

function addFoliageCanopy(
  vertices: SkinnedVertex[],
  indices: number[],
  anchorM: Vec3,
  radiusM: number,
  jointIdx: number,
  foliage: Vec3,
  seed: number,
): void {
  const fronds = 5;
  for (let f = 0; f < fronds; f++) {
    const az = TAU * ((f + 0.35 * chance01(seed, 'canopy.az', f)) / fronds);
    const tilt = 0.25 + 0.45 * chance01(seed, 'canopy.el', f);
    const r = radiusM * (0.78 + 0.35 * chance01(seed, 'canopy.r', f));
    const dz = radiusM * (0.12 + 0.42 * chance01(seed, 'canopy.z', f));
    const c: Vec3 = [anchorM[0] + dcos(az) * r * 0.42, anchorM[1] + dsin(az) * r * 0.42, anchorM[2] + dz];
    const dir: Vec3 = vUnit([dcos(az) * dcos(tilt), dsin(az) * dcos(tilt), dsin(tilt)], [0, 0, 1]);
    const side: Vec3 = vUnit(vCross(dir, [0, 0, 1]), [1, 0, 0]);
    const up = vUnit(vCross(side, dir), [0, 0, 1]);
    const shade = 0.72 + 0.44 * chance01(seed, 'canopy.c', f);
    const warm = 0.92 + 0.18 * chance01(seed, 'canopy.w', f);
    const topCol: Vec3 = [foliage[0] * shade * warm, foliage[1] * shade, foliage[2] * shade * 0.9];
    const botCol: Vec3 = [topCol[0] * 0.56, topCol[1] * 0.62, topCol[2] * 0.55];

    const ringPts: Vec3[] = [];
    const nPts = 6;
    for (let k = 0; k < nPts; k++) {
      const a = (TAU * k) / nPts;
      const radMod = 0.78 + 0.28 * dsin(3 * a + f);
      ringPts.push(vAdd(vAdd(c, dir, dcos(a) * r * radMod), side, dsin(a) * r * 0.76 * radMod));
    }
    const apexTop = vAdd(c, up, r * 0.28);
    const apexBot = vAdd(c, up, -r * 0.16);
    const baseTop = vertices.length;
    vertices.push({ posM: apexTop, normal: up, joints: [jointIdx, 0, 0, 0], weights: [1, 0, 0, 0], albedo: topCol, roughness: 0.78 });
    for (const p of ringPts) {
      const nrm = vUnit(vAdd(vUnit(vSub(p, c), dir), up, 0.7), up);
      vertices.push({ posM: p, normal: nrm, joints: [jointIdx, 0, 0, 0], weights: [1, 0, 0, 0], albedo: topCol, roughness: 0.8 });
    }
    const baseBot = vertices.length;
    vertices.push({ posM: apexBot, normal: vScale(up, -1), joints: [jointIdx, 0, 0, 0], weights: [1, 0, 0, 0], albedo: botCol, roughness: 0.88 });
    for (const p of ringPts) {
      const nrm = vUnit(vAdd(vUnit(vSub(p, c), dir), up, -0.7), vScale(up, -1));
      vertices.push({ posM: p, normal: nrm, joints: [jointIdx, 0, 0, 0], weights: [1, 0, 0, 0], albedo: botCol, roughness: 0.88 });
    }
    for (let k = 0; k < nPts; k++) {
      const kn = (k + 1) % nPts;
      indices.push(baseTop, baseTop + 1 + k, baseTop + 1 + kn);
      indices.push(baseBot, baseBot + 1 + kn, baseBot + 1 + k);
    }
  }
}

export function buildBodyMesh(body: CompiledBody, palette: BodyPalette): BuiltSkinnedGeometry {
  const vertices: SkinnedVertex[] = [];
  const indices: number[] = [];
  const sides = palette.radialSides ?? 10;
  const rings = palette.lengthRings ?? 5;
  const primary = palette.primary;
  const secondary = palette.secondary ?? [primary[0] * 0.74, primary[1] * 0.72, primary[2] * 0.7];
  const belly = palette.belly ?? [Math.min(1, primary[0] * 1.32), Math.min(1, primary[1] * 1.28), Math.min(1, primary[2] * 1.2)];
  const extremity = palette.extremity ?? [primary[0] * 0.28, primary[1] * 0.24, primary[2] * 0.2];
  const emissiveScale = palette.emissiveScale ?? 0;
  const baseRoughness = palette.roughness;

  const roleByJoint = new Map<number, string>();
  const chainPosByJoint = new Map<number, { readonly step: number; readonly count: number }>();
  const wheelByJoint = new Map<number, number>();
  for (const chain of body.record.chains) {
    if (chain.role === 'wheel') {
      const idx = body.indexById.get(chain.axleJoint);
      if (idx !== undefined) {
        roleByJoint.set(idx, 'wheel');
        wheelByJoint.set(idx, chain.radiusM);
      }
      continue;
    }
    for (let k = 0; k < chain.joints.length; k++) {
      const idx = body.indexById.get(chain.joints[k]!);
      if (idx !== undefined) {
        roleByJoint.set(idx, chain.role === 'swing' ? chain.kind : chain.role);
        chainPosByJoint.set(idx, { step: k, count: chain.joints.length });
      }
    }
  }

  const hasWings = body.record.chains.some(c => c.role === 'wing');
  const hasSwim = body.record.chains.some(c => c.role === 'swim');
  const hasLegs = body.record.chains.some(c => c.role === 'leg');
  const hasWheels = body.record.chains.some(c => c.role === 'wheel');

  for (const cj of body.joints) {
    const role = roleByJoint.get(cj.index) ?? 'trunk';
    const cPos = chainPosByJoint.get(cj.index);
    const startM = cj.restWorldM;
    const endM = vAdd(startM, cj.restDirWorld, cj.record.lengthM);
    const parentJoint = cj.parentIndex >= 0 ? cj.parentIndex : cj.index;

    if (role === 'wheel') {
      const radiusM = wheelByJoint.get(cj.index) ?? cj.record.radiusM;
      addWheelDisc(vertices, indices, startM, cj.restDirWorld, radiusM, Math.max(0.08, cj.record.lengthM), cj.index, extremity, secondary, Math.max(12, sides));
      continue;
    }

    if (role === 'wing') {
      addWingBlade(
        vertices, indices, startM, endM,
        Math.max(0.2, cj.record.lengthM * 0.66), Math.max(0.014, cj.record.radiusM * 0.72),
        cj.index, parentJoint, primary, belly,
        cPos?.step ?? 0, cPos?.count ?? 1, rings, baseRoughness ?? 0.68,
      );
      continue;
    }

    if (cj.index === 0 && !body.record.grounded) {
      if (hasWheels && palette.carriageCoach) {
        const halfL = Math.max(0.8, body.trunkHalfLengthM * 1.48);
        const halfW = Math.max(0.45, body.trunkHalfWidthM * 1.24);
        addRailCoachBody(vertices, indices, startM, halfL, halfW, primary, secondary, extremity, !!palette.leadCoach);
        continue;
      }

      const halfL = body.trunkHalfLengthM;
      const bodyStart = vAdd(startM, cj.restDirWorld, -halfL);
      const bodyEnd = vAdd(startM, cj.restDirWorld, halfL);

      if (hasSwim) {
        addSculptedCapsule(
          vertices, indices, bodyStart, bodyEnd,
          cj.record.radiusM * 0.62, cj.record.radiusM * 0.52, 0.44, 1.52, 0, 0,
          primary, belly, Math.max(4, sides), Math.max(1, rings),
          u => {
            const fusiform = Math.max(0.1, dsin(PI * Math.pow(Math.min(0.999, Math.max(0.001, u)), 0.7)));
            return [fusiform * 1.38, 1, 1, 0];
          },
          undefined,
          emissiveScale,
          baseRoughness ?? 0.18,
          secondary,
        );
        addTailFin(vertices, indices, vAdd(startM, cj.restDirWorld, 0.12 * halfL), vScale(cj.restDirWorld, -1), [0, 0, 1], cj.record.radiusM * 1.45, halfL * 0.65, 0, secondary, 0.25);
        continue;
      }

      if (hasWings) {
        addSculptedCapsule(
          vertices, indices, bodyStart, bodyEnd,
          cj.record.radiusM * 0.68, cj.record.radiusM * 0.72, 0.9, 1.06, 0, 0,
          primary, belly, Math.max(5, sides), Math.max(1, rings),
          u => [0.5 + 0.68 * dsin(PI * u), 1, 1, 0],
          undefined,
          emissiveScale,
          baseRoughness ?? 0.68,
          secondary,
        );
        addTailFin(vertices, indices, bodyStart, vScale(cj.restDirWorld, -1), [0, 1, 0], cj.record.radiusM * 3.1, halfL * 1.15, 0, secondary, 0.68);
        continue;
      }

      if (hasLegs) {
        const tuckedHalfL = Math.max(0.15, halfL - cj.record.radiusM * 0.42);
        const tStart = vAdd(startM, cj.restDirWorld, -tuckedHalfL);
        const tEnd = vAdd(startM, cj.restDirWorld, tuckedHalfL);
        const sx = Math.max(0.84, body.trunkHalfWidthM / Math.max(0.04, cj.record.radiusM));
        addSculptedCapsule(
          vertices, indices, tStart, tEnd,
          cj.record.radiusM * 0.96, cj.record.radiusM * 0.98, sx, 1.14, 0, 0,
          primary, belly, Math.max(8, sides), rings + 2,
          u => {
            const croup = 0.16 * Math.exp(-(((u - 0.16) / 0.17) ** 2));
            const flank = -0.1 * Math.exp(-(((u - 0.46) / 0.18) ** 2));
            const chest = 0.24 * Math.exp(-(((u - 0.82) / 0.2) ** 2));
            const rScale = 0.94 + croup + flank + chest;
            const drop = -0.1 * chest * cj.record.radiusM + 0.08 * Math.max(0, -flank) * cj.record.radiusM + 0.04 * croup * cj.record.radiusM;
            return [rScale, 1 + 0.08 * croup - 0.08 * Math.max(0, -flank), 1 + 0.22 * chest + 0.08 * croup, drop];
          },
          [Math.min(1, belly[0] * 1.3), Math.min(1, belly[1] * 1.28), Math.min(1, belly[2] * 1.25)],
          emissiveScale,
          baseRoughness ?? 0.78,
          secondary,
        );
        continue;
      }

      addSculptedCapsule(vertices, indices, bodyStart, bodyEnd, cj.record.radiusM, cj.record.radiusM * 0.92, 1, 1, 0, 0, primary, belly, sides + 2, rings + 2, undefined, undefined, emissiveScale, baseRoughness);
      continue;
    }

    if (role === 'swim') {
      const isLast = cPos && cPos.step === cPos.count - 1;
      addSculptedCapsule(
        vertices, indices, startM, endM,
        cj.record.radiusM * 0.92, cj.record.radiusM * (isLast ? 0.2 : 0.6), 0.36, 1.52,
        cj.index, parentJoint, primary, belly, Math.max(4, sides - 1), Math.max(1, rings - 1),
        undefined, undefined, emissiveScale, baseRoughness ?? 0.18, secondary,
      );
      if (isLast) {
        addTailFin(vertices, indices, endM, cj.restDirWorld, [0, 0, 1], Math.max(0.08, cj.record.radiusM * 4.0), Math.max(0.11, cj.record.lengthM * 1.35), cj.index, secondary, 0.25);
      }
      continue;
    }

    if (role === 'look') {
      const isHead = cPos && cPos.step === cPos.count - 1;
      const overlapStart = vAdd(startM, cj.restDirWorld, -cj.record.radiusM * 0.42);
      if (isHead) {
        const snoutEnd = vAdd(startM, cj.restDirWorld, cj.record.lengthM * 0.88);
        addSculptedCapsule(
          vertices, indices, overlapStart, snoutEnd,
          cj.record.radiusM * 0.96, cj.record.radiusM * 0.48, hasSwim ? 0.52 : 0.84, hasSwim ? 1.2 : 1.02,
          cj.index, parentJoint, primary, belly, Math.max(hasSwim ? 6 : 10, sides), hasSwim ? 2 : rings + 1,
          u => {
            const cranium = 1.12 - 0.42 * Math.max(0, (u - 0.32) / 0.68);
            return [Math.max(0.46, cranium), 0.86, 1.02 - 0.18 * u, 0];
          },
          undefined,
          emissiveScale,
          hasSwim ? 0.18 : (baseRoughness ?? 0.75),
          secondary,
        );
        if (!hasSwim) {
          const nosePos = vAdd(startM, cj.restDirWorld, cj.record.lengthM * 0.84);
          addSculptedCapsule(vertices, indices, nosePos, vAdd(nosePos, cj.restDirWorld, 0.015), cj.record.radiusM * 0.36, cj.record.radiusM * 0.28, 0.85, 0.8, cj.index, cj.index, extremity, extremity, 6, 1, undefined, undefined, 0, 0.22);
          const eyeBase = vAdd(startM, cj.restDirWorld, cj.record.lengthM * 0.3);
          for (const side of [-1, 1] as const) {
            const ePos = vAdd(eyeBase, [0, side * cj.record.radiusM * 0.64, cj.record.radiusM * 0.22]);
            addSculptedCapsule(vertices, indices, ePos, vAdd(ePos, [0.008, 0, 0]), cj.record.radiusM * 0.2, cj.record.radiusM * 0.2, 1, 1, cj.index, cj.index, [0.04, 0.04, 0.05], [0.04, 0.04, 0.05], 6, 1, undefined, undefined, 0, 0.08);
          }
        }
      } else {
        const isBaseNeck = cPos && cPos.step === 0;
        addSculptedCapsule(
          vertices, indices, vAdd(startM, cj.restDirWorld, isBaseNeck ? -cj.record.radiusM * 1.25 : -cj.record.radiusM * 0.45), endM,
          cj.record.radiusM * (isBaseNeck ? 1.44 : 1.06), cj.record.radiusM * 0.9, 0.84, 1.12,
          cj.index, parentJoint, primary, belly, Math.max(10, sides), rings,
          undefined, undefined, emissiveScale, baseRoughness ?? 0.78, secondary,
        );
      }
      continue;
    }

    if (role === 'ear') {
      addSculptedCapsule(
        vertices, indices, startM, endM,
        cj.record.radiusM * 1.15, cj.record.radiusM * 0.32, 0.4, 1.3,
        cj.index, parentJoint, secondary, belly, 6, 3,
        u => [0.55 + 0.65 * dsin(PI * u), 1, 1, 0],
        undefined, emissiveScale, 0.8,
      );
      continue;
    }

    if (role === 'leg') {
      const step = cPos?.step ?? 0;
      const isFoot = !!cj.record.foot;
      const footCol = palette.footByJoint?.[cj.record.id];
      const topCol = footCol ?? (isFoot ? extremity : primary);
      const botCol = footCol ?? (isFoot ? extremity : belly);
      const legStart = step === 0 ? vAdd(startM, cj.restDirWorld, -cj.record.radiusM * 0.85) : vAdd(startM, cj.restDirWorld, -cj.record.radiusM * 0.16);
      const r0 = step === 0 ? cj.record.radiusM * 1.38 : step === 1 ? cj.record.radiusM * 0.66 : isFoot ? cj.record.radiusM * 0.48 : cj.record.radiusM * 0.46;
      const r1 = step === 0 ? cj.record.radiusM * 0.68 : step === 1 ? cj.record.radiusM * 0.44 : isFoot ? cj.record.radiusM * 0.62 : cj.record.radiusM * 0.38;
      addSculptedCapsule(
        vertices, indices, legStart, endM, r0, r1,
        step === 0 ? 0.84 : 0.92, step === 0 ? 1.1 : 1.0,
        cj.index, parentJoint, topCol, botCol, Math.max(8, sides - 2), Math.max(3, rings - 1),
        undefined, undefined, emissiveScale, isFoot ? 0.35 : (baseRoughness ?? 0.78),
      );
      continue;
    }

    const rEnd = cj.record.foot ? cj.record.radiusM * 0.75 : cj.record.radiusM * 0.68;
    const topCol = cj.record.foot ? extremity : role === 'tail' ? secondary : primary;
    const botCol = cj.record.foot ? extremity : belly;
    addSculptedCapsule(vertices, indices, startM, endM, cj.record.radiusM, rEnd, 1, 1, cj.index, parentJoint, topCol, botCol, sides, rings, undefined, undefined, emissiveScale, baseRoughness ?? 0.84);

    if (role === 'bough' && palette.foliage && (palette.foliageClusters ?? 0) > 0 && cj.orderDepth >= 1) {
      const clusters = palette.foliageClusters ?? 3;
      const leafRad = Math.max(0.32, cj.record.lengthM * 0.4);
      for (let k = 0; k < clusters; k++) {
        const share = 0.4 + (0.62 * k) / Math.max(1, clusters - 1);
        const center = vAdd(startM, cj.restDirWorld, cj.record.lengthM * share);
        addFoliageCanopy(vertices, indices, center, leafRad, cj.index, palette.foliage, cj.index * 97 + k * 31 + 7);
      }
    }
  }

  return { vertices, indices };
}

export function buildBellMesh(
  bellNow: BellState,
  bellPrev: BellState,
  albedoDome: Vec3,
  albedoTentacle: Vec3,
  radialSides = 28,
): { readonly vertices: readonly SkinnedVertex[]; readonly indices: readonly number[]; readonly jointsNow: Float32Array; readonly jointsPrev: Float32Array } {
  const vertices: SkinnedVertex[] = [];
  const indices: number[] = [];
  const [ax, ay, az] = orthonormalBasis(bellNow.upDir);
  const profile = bellNow.rimProfile;

  for (let i = 0; i < profile.length; i++) {
    const [rRaw, zRaw] = profile[i]!;
    const prev = profile[Math.max(0, i - 1)]!;
    const next = profile[Math.min(profile.length - 1, i + 1)]!;
    const dr = next[0] - prev[0];
    const dz = next[1] - prev[1];
    const rimFrac = i / Math.max(1, profile.length - 1);
    for (let s = 0; s < radialSides; s++) {
      const ang = (TAU * s) / radialSides;
      const lobe = 1 - 0.035 * rimFrac * rimFrac * rimFrac * (0.5 + 0.5 * dcos(9 * ang));
      const rib = 0.9 + 0.14 * dcos(18 * ang) * dsin(PI * rimFrac);
      const r = rRaw * lobe;
      const z = zRaw;
      const ca = dcos(ang), sa = dsin(ang);
      const radial = vAdd(vScale(ax, ca), ay, sa);
      const posM = vAdd(vAdd(bellNow.positionM, radial, r), az, z);
      const nrm = vUnit(vAdd(vScale(radial, -dz), az, dr), az);
      const organGlow = Math.exp(-(((rimFrac - 0.3) / 0.16) ** 2)) * (0.55 + 0.45 * dcos(4 * ang));
      vertices.push({
        posM,
        normal: nrm,
        joints: [0, 0, 0, 0],
        weights: [1, 0, 0, 0],
        albedo: [
          Math.min(0.96, mix(albedoDome[0] * rib, 0.94, 0.4 * organGlow)),
          Math.min(0.96, mix(albedoDome[1] * rib, 0.56, 0.4 * organGlow)),
          Math.min(0.96, mix(albedoDome[2] * rib, 0.38, 0.4 * organGlow)),
        ],
        emissiveScale: 0.11 + 0.08 * organGlow,
        roughness: 0.22,
      });
    }
  }
  for (let i = 0; i + 1 < profile.length; i++) {
    const row0 = i * radialSides, row1 = (i + 1) * radialSides;
    for (let s = 0; s < radialSides; s++) {
      const sn = (s + 1) % radialSides;
      indices.push(row0 + s, row0 + sn, row1 + sn, row0 + s, row1 + sn, row1 + s);
    }
  }

  const veils = bellNow.veils ?? [];
  const armColA: Vec3 = [albedoTentacle[0] * 0.96, albedoTentacle[1] * 0.78, albedoTentacle[2] * 0.92];
  const armColB: Vec3 = [mix(albedoDome[0], 0.9, 0.24), mix(albedoDome[1], 0.68, 0.24), mix(albedoDome[2], 0.76, 0.24)];
  for (let arm = 0; arm < veils.length; arm++) {
    const pts = veils[arm]!;
    if (pts.length < 2) continue;
    const nSeg = pts.length - 1;
    const subRows = nSeg * 2;
    const baseO = vertices.length;
    const colsAcross = 5;
    for (let k = 0; k <= subRows; k++) {
      const u = k / subRows;
      const x = u * nSeg;
      const idx = Math.min(Math.floor(x), nSeg - 1);
      const f = x - idx;
      const p0 = pts[idx]!, p1 = pts[idx + 1]!;
      const center: Vec3 = [mix(p0[0], p1[0], f), mix(p0[1], p1[1], f), mix(p0[2], p1[2], f)];
      const dir = vUnit(vSub(p1, p0), [0, 0, -1]);
      const sd = vUnit(vCross(dir, [0.3, 1, 0.1]), ax);
      const outN = vUnit(vCross(dir, sd), ay);
      const w = 0.036 * (1 - 0.64 * u);
      for (let m = 0; m < colsAcross; m++) {
        const ruf = (m / (colsAcross - 1) - 0.5) * 2;
        const edge = Math.abs(ruf);
        const col: Vec3 = [
          mix(armColA[0], armColB[0], edge),
          mix(armColA[1], armColB[1], edge),
          mix(armColA[2], armColB[2], edge),
        ];
        const wave = 0.42 * w * edge * dsin(u * 34 + (ruf >= 0 ? 1 : -1) + arm * 1.4);
        const posM = vAdd(vAdd(center, sd, w * ruf), outN, wave);
        vertices.push({ posM, normal: outN, joints: [0, 0, 0, 0], weights: [1, 0, 0, 0], albedo: col, emissiveScale: 0.11, roughness: 0.26 });
      }
      if (k > 0) {
        const pRow = baseO + (k - 1) * colsAcross;
        const cRow = baseO + k * colsAcross;
        for (let m = 0; m + 1 < colsAcross; m++) {
          indices.push(pRow + m, pRow + m + 1, cRow + m + 1, pRow + m, cRow + m + 1, cRow + m);
          indices.push(pRow + m, cRow + m + 1, pRow + m + 1, pRow + m, cRow + m, cRow + m + 1);
        }
      }
    }
  }

  const thinCol: Vec3 = [0.76, 0.46, 0.58];
  for (let t = 0; t < bellNow.tentacles.length; t++) {
    const pts = bellNow.tentacles[t]!;
    for (let k = 0; k + 1 < pts.length; k++) {
      const a = pts[k]!, b = pts[k + 1]!;
      const r0 = 0.0022 * (1 - 0.55 * (k / pts.length));
      const r1 = 0.0022 * (1 - 0.55 * ((k + 1) / pts.length));
      addSculptedCapsule(vertices, indices, a, b, r0, r1, 1, 1, 0, 0, thinCol, thinCol, 4, 1, undefined, undefined, 0.09, 0.3);
    }
  }

  const dPos = vSub(bellPrev.positionM, bellNow.positionM);
  const jointsNow = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1]);
  const jointsPrev = new Float32Array([0, 0, 0, 1, dPos[0], dPos[1], dPos[2], 1]);
  return { vertices, indices, jointsNow, jointsPrev };
}

export function buildFacetedPieceTemplate(seed: number): PieceMeshTemplate {
  const phi = (1 + Math.sqrt(5)) / 2;
  const baseVerts: Vec3[] = [
    [-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0],
    [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi],
    [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1],
  ].map((v, idx) => {
    const u = vUnit(v as Vec3, [0, 0, 1]);
    const jag = 0.78 + 0.36 * chance01(seed, 'mesh.rock-v', idx);
    return vScale(u, jag);
  });
  const faces = [
    0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11,
    1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8,
    3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9,
    4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1,
  ];
  const positionsM: Vec3[] = [];
  const normals: Vec3[] = [];
  const indices: number[] = [];
  for (let f = 0; f < faces.length; f += 3) {
    const a = baseVerts[faces[f]!]!, b = baseVerts[faces[f + 1]!]!, c = baseVerts[faces[f + 2]!]!;
    const n = vUnit(vCross(vSub(b, a), vSub(c, a)), [0, 0, 1]);
    const o = positionsM.length;
    positionsM.push(a, b, c);
    normals.push(n, n, n);
    indices.push(o, o + 1, o + 2);
  }
  return { positionsM, normals, indices };
}

export function buildGroundPatchMesh(options: {
  readonly id: string;
  readonly originM: Vec3;
  readonly widthM: number;
  readonly lengthM: number;
  readonly cols: number;
  readonly rows: number;
  readonly heightAt: (xM: number, yM: number) => number;
  readonly colorAt: (xM: number, yM: number, zM: number) => Vec3;
  readonly surfacePattern?: SurfacePattern;
  readonly roughness?: number;
}): StaticSurfaceRecord {
  const { id, originM, widthM, lengthM, cols, rows, heightAt, colorAt, surfacePattern, roughness } = options;
  const vertices: { posM: Vec3; normal: Vec3; albedo: Vec3; roughness?: number }[] = [];
  const indices: number[] = [];
  const eps = Math.max(0.05, Math.min(widthM / cols, lengthM / rows) * 0.25);

  for (let r = 0; r < rows; r++) {
    const v = r / Math.max(1, rows - 1);
    const y = originM[1] + (v - 0.5) * lengthM;
    for (let c = 0; c < cols; c++) {
      const u = c / Math.max(1, cols - 1);
      const x = originM[0] + (u - 0.5) * widthM;
      const z = originM[2] + heightAt(x, y);
      const hx = (heightAt(x + eps, y) - heightAt(x - eps, y)) / (2 * eps);
      const hy = (heightAt(x, y + eps) - heightAt(x, y - eps)) / (2 * eps);
      const normal = vUnit([-hx, -hy, 1], [0, 0, 1]);
      vertices.push({ posM: [x, y, z], normal, albedo: colorAt(x, y, z), ...(roughness !== undefined ? { roughness } : {}) });
    }
  }
  for (let r = 0; r + 1 < rows; r++) {
    for (let c = 0; c + 1 < cols; c++) {
      const a = r * cols + c, b = a + 1, d = a + cols, e = d + 1;
      indices.push(a, b, e, a, e, d);
    }
  }
  return { id, vertices, indices, castsShadow: false, surfacePattern };
}

export function buildGrassTuftsMesh(options: {
  readonly id: string;
  readonly centerM: Vec3;
  readonly spanXM: number;
  readonly spanYM: number;
  readonly count: number;
  readonly seed: number;
  readonly heightAt: (xM: number, yM: number) => number;
  readonly wind?: WindWaveField;
  readonly timeS?: number;
}): StaticSurfaceRecord {
  const { id, centerM, spanXM, spanYM, count, seed, heightAt, wind, timeS = 0 } = options;
  const vertices: { posM: Vec3; normal: Vec3; albedo: Vec3; roughness?: number }[] = [];
  const indices: number[] = [];

  for (let i = 0; i < count; i++) {
    const gx = centerM[0] + (chance01(seed, 'grass.x', i) - 0.5) * spanXM;
    const gy = centerM[1] + (chance01(seed, 'grass.y', i) - 0.5) * spanYM;
    const gz = heightAt(gx, gy);
    const blades = 4;
    for (let b = 0; b < blades; b++) {
      const ang = TAU * chance01(seed, 'grass.a', i * 11 + b);
      const h = 0.09 + 0.14 * chance01(seed, 'grass.h', i * 11 + b);
      const w = 0.015;
      const dx = dcos(ang), dy = dsin(ang);
      const sx = -dy * w, sy = dx * w;
      const tint = 0.78 + 0.44 * chance01(seed, 'grass.c', i * 11 + b);
      const baseCol: Vec3 = [0.12 * tint, 0.2 * tint, 0.05 * tint];
      const tipCol: Vec3 = [0.25 * tint, 0.34 * tint, 0.09 * tint];
      if (wind) {
        const lean = grassBladeLean(wind, [gx, gy, gz], timeS, h, 1.0, seed + i * 17 + b);
        const midPt = stemArcPoint(lean, h, 0.55);
        const tipPt = stemArcPoint(lean, h, 1.0);
        const nrm = vUnit([-lean[0], -lean[1], 1.2], [0, 0, 1]);
        const o = vertices.length;
        vertices.push(
          { posM: [gx - sx, gy - sy, gz], normal: nrm, albedo: baseCol, roughness: 0.85 },
          { posM: [gx + sx, gy + sy, gz], normal: nrm, albedo: baseCol, roughness: 0.85 },
          { posM: [gx + midPt[0] - sx * 0.5, gy + midPt[1] - sy * 0.5, gz + midPt[2]], normal: nrm, albedo: tipCol, roughness: 0.82 },
          { posM: [gx + midPt[0] + sx * 0.5, gy + midPt[1] + sy * 0.5, gz + midPt[2]], normal: nrm, albedo: tipCol, roughness: 0.82 },
          { posM: [gx + tipPt[0], gy + tipPt[1], gz + tipPt[2]], normal: nrm, albedo: tipCol, roughness: 0.8 },
        );
        indices.push(o, o + 1, o + 3, o, o + 3, o + 2, o + 2, o + 3, o + 4);
      } else {
        const lean = 0.04 + 0.08 * chance01(seed, 'grass.l', i * 11 + b);
        const nrm = vUnit([dy * 0.35, -dx * 0.35, 0.94], [0, 0, 1]);
        const o = vertices.length;
        vertices.push(
          { posM: [gx - sx, gy - sy, gz], normal: nrm, albedo: baseCol, roughness: 0.85 },
          { posM: [gx + sx, gy + sy, gz], normal: nrm, albedo: baseCol, roughness: 0.85 },
          { posM: [gx + dx * lean, gy + dy * lean, gz + h], normal: nrm, albedo: tipCol, roughness: 0.8 },
        );
        indices.push(o, o + 1, o + 2);
      }
    }
  }
  return { id, vertices, indices, castsShadow: false };
}

export function buildStaticPoleMesh(
  id: string,
  baseM: Vec3,
  heightM: number,
  radiusM: number,
  albedo: Vec3,
): StaticSurfaceRecord {
  const vertices: { posM: Vec3; normal: Vec3; albedo: Vec3; roughness?: number }[] = [];
  const indices: number[] = [];
  const sides = 8;
  for (let r = 0; r <= 1; r++) {
    const z = baseM[2] + r * heightM;
    const rad = radiusM * (1 - 0.15 * r);
    for (let s = 0; s < sides; s++) {
      const a = (TAU * s) / sides;
      const ca = dcos(a), sa = dsin(a);
      vertices.push({ posM: [baseM[0] + rad * ca, baseM[1] + rad * sa, z], normal: [ca, sa, 0], albedo, roughness: 0.72 });
    }
  }
  for (let s = 0; s < sides; s++) {
    const sn = (s + 1) % sides;
    indices.push(s, sn, sides + sn, s, sides + sn, sides + s);
  }
  return { id, vertices, indices, castsShadow: true };
}

export function buildRailTrackMesh(
  id: string,
  track: TrackSpline,
  gaugeM = 1.435,
  samples = 160,
): StaticSurfaceRecord {
  const vertices: { posM: Vec3; normal: Vec3; albedo: Vec3; roughness?: number }[] = [];
  const indices: number[] = [];
  const halfG = 0.5 * gaugeM;
  const railTopCol: Vec3 = [0.68, 0.72, 0.76];
  const railSideCol: Vec3 = [0.44, 0.38, 0.34];
  const tieCol: Vec3 = [0.28, 0.2, 0.14];
  const ballastTopCol: Vec3 = [0.46, 0.44, 0.4];
  const ballastSlopeCol: Vec3 = [0.36, 0.34, 0.3];
  const pts: { pos: Vec3; right: Vec3; up: Vec3 }[] = [];
  const totalEst = 140;
  for (let i = 0; i <= samples; i++) {
    const s = sampleTrackAt(track, (i / samples) * totalEst);
    if (!s.ok) continue;
    const t = s.value.tangent;
    const right = vUnit(vCross(t, [0, 0, 1]), [0, 1, 0]);
    pts.push({ pos: s.value.posM, right, up: [0, 0, 1] });
  }

  const ballastBase = vertices.length;
  const bTopW = halfG + 0.58;
  const bBotW = halfG + 1.05;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    const nL = vUnit(vAdd(vScale(p.right, -0.55), p.up, 0.84), p.up);
    const nR = vUnit(vAdd(vScale(p.right, 0.55), p.up, 0.84), p.up);
    vertices.push(
      { posM: vAdd(vAdd(p.pos, p.right, -bBotW), p.up, -0.075), normal: nL, albedo: ballastSlopeCol, roughness: 0.92 },
      { posM: vAdd(vAdd(p.pos, p.right, -bTopW), p.up, -0.015), normal: [0, 0, 1], albedo: ballastTopCol, roughness: 0.9 },
      { posM: vAdd(vAdd(p.pos, p.right, bTopW), p.up, -0.015), normal: [0, 0, 1], albedo: ballastTopCol, roughness: 0.9 },
      { posM: vAdd(vAdd(p.pos, p.right, bBotW), p.up, -0.075), normal: nR, albedo: ballastSlopeCol, roughness: 0.92 },
    );
    if (i > 0) {
      const prev = ballastBase + 4 * (i - 1);
      const cur = ballastBase + 4 * i;
      for (let s = 0; s < 3; s++) {
        indices.push(prev + s, prev + s + 1, cur + s + 1, prev + s, cur + s + 1, cur + s);
      }
    }
  }

  for (let i = 0; i < pts.length; i += 2) {
    const p = pts[i]!;
    const tang = i + 1 < pts.length ? vUnit(vSub(pts[i + 1]!.pos, p.pos), [1, 0, 0]) : [1, 0, 0] as Vec3;
    const o = vertices.length;
    const hw = halfG + 0.42;
    const hl = 0.095;
    vertices.push(
      { posM: vAdd(vAdd(vAdd(p.pos, p.right, -hw), tang, -hl), p.up, 0.025), normal: [0, 0, 1], albedo: tieCol, roughness: 0.86 },
      { posM: vAdd(vAdd(vAdd(p.pos, p.right, hw), tang, -hl), p.up, 0.025), normal: [0, 0, 1], albedo: tieCol, roughness: 0.86 },
      { posM: vAdd(vAdd(vAdd(p.pos, p.right, hw), tang, hl), p.up, 0.025), normal: [0, 0, 1], albedo: tieCol, roughness: 0.86 },
      { posM: vAdd(vAdd(vAdd(p.pos, p.right, -hw), tang, hl), p.up, 0.025), normal: [0, 0, 1], albedo: tieCol, roughness: 0.86 },
    );
    indices.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }

  for (const side of [-1, 1] as const) {
    const base = vertices.length;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]!;
      const railC = vAdd(p.pos, p.right, side * halfG);
      vertices.push(
        { posM: vAdd(vAdd(railC, p.right, -0.05), p.up, 0.025), normal: vScale(p.right, -1), albedo: railSideCol, roughness: 0.45 },
        { posM: vAdd(vAdd(railC, p.right, -0.042), p.up, 0.09), normal: [0, 0, 1], albedo: railTopCol, roughness: 0.18 },
        { posM: vAdd(vAdd(railC, p.right, 0.042), p.up, 0.09), normal: [0, 0, 1], albedo: railTopCol, roughness: 0.18 },
        { posM: vAdd(vAdd(railC, p.right, 0.05), p.up, 0.025), normal: p.right, albedo: railSideCol, roughness: 0.45 },
      );
      if (i > 0) {
        const prev = base + 4 * (i - 1);
        const cur = base + 4 * i;
        for (let s = 0; s < 3; s++) {
          indices.push(prev + s, prev + s + 1, cur + s + 1, prev + s, cur + s + 1, cur + s);
        }
      }
    }
  }
  return { id, vertices, indices, castsShadow: false };
}
