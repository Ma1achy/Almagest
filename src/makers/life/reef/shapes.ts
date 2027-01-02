// source: legacy reef-life/coral.ts, soft.ts, weed.ts, thin.ts; Raup 1966 spiral shell; Rossignac & Borrel 1993 vertex clustering
import {
  Mesh,
  type Part,
  Rand,
  type Scene,
  TAU,
  type Vector3,
  basis,
  cross,
  dot,
  len,
  mad,
  mix,
  noise,
  scale,
  smooth,
  sub,
  transformPoint,
  turn,
  unit,
} from '../flora/growth/kit';
import { BASE, PIG, stuff } from './stuff';

export type Bend = (positionM: Vector3) => Vector3;

export const stillBend: Bend = positionM => positionM;

export interface LatheOptions {
  readonly warp?: (angleRad: number, ringIndex: number, radiusM: number, heightM: number) => Vector3;
  readonly col?: (ringIndex: number, angleRad: number) => Vector3;
  readonly uv?: [number, number];
}

export function lathe(
  mesh: Mesh,
  profile: readonly [number, number, number?, number?][],
  sides: number,
  mat: number,
  options: LatheOptions = {},
): void {
  const baseVertex = mesh.nv;
  const ringCount = profile.length;
  const rings: Vector3[] = [];
  for (let i = 0; i < ringCount; i++) {
    for (let k = 0; k < sides; k++) {
      const angle = TAU * k / sides;
      const [radius, height] = profile[i]!;
      rings.push(options.warp ? options.warp(angle, i, radius, height) : [radius * Math.cos(angle), radius * Math.sin(angle), height]);
    }
  }
  const at = (i: number, k: number): Vector3 =>
    rings[Math.min(ringCount - 1, Math.max(0, i)) * sides + (k + sides) % sides]!;
  for (let i = 0; i < ringCount; i++) {
    for (let k = 0; k <= sides; k++) {
      const p = at(i, k);
      let du = sub(at(i, k + 1), at(i, k - 1));
      const dv = sub(at(i + 1, k), at(i - 1, k));
      if (len(du) < 1e-9) du = sub(at(i ? i - 1 : 1, k + 1), at(i ? i - 1 : 1, k - 1));
      const normal = unit(cross(du, dv));
      mesh.vert(
        p,
        normal,
        (options.uv?.[0] ?? 1) * k / sides,
        (options.uv?.[1] ?? 1) * i / (ringCount - 1),
        options.col ? options.col(i, TAU * k / sides) : [profile[i]![2] ?? 1, profile[i]![3] ?? 0, 1],
      );
    }
  }
  for (let i = 0; i + 1 < ringCount; i++) {
    for (let k = 0; k < sides; k++) {
      const a = baseVertex + i * (sides + 1) + k;
      const c = a + sides + 1;
      mesh.tri(a, a + 1, c + 1, mat);
      mesh.tri(a, c + 1, c, mat);
    }
  }
}

export function pipe(
  mesh: Mesh,
  points: readonly Vector3[],
  radiiM: readonly number[],
  sides: number,
  mat: number,
  colourAt: (index: number) => Vector3 = () => [1, 0, 1],
  skinUv?: readonly [number, number],
): void {
  const count = points.length;
  let axisX: Vector3 = [0, 0, 0];
  let prevRing = -1;
  let arcLength = 0;
  for (let i = 0; i < count; i++) {
    const dir = unit(sub(points[Math.min(count - 1, i + 1)]!, points[Math.max(0, i - 1)]!));
    axisX = i ? unit(mad(axisX, dir, -dot(axisX, dir))) : basis(dir)[0];
    const axisY = cross(dir, axisX);
    const ringBase = mesh.nv;
    const slope = i
      ? (radiiM[i - 1]! - radiiM[Math.min(count - 1, i + 1)]!) / Math.max(1e-9, len(sub(points[Math.min(count - 1, i + 1)]!, points[i - 1]!)))
      : 0;
    if (i) arcLength += len(sub(points[i]!, points[i - 1]!));
    for (let k = 0; k <= sides; k++) {
      const angle = TAU * k / sides;
      const radial: Vector3 = [
        axisX[0] * Math.cos(angle) + axisY[0] * Math.sin(angle),
        axisX[1] * Math.cos(angle) + axisY[1] * Math.sin(angle),
        axisX[2] * Math.cos(angle) + axisY[2] * Math.sin(angle),
      ];
      mesh.vert(
        mad(points[i]!, radial, radiiM[i]!),
        unit(mad(radial, dir, slope)),
        skinUv ? skinUv[0] * k / sides : k / sides,
        skinUv ? skinUv[1] * arcLength : arcLength,
        colourAt(i),
      );
    }
    if (prevRing >= 0) {
      for (let k = 0; k < sides; k++) {
        mesh.tri(prevRing + k, prevRing + k + 1, ringBase + k + 1, mat);
        mesh.tri(prevRing + k, ringBase + k + 1, ringBase + k, mat);
      }
    }
    prevRing = ringBase;
  }
  const endDir = unit(sub(points[count - 1]!, points[count - 2]!));
  const capVertex = mesh.vert(
    mad(points[count - 1]!, endDir, radiiM[count - 1]! * 0.8),
    endDir,
    0.5,
    arcLength,
    colourAt(count - 1),
  );
  for (let k = 0; k < sides; k++) mesh.tri(prevRing + k, prevRing + k + 1, capVertex, mat);
}

export function shade(points: readonly Vector3[], indices: ArrayLike<number>): Vector3[] {
  const normals: Vector3[] = points.map(() => [0, 0, 0]);
  for (let i = 0; i < indices.length; i += 3) {
    const a = points[indices[i]!]!;
    const b = points[indices[i + 1]!]!;
    const c = points[indices[i + 2]!]!;
    const faceNormal = cross(sub(b, a), sub(c, a));
    for (let k = 0; k < 3; k++) {
      const accum = normals[indices[i + k]!]!;
      accum[0] += faceNormal[0];
      accum[1] += faceNormal[1];
      accum[2] += faceNormal[2];
    }
  }
  return normals.map(v => unit(v));
}

export interface CrownOptions {
  readonly arms: number;
  readonly rows?: number;
  readonly long?: number;
  readonly fat?: number;
  readonly bow?: number;
  readonly knob?: number;
  readonly body?: number;
  readonly fine?: number;
  readonly seed?: number;
  readonly col?: readonly [Vector3, Vector3];
  readonly mouth?: Vector3;
  readonly feather?: number;
}

export function crown(mat: number, options: CrownOptions): Mesh {
  const mesh = new Mesh();
  const rng = new Rand(options.seed ?? 1);
  const fine = options.fine ?? 0;
  const sides = fine > 1 ? 3 : fine ? 4 : 6;
  const segments = fine > 1 ? 2 : fine ? 4 : 7;
  const rows = options.rows ?? 1;
  const body = options.body ?? 0.3;
  const [baseCol, tipCol] = options.col ?? [[1, 0, 1], [0.6, 0, 1]];
  const bodyHeight = 0.6 * body;
  const mouth = options.mouth ?? baseCol;
  lathe(
    mesh,
    [
      [body * 0.62, -0.25, baseCol[0], baseCol[1]],
      [body * 0.66, 0.0, baseCol[0], baseCol[1]],
      [body * 0.86, bodyHeight, baseCol[0], baseCol[1]],
      [body * 0.6, bodyHeight + 0.03, baseCol[0] * 1.1, baseCol[1]],
      [body * 0.22, bodyHeight - 0.01, mouth[0], mouth[1]],
      [0, bodyHeight - 0.05, mouth[0] * 1.3, mouth[1]],
    ],
    fine > 1 ? 6 : 14,
    mat,
  );
  for (let row = 0; row < rows; row++) {
    for (let i = 0; i < options.arms; i++) {
      const angle = TAU * (i + 0.5 * (row % 2) + 0.18 * rng.n()) / options.arms;
      const out = body * (0.80 - 0.42 * row / rows);
      const length = (options.long ?? 0.4) * (1 - 0.2 * row / rows) * (0.82 + 0.36 * rng.u());
      const lift = 0.55 + 0.85 * row / rows + 0.22 * rng.n();
      const armPts: Vector3[] = [];
      const armRad: number[] = [];
      const bow = (options.bow ?? 0.8) * (0.8 + 0.5 * rng.u());
      const twist = 0.5 * rng.n();
      let pos: Vector3 = [out * Math.cos(angle), out * Math.sin(angle), bodyHeight];
      let theta = lift;
      for (let s = 0; s <= segments; s++) {
        const t = s / segments;
        armPts.push(pos);
        const knobScale = options.knob ? 1 + options.knob * smooth(0.8, 0.93, t) * (t > 0.985 ? 0.7 : 1) : 1;
        armRad.push((options.fat ?? 0.035) * (1 - 0.55 * t * (options.knob ? 0.4 : 1)) * knobScale * (s === segments ? 0.55 : 1));
        const step = length / segments;
        const curAngle = angle + twist * t;
        pos = [
          pos[0] + step * Math.cos(theta) * Math.cos(curAngle),
          pos[1] + step * Math.cos(theta) * Math.sin(curAngle),
          pos[2] + step * Math.sin(theta),
        ];
        theta -= bow / segments * (1.4 * t);
      }
      pipe(mesh, armPts, armRad, sides, mat, s => {
        const t = s / segments;
        return [mix(baseCol[0], tipCol[0], t), mix(baseCol[1], tipCol[1], t), mix(baseCol[2], tipCol[2], t)];
      });
      if (options.feather && fine < 2) {
        for (let s = 1; s < segments; s++) {
          for (const sideSign of [-1, 1]) {
            const dir = unit(sub(armPts[s + 1]!, armPts[s]!));
            const sideVec = unit(cross(dir, [0, 0, 1]));
            const anchor = armPts[s]!;
            const tip = mad(mad(anchor, sideVec, sideSign * options.feather), dir, options.feather * 0.5);
            pipe(mesh, [anchor, tip], [armRad[s]! * 0.5, armRad[s]! * 0.2], 3, mat, () => tipCol);
          }
        }
      }
    }
  }
  return mesh;
}

export interface RibbonOptions {
  readonly across?: number;
  readonly ruffle?: number;
  readonly waves?: number;
  readonly cup?: number;
  readonly seed?: number;
  readonly col?: (t: number, u: number) => Vector3;
}

export function ribbon(
  mesh: Mesh,
  points: readonly Vector3[],
  halfWidthAt: (t: number) => number,
  faceNormal: Vector3,
  mat: number,
  options: RibbonOptions = {},
): void {
  const count = points.length;
  const cols = options.across ?? 2;
  const vertices: Vector3[] = [];
  const faces: number[] = [];
  let surfaceNormal = faceNormal;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const dir = unit(sub(points[Math.min(count - 1, i + 1)]!, points[Math.max(0, i - 1)]!));
    surfaceNormal = unit(mad(surfaceNormal, dir, -dot(surfaceNormal, dir)));
    const sideVec = cross(dir, surfaceNormal);
    for (let j = 0; j <= cols; j++) {
      const u = 2 * j / cols - 1;
      const ruffle = options.ruffle
        ? options.ruffle * halfWidthAt(t) * Math.abs(u) ** 1.6 * Math.sin(t * (options.waves ?? 9) * TAU + (u > 0 ? 0 : 2.1) + noise(t * 3, u, 1, options.seed ?? 1))
        : 0;
      vertices.push(mad(mad(points[i]!, sideVec, u * halfWidthAt(t)), surfaceNormal, ruffle + (options.cup ?? 0) * halfWidthAt(t) * u * u));
    }
  }
  for (let i = 0; i + 1 < count; i++) {
    for (let j = 0; j < cols; j++) {
      const a = i * (cols + 1) + j;
      const b = a + cols + 1;
      faces.push(a, a + 1, b + 1, a, b + 1, b);
    }
  }
  const normals = shade(vertices, faces);
  const baseVertex = mesh.nv;
  vertices.forEach((p, i) => {
    const t = Math.floor(i / (cols + 1)) / (count - 1);
    const u = 2 * (i % (cols + 1)) / cols - 1;
    mesh.vert(p, normals[i]!, u, t, options.col ? options.col(t, u) : [1, 0, 0]);
  });
  for (let i = 0; i < faces.length; i += 3) {
    mesh.tri(baseVertex + faces[i]!, baseVertex + faces[i + 1]!, baseVertex + faces[i + 2]!, mat);
  }
}

export interface ShellOptions {
  readonly grow: number;
  readonly drop: number;
  readonly turns: number;
  readonly ribs?: number;
  readonly wide?: number;
  readonly col?: (turnParam: number, angleRad: number) => Vector3;
  readonly fine?: number;
}

// source: Raup 1966 geometric coiling model for gastropod shells
export function shell(mesh: Mesh, mat: number, scaleM: number, options: ShellOptions): void {
  const stepCount = Math.round(options.turns * (options.fine ? 14 : 40));
  const ringSides = options.fine ? 8 : 22;
  const vertices: Vector3[] = [];
  const colours: Vector3[] = [];
  const turns = options.turns;
  for (let i = 0; i <= stepCount; i++) {
    const t = i / stepCount * turns;
    const growth = options.grow ** (t - turns);
    const angle = TAU * t;
    for (let j = 0; j <= ringSides; j++) {
      const beta = TAU * j / ringSides;
      const width = (options.wide ?? 0.5) * growth * (1 + (options.ribs ? 0.07 * Math.cos(options.ribs * angle) : 0) + 0.03 * Math.cos(beta * 7));
      const radial = 0.55 * growth + width * Math.cos(beta);
      const height = -options.drop * growth + width * 1.1 * Math.sin(beta);
      vertices.push([scaleM * radial * Math.cos(angle), scaleM * radial * Math.sin(angle), scaleM * (height + options.drop)]);
      colours.push(options.col ? options.col(t, beta) : [0.5, 0.2, 0]);
    }
  }
  const faces: number[] = [];
  for (let i = 0; i < stepCount; i++) {
    for (let j = 0; j < ringSides; j++) {
      const a = i * (ringSides + 1) + j;
      const b = a + ringSides + 1;
      faces.push(a, b, b + 1, a, b + 1, a + 1);
    }
  }
  const normals = shade(vertices, faces);
  const baseVertex = mesh.nv;
  vertices.forEach((p, i) => mesh.vert(p, normals[i]!, 0, 0, colours[i]!));
  for (let i = 0; i < faces.length; i += 3) {
    mesh.tri(baseVertex + faces[i]!, baseVertex + faces[i + 1]!, baseVertex + faces[i + 2]!, mat);
  }
}

export function crowd(scene: Scene, kind: 'barnacle' | 'mussel', variant: number, fine = 0): Mesh {
  const mesh = new Mesh();
  const rng = new Rand(variant * 5 + 2);
  if (kind === 'barnacle') {
    const mat = stuff(scene, 'barnacle', () => ({ base: BASE.skeleton, p1: PIG.brownish, rough: 0.95, bump: 0.35, fine: 900 }));
    const plates = 6;
    const height = 0.9 + 0.4 * rng.u();
    lathe(
      mesh,
      [
        [0.5, -0.1, 0.4],
        [0.44, 0.25 * height, 0.25],
        [0.32, 0.55 * height, 0.15],
        [0.24, 0.62 * height, 0.2],
        [0.15, 0.40 * height, 1.2],
        [0, 0.42 * height, 1.0],
      ],
      fine ? 8 : 24,
      mat,
      {
        warp: (a, _i, r, z) => {
          const factor = 1 + 0.10 * Math.cos(plates * a) + 0.05 * Math.cos(23 * a + variant);
          return [r * factor * Math.cos(a) * 1.08, r * factor * Math.sin(a) * 0.94, z];
        },
      },
    );
  } else {
    const mat = stuff(scene, 'mussel', () => ({ base: BASE.dull, p1: PIG.black, p2: PIG.violet, rough: 0.35, f0: 0.01, bump: 0.15, fine: 500 }));
    const profile: [number, number][] = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      profile.push([0.21 * Math.sin(Math.PI * t ** 0.72) ** 0.75, t]);
    }
    lathe(mesh, profile, fine ? 7 : 18, mat, {
      warp: (a, _i, r, z) => {
        const cosA = Math.cos(a);
        const sinShape = Math.abs(Math.sin(a)) ** 0.7 * Math.sign(Math.sin(a));
        return [r * cosA * 1.15 + 0.10 * z * z, r * sinShape * 0.8, z];
      },
      col: i => [0.55 + 0.3 * Math.sin(i * 2.2), 0.7, 0],
    });
  }
  return mesh;
}

export function bent(mesh: Mesh, warp: Bend): Mesh {
  if (warp === stillBend) return mesh;
  const eps = 1e-4;
  for (let i = 0; i < mesh.nv; i++) {
    const p = mesh.at(i);
    const n: Vector3 = [mesh.q.a[3 * i]!, mesh.q.a[3 * i + 1]!, mesh.q.a[3 * i + 2]!];
    const warped = warp(p);
    const [uAxis, vAxis] = basis(n);
    const du = sub(warp(mad(p, uAxis, eps)), warped);
    const dv = sub(warp(mad(p, vAxis, eps)), warped);
    const w = unit(cross(du, dv));
    mesh.p.a.set(warped, 3 * i);
    mesh.q.a.set(dot(w, n) < 0 ? scale(w, -1) : w, 3 * i);
  }
  return mesh;
}

// source: Rossignac & Borrel 1993 vertex clustering for far colony LODs (legacy reef-life/thin.ts)
export function thinMesh(scene: Scene, parts: readonly Part[], cellsAcross: number): Mesh {
  const low: Vector3 = [1e9, 1e9, 1e9];
  const high: Vector3 = [-1e9, -1e9, -1e9];
  const meshes = scene.mesh;
  const stepOf = (mesh: Mesh): number => Math.max(1, Math.floor(mesh.nt / (parts.length > 400 ? 24 : 4e6)));
  for (const part of parts) {
    const m = meshes[part.mesh!]!;
    const stride = Math.max(1, m.nv >> 9);
    for (let i = 0; i < m.nv; i += stride) {
      const q = transformPoint(part.m, m.at(i));
      for (let axis = 0; axis < 3; axis++) {
        low[axis] = Math.min(low[axis]!, q[axis]!);
        high[axis] = Math.max(high[axis]!, q[axis]!);
      }
    }
  }
  const spanM = Math.max(high[0] - low[0], high[1] - low[1], high[2] - low[2], 1e-6);
  const cellM = spanM / cellsAcross;
  const cellId = new Map<number, number>();
  const sums: number[][] = [];
  const matWeights: Map<number, number>[] = [];
  const tris: number[] = [];
  const lines = new Map<number, number>();
  const cellKey = (p: Vector3): number =>
    (Math.floor((p[0] - low[0]) / cellM) + 2)
    + 1024 * ((Math.floor((p[1] - low[1]) / cellM) + 2)
    + 1024 * (Math.floor((p[2] - low[2]) / cellM) + 2));

  for (const part of parts) {
    const m = meshes[part.mesh!]!;
    const tint = part.tint ?? [1, 1, 1];
    const placed: (Vector3 | undefined)[] = [];
    const clusterOf: (number | undefined)[] = [];
    const stride = stepOf(m);
    for (let t = 0; t < m.nt; t += stride) {
      const face: [number, number, number] = [m.f.a[3 * t]!, m.f.a[3 * t + 1]!, m.f.a[3 * t + 2]!];
      for (const idx of face) {
        if (!placed[idx]) {
          const pos = transformPoint(part.m, m.at(idx));
          placed[idx] = pos;
          const key = cellKey(pos);
          let cluster = cellId.get(key);
          if (cluster === undefined) {
            cluster = sums.length;
            cellId.set(key, cluster);
            sums.push([0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
            matWeights.push(new Map());
          }
          clusterOf[idx] = cluster;
        }
      }
      const p0 = placed[face[0]]!;
      const p1 = placed[face[1]]!;
      const p2 = placed[face[2]]!;
      const normal = cross(sub(p1, p0), sub(p2, p0));
      const areaWeight = Math.hypot(normal[0], normal[1], normal[2]) * stride + 1e-12;
      for (const idx of face) {
        const s = sums[clusterOf[idx]!]!;
        const v = placed[idx]!;
        const n = turn(part.m, [m.q.a[3 * idx]!, m.q.a[3 * idx + 1]!, m.q.a[3 * idx + 2]!]);
        s[0]! += areaWeight;
        for (let c = 0; c < 3; c++) {
          s[1 + c]! += areaWeight * v[c]!;
          s[4 + c]! += areaWeight * n[c]!;
          s[7 + c]! += areaWeight * m.c.a[3 * idx + c]! * tint[c]!;
        }
        const weights = matWeights[clusterOf[idx]!]!;
        weights.set(m.m[t]!, (weights.get(m.m[t]!) ?? 0) + areaWeight);
      }
      const a0 = clusterOf[face[0]]!;
      const b0 = clusterOf[face[1]]!;
      const c0 = clusterOf[face[2]]!;
      if (a0 !== b0 && b0 !== c0 && a0 !== c0) {
        tris.push(a0, b0, c0);
      } else if (a0 !== b0 || b0 !== c0) {
        const u = a0 === b0 ? c0 : a0;
        const v = a0 === b0 ? a0 : b0 === c0 ? b0 : c0 === a0 ? b0 : c0;
        const edgeKey = Math.min(u, v) * 65536 + Math.max(u, v);
        lines.set(edgeKey, (lines.get(edgeKey) ?? 0) + areaWeight / 2);
      }
    }
  }

  const outMesh = new Mesh();
  const swellM = 0.30 * cellM;
  for (const s of sums) {
    const nLen = Math.hypot(s[4]!, s[5]!, s[6]!) || 1;
    const n: Vector3 = [s[4]! / nLen, s[5]! / nLen, s[6]! / nLen];
    outMesh.vert(
      [s[1]! / s[0]! + n[0] * swellM, s[2]! / s[0]! + n[1] * swellM, s[3]! / s[0]! + n[2] * swellM],
      n,
      0,
      0,
      [s[7]! / s[0]!, s[8]! / s[0]!, s[9]! / s[0]!],
    );
  }
  const dominantMat = matWeights.map(weights => [...weights].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0);
  const seen = new Set<number>();
  for (let i = 0; i < tris.length; i += 3) {
    const q: [number, number, number] = [tris[i]!, tris[i + 1]!, tris[i + 2]!];
    const sorted = [...q].sort((a, b) => a - b);
    const key = (sorted[0]! * 65536 + sorted[1]!) * 65536 + sorted[2]!;
    if (seen.has(key)) continue;
    seen.add(key);
    outMesh.tri(q[0], q[1], q[2], dominantMat[q[0]]!);
    for (let edge = 0; edge < 3; edge++) {
      const ea = q[edge]!;
      const eb = q[(edge + 1) % 3]!;
      lines.delete(Math.min(ea, eb) * 65536 + Math.max(ea, eb));
    }
  }

  for (const [edgeKey, area] of lines) {
    const a = Math.floor(edgeKey / 65536);
    const b = edgeKey % 65536;
    const p = outMesh.at(a);
    const q = outMesh.at(b);
    const delta = sub(q, p);
    const segLen = Math.hypot(delta[0], delta[1], delta[2]);
    if (segLen < 0.2 * cellM) continue;
    const radiusM = Math.min(0.5 * cellM, area / (Math.PI * 2 * segLen));
    if (radiusM < 0.02 * cellM) continue;
    const [uAxis, vAxis] = basis([delta[0] / segLen, delta[1] / segLen, delta[2] / segLen]);
    for (const widthAxis of [uAxis, vAxis]) {
      const normal = widthAxis === uAxis ? vAxis : uAxis;
      const colAt = (idx: number): Vector3 => [outMesh.c.a[3 * idx]!, outMesh.c.a[3 * idx + 1]!, outMesh.c.a[3 * idx + 2]!];
      const quadVerts = [
        mad(p, widthAxis, -radiusM),
        mad(p, widthAxis, radiusM),
        mad(q, widthAxis, radiusM),
        mad(q, widthAxis, -radiusM),
      ].map((pos, idx) => outMesh.vert(pos, normal, 0, 0, colAt(idx < 2 ? a : b)));
      outMesh.tri(quadVerts[0]!, quadVerts[1]!, quadVerts[2]!, dominantMat[a]!);
      outMesh.tri(quadVerts[0]!, quadVerts[2]!, quadVerts[3]!, dominantMat[a]!);
    }
  }
  return outMesh;
}
