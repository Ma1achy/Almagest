// source: legacy reef-life/coral.ts, soft.ts, weed.ts, deep.ts, nursery.ts, zone.ts; Kaandorp et al. 2005; Wallace et al. 2012
import type { Metres, UnitInterval } from '../../../core/units';
import {
  GOLD,
  Mesh,
  type Part,
  Rand,
  Scene,
  TAU,
  UNIT,
  type Vector3,
  type Volume,
  add,
  along,
  basis,
  cross,
  dot,
  len,
  mad,
  mix,
  noise,
  sat,
  scale,
  smooth,
  sub,
  unit,
} from '../flora/growth/kit';
import { DistanceField, type SurfacePoint, icoGlobe, spreadSurfacePoints, valleyMaze } from './field';
import {
  BENTHICS,
  CORALS,
  type BenthicBodyPlan,
  type BenthicRecord,
  type CoralRecord,
  type HueRecord,
  type ReefOrganismRecord,
} from './records';
import { type Bend, bent, crown, crowd, lathe, pipe, ribbon, shade, shell, stillBend, thinMesh } from './shapes';
import { BASE, FLUO, PIG, type Stuff, band, flat, stuff, table, times } from './stuff';
import { type SwellSpec, swayBend } from './surge';

export interface GrowthEnv {
  readonly light: UnitInterval;
  readonly flow: UnitInterval;
}

export interface ColonyState {
  readonly bleach?: UnitInterval;
  readonly dead?: UnitInterval;
  readonly broken?: UnitInterval;
}

export interface GrownColony {
  readonly parts: Part[];
  readonly radiusM: Metres;
  readonly heightM: Metres;
  readonly triangles: number;
  readonly kind: string;
}

export interface BranchLimb {
  readonly points: Vector3[];
  readonly radiiM: number[];
  readonly tipDistM: number[];
  readonly order: number;
}

export interface GrowthOrder {
  readonly record: ReefOrganismRecord;
  readonly seed: number;
  readonly sizeM: Metres;
  readonly level: number;
  readonly hueIndex?: number;
  readonly env?: GrowthEnv;
  readonly state?: ColonyState;
  readonly swell?: SwellSpec;
  readonly phase01?: UnitInterval;
  readonly depthM?: Metres;
}

export const FAR_CELLS: readonly number[] = [0, 0, 0, 22, 10, 5];

const SHARED_PIECES = new WeakMap<Scene, Map<string, number>>();

export function sharedPieces(scene: Scene): Map<string, number> {
  let map = SHARED_PIECES.get(scene);
  if (!map) {
    map = new Map();
    SHARED_PIECES.set(scene, map);
  }
  return map;
}

function cachedPiece(scene: Scene, name: string, make: () => Mesh): number {
  const map = sharedPieces(scene);
  let id = map.get(name);
  if (id === undefined) {
    id = scene.add(make());
    map.set(name, id);
  }
  return id;
}

const mixVec3 = (a: Vector3, b: Vector3, t: number): Vector3 => [
  mix(a[0], b[0], t),
  mix(a[1], b[1], t),
  mix(a[2], b[2], t),
];

const finishColony = (
  scene: Scene,
  meshes: readonly Mesh[],
  parts: Part[],
  radiusM: Metres,
  heightM: Metres,
  kind: string,
): GrownColony => {
  for (const m of meshes) parts.unshift({ mesh: scene.add(m), m: UNIT });
  let triangles = 0;
  for (const part of parts) triangles += scene.mesh[part.mesh!]!.nt;
  return { parts, radiusM, heightM, triangles, kind };
};

export const turfMaterial = (scene: Scene): number =>
  stuff(scene, 'turf', () => ({
    base: BASE.rock,
    p1: times(PIG.brown, 0.36),
    p2: times(PIG.green, 0.22),
    rough: 1,
    bump: 0.75,
    fine: 420,
    skin: 2,
    mfp: 0,
  }));

export const crustMaterial = (scene: Scene): number =>
  stuff(scene, 'pinkcrust', () => ({
    base: BASE.skeleton,
    p1: PIG.pinkcrust,
    p2: times(PIG.brown, 0.4),
    rough: 0.9,
    bump: 0.35,
    fine: 160,
    skin: 2,
    mfp: 0.0006,
  }));

export function coralFlesh(hue: HueRecord, overrides: Partial<Stuff> = {}): Stuff {
  const hostPigment = hue.customHostPigment ?? PIG[hue.host ?? 'none'];
  const fluoEntry = FLUO[hue.fluo ?? 'none'];
  return {
    base: BASE.skeleton,
    p1: PIG.algae,
    p2: hostPigment,
    fluo: { ex: fluoEntry.ex, em: times(fluoEntry.em, hue.glow ?? 0) },
    mfp: 0.0011,
    rough: 0.7,
    f0: 0.0012,
    bump: 0.16,
    fine: 900,
    ...overrides,
  };
}

// source: Kaandorp et al. 2005 flow-modulated branching morphology; legacy reef-life/coral.ts
export function shapedCoral(coral: CoralRecord, env: GrowthEnv): CoralRecord {
  const flowDelta = env.flow - 0.45;
  const lightDelta = Math.log(Math.max(env.light, 0.01) / 0.4);
  const scaleOf = (x: number): number => Math.exp(x);
  const flattensInDim = coral.form === 'plate' || coral.form === 'mound' || coral.form === 'stars' || coral.form === 'brain';
  return {
    ...coral,
    tallRatio: coral.tallRatio * scaleOf(-0.75 * flowDelta + (flattensInDim ? 0.22 * Math.min(lightDelta, 0.6) : -0.08 * lightDelta)),
    ...coral.tipM !== undefined && { tipM: coral.tipM * scaleOf(0.55 * flowDelta) },
    ...coral.thickM !== undefined && { thickM: coral.thickM * scaleOf(0.95 * flowDelta) },
    ...coral.gapM !== undefined && { gapM: coral.gapM * scaleOf(-0.45 * flowDelta - 0.14 * Math.min(lightDelta, 0.8)) },
    ...coral.lumps !== undefined && { lumps: coral.lumps * scaleOf(0.25 * lightDelta) },
  };
}

// source: Merks et al. 2004, Filatov et al. 2010 tip-spacing branching rule; legacy reef-life/coral.ts
export function growBranchSkeleton(coral: CoralRecord, rng: Rand, sizeM: Metres): BranchLimb[] {
  const isFlat = coral.form === 'table';
  const radiusM = sizeM / 2;
  const heightM = sizeM * coral.tallRatio;
  const gapM = coral.gapM!;
  const stepM = gapM * 0.24;
  const grid = new Map<number, [Vector3, number, number][]>();
  const hashCell = (a: number, b: number, d: number): number => (a + 512) * 1048576 + (b + 512) * 1024 + d + 512;
  const cellOf = (p: Vector3): [number, number, number] => [
    Math.floor(p[0] / gapM),
    Math.floor(p[1] / gapM),
    Math.floor(p[2] / gapM),
  ];
  const branches: { points: Vector3[]; from: number; at: number; order: number }[] = [];
  const tips: { limbIndex: number; dir: Vector3; sinceM: number; nextForkM: number }[] = [];
  const forkRad = coral.forkDeg! * Math.PI / 180;
  const putPoint = (p: Vector3, limbIndex: number, pointIndex: number): void => {
    const [cx, cy, cz] = cellOf(p);
    const key = hashCell(cx, cy, cz);
    const bucket = grid.get(key);
    if (bucket) bucket.push([p, limbIndex, pointIndex]);
    else grid.set(key, [[p, limbIndex, pointIndex]]);
  };
  const footM = isFlat ? Math.max(0.03, sizeM * 0.07) : sizeM * (0.16 + 0.14 * Math.min(1, coral.outPull! * 4));
  const startCount = isFlat ? coral.startBranches! : Math.min(180, Math.round(Math.max(coral.startBranches ?? 8, 2.6 * (footM / gapM) ** 2)));
  const riseM = isFlat ? heightM * 0.72 : 0;
  const leanOffset: Vector3 = [0.10 * rng.n() * sizeM, 0.10 * rng.n() * sizeM, 0];
  for (let i = 0; i < startCount; i++) {
    const angle = i * GOLD + 0.3 * rng.n();
    const frac = Math.sqrt((i + 0.5) / startCount);
    const r = footM * frac;
    const p0: Vector3 = [r * Math.cos(angle), r * Math.sin(angle), isFlat ? riseM : -0.03];
    const dir = unit(
      isFlat
        ? [Math.cos(angle), Math.sin(angle), 0.22]
        : [Math.cos(angle) * frac * 1.25, Math.sin(angle) * frac * 1.25, 1.0 - 0.45 * frac],
    );
    branches.push({
      points: isFlat ? [[p0[0] * 0.2, p0[1] * 0.2, -0.02], [p0[0] * 0.55, p0[1] * 0.55, riseM * 0.55], p0] : [p0],
      from: -1,
      at: 0,
      order: 0,
    });
    tips.push({ limbIndex: i, dir, sinceM: 0, nextForkM: gapM * (0.35 + 0.6 * rng.u()) });
    putPoint(p0, i, 0);
  }
  const envelope = (p: Vector3): number => {
    const x = p[0] - leanOffset[0] * p[2] / heightM;
    const y = p[1] - leanOffset[1] * p[2] / heightM;
    const angle = Math.atan2(y, x);
    const radialBound = radiusM * (1 + 0.16 * noise(Math.cos(angle) * 1.3, Math.sin(angle) * 1.3, 5, rng.s & 1023));
    return isFlat ? Math.hypot(p[0], p[1]) / radialBound : Math.hypot(x / radialBound, y / radialBound, p[2] / heightM);
  };
  for (let iter = 0; iter < 420 && tips.length; iter++) {
    for (let ti = tips.length - 1; ti >= 0; ti--) {
      const tip = tips[ti]!;
      const limb = branches[tip.limbIndex]!;
      const pos = limb.points[limb.points.length - 1]!;
      const [cx, cy, cz] = cellOf(pos);
      let push: Vector3 = [0, 0, 0];
      let nearestM = 1e9;
      for (let a = -1; a < 2; a++) {
        for (let b = -1; b < 2; b++) {
          for (let e = -1; e < 2; e++) {
            for (const [otherPos, otherLimb, otherIdx] of grid.get(hashCell(cx + a, cy + b, cz + e)) ?? []) {
              if (otherLimb === tip.limbIndex && limb.points.length - otherIdx < 7) continue;
              if (otherLimb === limb.from && Math.abs(otherIdx - limb.at) < 5 && limb.points.length < 7) continue;
              if (branches[otherLimb]!.from === tip.limbIndex && Math.abs(limb.points.length - branches[otherLimb]!.at) < 5) continue;
              if (branches[otherLimb]!.from === limb.from && branches[otherLimb]!.at === limb.at && limb.from >= 0 && limb.points.length < 6) continue;
              const delta = sub(pos, otherPos);
              const dist = len(delta);
              if (dist > gapM * 1.15 || dist < 1e-9) continue;
              push = mad(push, delta, (1 / dist) * (1 - dist / (gapM * 1.15)));
              if (dot(delta, tip.dir) < 0.3 * dist) nearestM = Math.min(nearestM, dist);
            }
          }
        }
      }
      const outward = unit([pos[0], pos[1], 0]);
      const upTerm = isFlat
        ? (riseM + 0.10 * Math.hypot(pos[0], pos[1]) + 0.012 * noise(pos[0] * 9, pos[1] * 9, 0, 3) - pos[2]) * 7
        : coral.upPull! * 0.6;
      let dir = unit(add(
        add(tip.dir, scale(push, 0.55)),
        add(
          [outward[0] * coral.outPull! * 0.35, outward[1] * coral.outPull! * 0.35, upTerm],
          [coral.wander! * rng.n(), coral.wander! * rng.n(), coral.wander! * rng.n() * (isFlat ? 0.4 : 0.8)],
        ),
      ));
      if (isFlat) dir = unit([dir[0], dir[1], dir[2] * 0.6]);
      if (!isFlat && pos[2] < 0.012 && dir[2] < 0.12) dir = unit([dir[0], dir[1], 0.12]);
      const envVal = envelope(mad(pos, dir, stepM));
      if (nearestM < gapM * (isFlat ? 0.30 : 0.40) || envVal > 0.94 + 0.10 * rng.u() || branches.length > 2600) {
        tips.splice(ti, 1);
        continue;
      }
      const nextPos = mad(pos, dir, stepM * (0.9 + 0.2 * rng.u()));
      limb.points.push(nextPos);
      putPoint(nextPos, tip.limbIndex, limb.points.length - 1);
      tip.dir = dir;
      tip.sinceM += stepM;
      if (tip.sinceM > tip.nextForkM && limb.points.length > 2) {
        const [bx, by] = basis(dir);
        const roll = rng.u() * TAU;
        const sideAxis = isFlat ? unit(cross(dir, [0, 0, 1])) : bx;
        const sideSign = isFlat ? (rng.u() < 0.5 ? 1 : -1) : Math.cos(roll);
        const childDir = unit(add(
          scale(dir, Math.cos(forkRad * 0.72)),
          add(
            scale(sideAxis, Math.sin(forkRad * 0.72) * sideSign),
            scale(isFlat ? [0, 0, 1] as Vector3 : by, isFlat ? 0 : Math.sin(forkRad * 0.72) * Math.sin(roll)),
          ),
        ));
        tip.dir = unit(add(dir, scale(childDir, -0.35)));
        branches.push({ points: [nextPos], from: tip.limbIndex, at: limb.points.length - 1, order: limb.order + 1 });
        tips.push({ limbIndex: branches.length - 1, dir: childDir, sinceM: 0, nextForkM: gapM * (0.55 + 0.8 * rng.u()) });
        tip.sinceM = 0;
        tip.nextForkM = gapM * (0.55 + 0.8 * rng.u());
      }
    }
  }
  const out: BranchLimb[] = branches.map(limb => ({
    points: limb.points,
    radiiM: limb.points.map(() => 0),
    tipDistM: limb.points.map(() => 0),
    order: limb.order,
  }));
  for (let i = branches.length - 1; i >= 0; i--) {
    const limb = out[i]!;
    const count = limb.points.length;
    let tipDist = limb.tipDistM[count - 1]!;
    for (let j = count - 1; j >= 0; j--) {
      if (j < count - 1) tipDist += len(sub(limb.points[j + 1]!, limb.points[j]!));
      tipDist = Math.max(tipDist, limb.tipDistM[j]!);
      limb.tipDistM[j] = tipDist;
      const rawRad = coral.tipM! * (0.74 + 0.26 * smooth(0, 3 * coral.tipM!, tipDist))
        + coral.thickM! * 0.42 * Math.max(0, tipDist) ** 1.25;
      limb.radiiM[j] = Math.min(rawRad, isFlat ? 0.010 + 0.45 * footM * smooth(sizeM * 0.38, sizeM * 0.56, tipDist) : gapM * 0.62);
    }
    const meta = branches[i]!;
    if (meta.from >= 0) {
      const parent = out[meta.from]!;
      parent.tipDistM[meta.at] = Math.max(parent.tipDistM[meta.at]!, limb.tipDistM[0]!);
    }
  }
  return out.filter(limb => limb.points.length > 1 && (isFlat || limb.order > 0 || limb.tipDistM[0]! > gapM * 1.6 + 0.03));
}

function tubeCupMesh(mat: number, fine: number, variant: number): Mesh {
  const mesh = new Mesh();
  const sides = [10, 6, 4][fine]!;
  const length = 1.0 + 0.35 * variant;
  lathe(
    mesh,
    fine > 1
      ? [[0.52, -0.2, 0.8], [0.44, length, 0.45], [0.05, length - 0.25, 1.5]]
      : [
          [0.56, -0.25, 0.85], [0.50, 0.35 * length, 0.75], [0.46, 0.8 * length, 0.55],
          [0.38, length, 0.42], [0.28, 0.97 * length, 0.55], [0.22, 0.72 * length, 1.3], [0.0, 0.6 * length, 1.7],
        ],
    sides,
    mat,
    {
      warp: (a, i, r, z) => {
        const septal = i >= 5 && fine < 1 ? 1 + 0.25 * Math.cos(6 * a) : 1;
        return [r * septal * Math.cos(a), r * septal * Math.sin(a), z * (z > 0 ? 1 - 0.32 * Math.cos(a) * (z / length) : 1)];
      },
    },
  );
  return mesh;
}

function ringCupMesh(mat: number, fine: number, variant: number): Mesh {
  const mesh = new Mesh();
  const septa = 12;
  const sides = [48, 14, 8][fine]!;
  const oval = 1 + 0.16 * variant;
  lathe(
    mesh,
    fine > 1
      ? [[0.56, -0.12], [0.42, 0.16, 0.7], [0.2, -0.02, 1.3], [0, -0.04, 1.4]]
      : [
          [0.62, -0.14, 1], [0.53, 0.06, 0.95], [0.45, 0.17, 0.65], [0.37, 0.18, 0.6],
          [0.29, 0.06, 1.0], [0.20, -0.04, 1.25], [0.12, -0.05, 1.3], [0.06, 0.0, 1.1], [0, 0.02, 1.0],
        ],
    sides,
    mat,
    {
      warp: (a, i, r, z) => {
        const s = fine > 0 ? 0 : i > 0 && i < 7 ? 0.5 + 0.5 * Math.cos(2 * septa * a) : 0;
        const amp = i === 1 ? 0.03 : i === 2 || i === 3 ? 0.055 : 0.10;
        return [r * Math.cos(a) * oval, r * Math.sin(a) / oval, z + s * amp];
      },
    },
  );
  return mesh;
}

function wartCupMesh(mat: number, fine: number): Mesh {
  const mesh = new Mesh();
  lathe(
    mesh,
    fine > 1
      ? [[0.55, -0.2], [0.38, 0.42, 0.85], [0, 0.62, 0.6]]
      : [[0.62, -0.25], [0.52, 0.12], [0.42, 0.42, 0.9], [0.24, 0.62, 0.7], [0, 0.70, 0.6]],
    fine > 1 ? 5 : 9,
    mat,
    {
      warp: (a, i, r, z) => {
        const factor = 1 + 0.10 * Math.cos(3 * a + 1) + (i === 2 ? 0.08 * Math.cos(7 * a) : 0);
        return [r * factor * Math.cos(a), r * factor * Math.sin(a), z];
      },
    },
  );
  return mesh;
}

// source: Wallace et al. 2012 Acropora hyacinthus table sprigs (2.5-4.9 mm thick, <25 mm long)
export const TABLE_SPRIG_RADIUS_M: Metres = 0.0024;

function tableSprigMesh(cupMat: number, bodyMat: number, variant: number, fine: number, hue: HueRecord): Mesh {
  const mesh = new Mesh();
  const rng = new Rand(variant * 31 + 7);
  const branches = fine > 1 ? 1 : 2 + Math.floor(rng.u() * 2);
  const sides = fine > 1 ? 5 : 9;
  for (let b = 0; b < branches; b++) {
    const lengthM = (0.020 + 0.012 * rng.u()) * (b ? 0.6 : 1);
    const angle = rng.u() * TAU;
    const dir = unit(b ? [0.42 * Math.cos(angle), 0.42 * Math.sin(angle), 1] : [0.12 * rng.n(), 0.12 * rng.n(), 1]);
    const pts: Vector3[] = [];
    const radii: number[] = [];
    const segs = fine > 1 ? 2 : 6;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      pts.push([dir[0] * lengthM * t, dir[1] * lengthM * t, (b ? 0.005 : -0.004) + dir[2] * lengthM * t]);
      radii.push(TABLE_SPRIG_RADIUS_M * (1 - 0.35 * t));
    }
    const algae = hue.algae ?? 1;
    const colAt = (t: number): Vector3 => [
      algae * (1 - (hue.pale ?? 0.4) * smooth(0.5, 1, t)),
      (hue.all ?? 0) + (hue.tip ?? 0) * smooth(0.5, 1, t),
      1,
    ];
    pipe(mesh, pts, radii, sides, fine > 1 ? bodyMat : cupMat, i => colAt(i / segs));
    if (fine < 2) {
      const cupCount = lengthM / 0.00042;
      for (let i = 0; i < cupCount; i++) {
        const t = 0.1 + 0.85 * (i + 0.5) / cupCount;
        const twist = i * GOLD;
        const [bx, by] = basis(dir);
        const out = add(scale(bx, Math.cos(twist)), scale(by, Math.sin(twist)));
        const pos = mad(
          [dir[0] * lengthM * t, dir[1] * lengthM * t, (b ? 0.005 : -0.004) + dir[2] * lengthM * t],
          out,
          0.0021 * (1 - 0.35 * t),
        );
        mesh.add(tubeCupMesh(cupMat, fine ? 2 : 1, 0.5), along(unit(add(out, scale(dir, 0.95))), dir, pos, 0.00165), colAt(t));
      }
    }
  }
  return mesh;
}

function voronoiCells(
  points: readonly Vector3[],
  normals: readonly Vector3[],
  liveMask: Uint8Array,
  cellWidthM: Metres,
  ribs: number,
  rng: Rand,
): { readonly wall: Float32Array; readonly rib: Float32Array } {
  const candidates: SurfacePoint[] = [];
  for (let i = 0; i < points.length; i++) {
    if (liveMask[i]) candidates.push({ p: points[i]!, n: normals[i]!, tipM: 0, tag: i, dir: [0, 0, 1], radiusM: 0 });
  }
  const seeds = spreadSurfacePoints(candidates, rng, () => cellWidthM * 0.86);
  const invCell = 1 / cellWidthM;
  const grid = new Map<number, number[]>();
  const hashCoord = (cx: number, cy: number, cz: number): number =>
    (cx + 2048) + (cy + 2048) * 4096 + (cz + 2048) * 16777216;
  const wall = new Float32Array(points.length).fill(-1);
  const rib = new Float32Array(points.length);
  const nSeeds = seeds.length;
  const sx = new Float64Array(nSeeds);
  const sy = new Float64Array(nSeeds);
  const sz = new Float64Array(nSeeds);
  const sumX = new Float64Array(nSeeds);
  const sumY = new Float64Array(nSeeds);
  const sumZ = new Float64Array(nSeeds);
  const sumN = new Int32Array(nSeeds);
  const bxArr: Vector3[] = new Array(nSeeds);
  const byArr: Vector3[] = new Array(nSeeds);
  for (let i = 0; i < nSeeds; i++) {
    const s = seeds[i]!;
    sx[i] = s.p[0];
    sy[i] = s.p[1];
    sz[i] = s.p[2];
    const [bx, by] = basis(s.n);
    bxArr[i] = bx;
    byArr[i] = by;
  }
  for (let iter = 0; iter < 3; iter++) {
    grid.clear();
    sumX.fill(0);
    sumY.fill(0);
    sumZ.fill(0);
    sumN.fill(0);
    for (let i = 0; i < nSeeds; i++) {
      const k = hashCoord(Math.floor(sx[i]! * invCell), Math.floor(sy[i]! * invCell), Math.floor(sz[i]! * invCell));
      const list = grid.get(k);
      if (list) list.push(i);
      else grid.set(k, [i]);
    }
    for (let ci = 0; ci < candidates.length; ci++) {
      const pt = candidates[ci]!;
      const px = pt.p[0];
      const py = pt.p[1];
      const pz = pt.p[2];
      const cx0 = Math.floor(px * invCell);
      const cy0 = Math.floor(py * invCell);
      const cz0 = Math.floor(pz * invCell);
      let d1Sq = 1e18;
      let d2Sq = 1e18;
      let id1 = -1;
      let id2 = -1;
      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          for (let oz = -1; oz <= 1; oz++) {
            const list = grid.get(hashCoord(cx0 + ox, cy0 + oy, cz0 + oz));
            if (!list) continue;
            for (let li = 0; li < list.length; li++) {
              const idx = list[li]!;
              const dx = px - sx[idx]!;
              const dy = py - sy[idx]!;
              const dz = pz - sz[idx]!;
              const distSq = dx * dx + dy * dy + dz * dz;
              if (distSq < d1Sq) {
                d2Sq = d1Sq;
                id2 = id1;
                d1Sq = distSq;
                id1 = idx;
              } else if (distSq < d2Sq) {
                d2Sq = distSq;
                id2 = idx;
              }
            }
          }
        }
      }
      if (id1 < 0) continue;
      sumX[id1]! += px;
      sumY[id1]! += py;
      sumZ[id1]! += pz;
      sumN[id1]!++;
      if (iter === 2) {
        let edgeDist = 0;
        if (id2 >= 0) {
          const sdx = sx[id1]! - sx[id2]!;
          const sdy = sy[id1]! - sy[id2]!;
          const sdz = sz[id1]! - sz[id2]!;
          edgeDist = (d2Sq - d1Sq) / Math.max(1e-9, 2 * Math.hypot(sdx, sdy, sdz));
        }
        wall[pt.tag] = 1 - 2 * Math.min(1, edgeDist / (0.40 * cellWidthM));
        const rx = px - sx[id1]!;
        const ry = py - sy[id1]!;
        const rz = pz - sz[id1]!;
        const bx = bxArr[id1]!;
        const by = byArr[id1]!;
        rib[pt.tag] = Math.cos(ribs * Math.atan2(rx * by[0] + ry * by[1] + rz * by[2], rx * bx[0] + ry * bx[1] + rz * bx[2]) + id1);
      }
    }
    if (iter < 2) {
      for (let i = 0; i < nSeeds; i++) {
        const cnt = sumN[i]!;
        if (cnt > 0) {
          sx[i] = sumX[i]! / cnt;
          sy[i] = sumY[i]! / cnt;
          sz[i] = sumZ[i]! / cnt;
        }
      }
    }
  }
  return { wall, rib };
}

function valleySeptaCombs(
  points: readonly Vector3[],
  normals: readonly Vector3[],
  valleyVal: Float32Array,
  neighbours: Int32Array,
  septaPerM: number,
  seed: number,
  liveMask: Uint8Array,
): Float32Array {
  const count = points.length;
  const windowM = 2 / septaPerM * 1.7;
  const grid = new Map<string, number[]>();
  const sum = new Float32Array(count);
  const weight = new Float32Array(count);
  const rng = new Rand(seed + 5);
  const tangents: Vector3[] = new Array(count);
  for (let i = 0; i < count; i++) {
    if (!liveMask[i]) continue;
    let grad: Vector3 = [0, 0, 0];
    for (let k = 0; k < 6; k++) {
      const nb = neighbours[6 * i + k]!;
      grad = mad(grad, sub(points[nb]!, points[i]!), valleyVal[nb]! - valleyVal[i]!);
    }
    tangents[i] = unit(cross(normals[i]!, grad));
    const p = points[i]!;
    const key = `${Math.floor(p[0] / windowM)},${Math.floor(p[1] / windowM)},${Math.floor(p[2] / windowM)}`;
    const list = grid.get(key);
    if (list) list.push(i);
    else grid.set(key, [i]);
  }
  for (const [key, list] of grid) {
    const coords = key.split(',').map(Number);
    for (let q = 0; q < 2; q++) {
      const origin = list[Math.floor(rng.u() * list.length)]!;
      const tangent = tangents[origin]!;
      const pos = points[origin]!;
      const phaseRad = rng.u() * TAU;
      for (let a = -1; a < 2; a++) {
        for (let b = -1; b < 2; b++) {
          for (let d = -1; d < 2; d++) {
            for (const i of grid.get(`${coords[0]! + a},${coords[1]! + b},${coords[2]! + d}`) ?? []) {
              const delta = sub(points[i]!, pos);
              const rSq = dot(delta, delta) / (windowM * windowM);
              if (rSq > 1) continue;
              const kernel = (1 - rSq) ** 2;
              sum[i]! += kernel * Math.cos(TAU * septaPerM / 2 * dot(delta, tangent) + phaseRad);
              weight[i]! += kernel * kernel;
            }
          }
        }
      }
    }
  }
  for (let i = 0; i < count; i++) {
    sum[i] = weight[i]! > 0 ? Math.tanh(1.6 * sum[i]! / Math.sqrt(weight[i]!)) : 0;
  }
  return sum;
}

function scatterMeshPoints(mesh: Mesh, gapM: Metres, rng: Rand): SurfacePoint[] {
  const out: SurfacePoint[] = [];
  const totalArea = mesh.area(() => true);
  const sampleCount = Math.min(260000, Math.round(totalArea / (gapM * gapM) * 6));
  const triCount = mesh.nt;
  const cumulative = new Float64Array(triCount);
  let sumArea = 0;
  for (let i = 0; i < triCount; i++) {
    const p = mesh.at(mesh.f.a[3 * i]!);
    const q = mesh.at(mesh.f.a[3 * i + 1]!);
    const r = mesh.at(mesh.f.a[3 * i + 2]!);
    const cr = cross(sub(q, p), sub(r, p));
    sumArea += Math.hypot(cr[0], cr[1], cr[2]) / 2;
    cumulative[i] = sumArea;
  }
  let triIdx = 0;
  for (let i = 0; i < sampleCount; i++) {
    const target = (i + rng.u()) / sampleCount * sumArea;
    while (triIdx < triCount - 1 && cumulative[triIdx]! < target) triIdx++;
    const verts = [mesh.f.a[3 * triIdx]!, mesh.f.a[3 * triIdx + 1]!, mesh.f.a[3 * triIdx + 2]!];
    const u = Math.sqrt(rng.u());
    const v = rng.u();
    const weights = [1 - u, u * (1 - v), u * v];
    const p: Vector3 = [0, 0, 0];
    const n: Vector3 = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      for (let c = 0; c < 3; c++) {
        p[c]! += weights[k]! * mesh.p.a[3 * verts[k]! + c]!;
        n[c]! += weights[k]! * mesh.q.a[3 * verts[k]! + c]!;
      }
    }
    if (p[2] > 0) out.push({ p, n: unit(n), tipM: 0.05, tag: 0, dir: [0, 0, 1], radiusM: 0 });
  }
  return spreadSurfacePoints(out, rng, () => gapM * 0.93);
}

function plateSheetMesh(
  mesh: Mesh,
  rng: Rand,
  sizeM: Metres,
  baseZM: Metres,
  yawRad: number,
  topMat: number,
  underMat: number,
  colourAtRim: (distToRimM: Metres) => Vector3,
  fine: number,
  seed: number,
  waviness: number,
): void {
  const angleSteps = fine > 1 ? 40 : 150;
  const radialSteps = fine > 1 ? 9 : 34;
  const spanRad = 2.0 + 2.6 * rng.u();
  const radiusM = sizeM * 0.52;
  const tiltUp = 0.20 + 0.35 * rng.u();
  const topPts: Vector3[] = [];
  const botPts: Vector3[] = [];
  const rimDist: number[] = [];
  const rimRadius = (a: number): number =>
    radiusM
    * (0.80 + 0.20 * noise(Math.cos(a) * 1.4, Math.sin(a) * 1.4, seed, 11) + 0.10 * noise(Math.cos(a) * 4.5, Math.sin(a) * 4.5, seed, 12))
    * smooth(0, 0.5, Math.min(a - yawRad + spanRad / 2 + 0.05, spanRad / 2 + 0.05 - a + yawRad) / 0.8 + 0.12);
  for (let i = 0; i <= radialSteps; i++) {
    for (let k = 0; k <= angleSteps; k++) {
      const t = i / radialSteps;
      const a = yawRad - spanRad / 2 + spanRad * k / angleSteps;
      const maxR = rimRadius(a);
      const r = 0.02 + (maxR - 0.02) * t;
      const x = r * Math.cos(a);
      const y = r * Math.sin(a);
      const z = baseZM
        + tiltUp * r * (0.35 + 0.9 * t)
        + waviness * 0.055 * sizeM * t * t * noise(Math.cos(a) * 2.6, Math.sin(a) * 2.6, seed, 13)
        + 0.0022 * Math.sin(r * 260 + 2 * noise(x * 14, y * 14, 0, seed)) * smooth(0, 0.3, t)
        + 0.0016 * noise(x * 120, y * 120, 0, seed);
      topPts.push([x, y, z]);
      rimDist.push((1 - t) * maxR);
      botPts.push([x, y, z - 0.0035 - 0.010 * (1 - t) - (t > 0.97 ? -0.0012 : 0)]);
    }
  }
  const stride = angleSteps + 1;
  const topFaces: number[] = [];
  for (let i = 0; i < radialSteps; i++) {
    for (let k = 0; k < angleSteps; k++) {
      const a = i * stride + k;
      topFaces.push(a, a + stride, a + stride + 1, a, a + stride + 1, a + 1);
    }
  }
  const botFaces = topFaces.map((_, i) => topFaces[i - i % 3 + 2 - i % 3]!);
  const topNorms = shade(topPts, topFaces);
  const botNorms = shade(botPts, botFaces);
  const topBase = mesh.nv;
  topPts.forEach((p, i) => mesh.vert(p, topNorms[i]!, 0, 0, colourAtRim(rimDist[i]!)));
  const botBase = mesh.nv;
  botPts.forEach((p, i) => mesh.vert(p, botNorms[i]!, 0, 0, colourAtRim(0.05)));
  for (let i = 0; i < topFaces.length; i += 3) {
    mesh.tri(topBase + topFaces[i]!, topBase + topFaces[i + 1]!, topBase + topFaces[i + 2]!, topMat);
    mesh.tri(botBase + botFaces[i]!, botBase + botFaces[i + 1]!, botBase + botFaces[i + 2]!, underMat);
  }
  const seam = (a: number, b: number): void => {
    mesh.tri(topBase + a, botBase + a, botBase + b, topMat);
    mesh.tri(topBase + a, botBase + b, topBase + b, topMat);
  };
  for (let k = 0; k < angleSteps; k++) seam(radialSteps * stride + k, radialSteps * stride + k + 1);
  for (let i = 0; i < radialSteps; i++) {
    seam(i * stride, (i + 1) * stride);
    seam(i * stride + angleSteps, (i + 1) * stride + angleSteps);
  }
}

export function buildCoralColony(
  scene: Scene,
  coralBase: CoralRecord,
  seed: number,
  sizeM: Metres,
  env: GrowthEnv = { light: 0.45, flow: 0.45 },
  fine = 0,
  state: ColonyState = {},
  hueOverride?: number,
): GrownColony {
  const coral = shapedCoral(coralBase, env);
  const rng = new Rand(seed * 7919 + 13);
  const defaultHueIndex = Math.floor(rng.u() * coral.hues.length);
  const hueIndex = hueOverride !== undefined ? ((hueOverride % coral.hues.length) + coral.hues.length) % coral.hues.length : defaultHueIndex;
  const hue = coral.hues[hueIndex]!;
  const cup = coral.cup;
  const isPit = cup?.kind === 'pit';
  const vary = 0.86 + 0.28 * rng.u();
  const bleachShare = sat(state.bleach ?? 0);
  // source: legacy reef-life/reef-life.md bleaching removes 93% of algae and most host pigment while leaving glow
  const algaeRetained = 1 - 0.93 * bleachShare;
  const relief = fine >= 2 || isPit;
  const deadShare = state.dead ?? 0.12 * rng.u();
  const liveMat = stuff(scene, `${coral.name}-${hueIndex}-${relief ? 'relief' : 'flesh'}`, () =>
    coralFlesh(
      hue,
      relief && cup
        ? { skin: 4, fine: 1 / cup.gapM * 0.95, bump: cup.kind === 'tube' || cup.kind === 'wart' ? 0.75 : 0.7 }
        : { bump: 0.12 },
    ),
  );
  const cupMat = stuff(scene, `${coral.name}-${hueIndex}-cup`, () => coralFlesh(hue, { bump: 0.08 }));
  const overMat = turfMaterial(scene);
  const pinkMat = crustMaterial(scene);
  const meshes: Mesh[] = [];
  const parts: Part[] = [];
  let heightM = 0;
  let radiusM = 0;

  const paintVertex = (tipDistM: number, normal: Vector3, pos: Vector3, tipZoneM = 0.014): Vector3 => {
    const tipFactor = Math.exp(-tipDistM / tipZoneM);
    const blotch = 0.10 * noise(pos[0] * 16, pos[1] * 16, pos[2] * 16, seed)
      + 0.05 * noise(pos[0] * 70, pos[1] * 70, pos[2] * 70, seed);
    const shadeFactor = 1 - 0.28 * smooth(0.1, -0.7, normal[2]);
    return [
      (hue.algae ?? 1) * vary * algaeRetained * shadeFactor * (1 + blotch) * (1 - (hue.pale ?? 0.4) * tipFactor),
      ((hue.all ?? 0) + (hue.tip ?? 0) * tipFactor) * (0.25 + 0.75 * algaeRetained) * shadeFactor * (1 + blotch),
      0.7 + 0.5 * tipFactor + 0.6 * bleachShare,
    ];
  };

  const isDeadAt = (p: Vector3, zM: number, tipDistM: number, reachM: number): boolean =>
    tipDistM / Math.max(reachM, 1e-6)
    + 0.22 * noise(p[0] * 21, p[1] * 21, p[2] * 21, seed + 5)
    + 0.35 * noise(p[0] * 5, p[1] * 5, p[2] * 5, seed + 6) * (deadShare > 0.05 ? 1 : 0.2)
    > 1.28 - 1.1 * deadShare - (zM < 0.01 ? 0.5 : 0);

  const cutPlanes: [Vector3, Vector3][] = [];
  if (state.broken && state.broken > 0) {
    const cutCount = Math.ceil(state.broken * 5);
    for (let i = 0; i < cutCount; i++) {
      const angle = rng.u() * TAU;
      const radial = sizeM * (0.10 + 0.22 * rng.u());
      cutPlanes.push([
        [radial * Math.cos(angle), radial * Math.sin(angle), sizeM * coral.tallRatio * (0.2 + 0.4 * rng.u())],
        unit([Math.cos(angle) + 0.4 * rng.n(), Math.sin(angle) + 0.4 * rng.n(), 0.4 + 0.5 * rng.n()]),
      ]);
    }
  }
  const cutField = cutPlanes.length
    ? (p: Vector3): number => {
        let minDist = 1e9;
        for (const [origin, normal] of cutPlanes) {
          minDist = Math.min(minDist, -dot(sub(p, origin), normal) + 0.006 * noise(p[0] * 60, p[1] * 60, p[2] * 60, 3));
        }
        return minDist;
      }
    : undefined;

  const placeCups = (
    pts: readonly SurfacePoint[],
    allow: (pt: SurfacePoint) => boolean,
    shapes: readonly number[],
    widthM: number,
    tiltAlongDir: number,
  ): void => {
    for (const pt of pts) {
      if (!allow(pt)) continue;
      const axis = tiltAlongDir ? unit(add(pt.n, scale(pt.dir, tiltAlongDir))) : pt.n;
      const upRef: Vector3 = tiltAlongDir ? pt.dir : [rng.n(), rng.n(), rng.n()];
      const scaleM = widthM * (0.86 + 0.28 * rng.u());
      const mat4 = along(axis, upRef, pt.p, scaleM);
      const tint = paintVertex(pt.tipM, pt.n, pt.p);
      parts.push({ mesh: shapes[Math.floor(rng.u() * shapes.length)]!, m: mat4, tint: [tint[0], tint[1], tint[2]] });
    }
  };

  const cupShapes = (kind: 'tube' | 'ring' | 'wart'): number[] =>
    [0, 1, 2].map(v => cachedPiece(scene, `${coral.name}-${hueIndex}-${kind}-${fine}-${v}`, () => {
      const m = kind === 'tube' ? tubeCupMesh(cupMat, fine, v / 2) : kind === 'ring' ? ringCupMesh(cupMat, fine, v / 2) : wartCupMesh(cupMat, fine);
      for (let i = 0; i < m.nv; i++) m.c.a[3 * i + 1] = 0.8;
      return m;
    }));

  if (coral.form === 'bush' || coral.form === 'table') {
    const limbs = growBranchSkeleton(coral, rng, sizeM);
    const isFlat = coral.form === 'table';
    const maxHeightM = sizeM * coral.tallRatio;
    const radM = sizeM / 2;
    const maxReachM = Math.max(1e-4, ...limbs.map(l => l.tipDistM[0]!));
    const cellM = Math.max(
      [0.0011, 0.0017, 0.0032, 0.0075][fine]!,
      coral.tipM! * [0.24, 0.36, 0.62, 1.3][fine]!,
      sizeM / [420, 300, 150, 64][fine]!,
    ) * (isFlat ? 1.35 : 1);
    const field = new DistanceField(
      [-radM * 1.25, -radM * 1.25, -0.03],
      [radM * 1.25, radM * 1.25, maxHeightM * 1.12 + 0.02],
      cellM,
      Math.max(cellM * 0.9, coral.tipM! * 0.26),
    );
    for (const limb of limbs) {
      field.limb(limb.points, limb.radiiM.map(r => Math.max(r, field.cellM * 0.55)), limb.tipDistM, limb.order);
    }
    const zoneM = coral.tipM! * 3.4;
    const built = field.mesh({
      relief: (p, s) => 0.05 * coral.tipM! * noise(p[0] / coral.tipM! * 0.6, p[1] / coral.tipM! * 0.6, p[2] / coral.tipM! * 0.6, seed) * smooth(0, 0.02, s.tipM),
      cut: cutField,
      paint: q => paintVertex(q.tipM, q.n, q.p, zoneM),
      mat: q => isDeadAt(q.p, q.p[2], q.tipM, maxReachM)
        ? (noise(q.p[0] * 30, q.p[1] * 30, q.p[2] * 30, 8) > 0.5 && q.n[2] > -0.2 ? pinkMat : overMat)
        : liveMat,
    });
    meshes.push(built.mesh);
    if (cup && !isPit && fine < 2 && !isFlat) {
      const aliveAt = (q: SurfacePoint): boolean => !isDeadAt(q.p, q.p[2], q.tipM, maxReachM) && (!cutField || cutField(q.p) > 0.004);
      if (cup.kind === 'tube') {
        const radialPts = spreadSurfacePoints(built.points, rng, q => cup.gapM * (0.85 + 0.35 * sat(q.tipM / 0.05)));
        placeCups(radialPts, q => aliveAt(q) && dot(q.n, q.dir) < 0.8, cupShapes('tube'), cup.widthM * (cup.lift ?? 1), 1.15);
        const axialMesh = cupShapes('tube')[0]!;
        for (const limb of limbs) {
          const count = limb.points.length;
          if (count > 2 && limb.tipDistM[count - 1]! < 1e-6 && (!cutField || cutField(limb.points[count - 1]!) > 0)) {
            const d = unit(sub(limb.points[count - 1]!, limb.points[count - 2]!));
            parts.push({
              mesh: axialMesh,
              m: along(d, basis(d)[0], mad(limb.points[count - 1]!, d, limb.radiiM[count - 1]! * 0.75), cup.widthM * 1.45),
              tint: paintVertex(0, d, limb.points[count - 1]!, zoneM),
            });
          }
        }
      } else {
        placeCups(spreadSurfacePoints(built.points, rng, () => cup.gapM), aliveAt, cupShapes(cup.kind as 'wart'), cup.widthM, 0.25);
      }
    }
    if (isFlat && fine < 3) {
      const sprigMeshes = [0, 1, 2, 3, 4].map(v =>
        cachedPiece(scene, `${coral.name}-${hueIndex}-sprig-${fine}-${v}`, () => tableSprigMesh(cupMat, liveMat, v, fine, hue)),
      );
      const sprigCandidates: SurfacePoint[] = [];
      for (const limb of limbs) {
        for (let i = 0; i < limb.points.length; i++) {
          const pt = limb.points[i]!;
          if (Math.hypot(pt[0], pt[1]) > sizeM * 0.05) {
            sprigCandidates.push({
              p: mad(pt, [0, 0, 1], limb.radiiM[i]! * 0.9),
              n: [0, 0, 1],
              tipM: limb.tipDistM[i]!,
              tag: 0,
              dir: unit(sub(limb.points[Math.min(i + 1, limb.points.length - 1)]!, limb.points[Math.max(0, i - 1)]!)),
              radiusM: 0,
            });
          }
        }
      }
      for (const pt of spreadSurfacePoints(sprigCandidates, rng, () => 0.0118)) {
        const radialFrac = Math.hypot(pt.p[0], pt.p[1]) / radM;
        const axis = unit([
          pt.p[0] / radM * radialFrac * radialFrac * 0.6 + 0.08 * rng.n(),
          pt.p[1] / radM * radialFrac * radialFrac * 0.6 + 0.08 * rng.n(),
          1,
        ]);
        const scaleM = (0.75 + 0.5 * rng.u()) * (1.15 - 0.45 * radialFrac);
        if (cutField && cutField(pt.p) < 0) continue;
        parts.push({
          mesh: sprigMeshes[Math.floor(rng.u() * 5)]!,
          m: along(axis, [rng.n(), rng.n(), 0], pt.p, scaleM),
          tint: [vary * algaeRetained, 0.25 + 0.75 * algaeRetained, 1],
        });
      }
    }
    heightM = maxHeightM;
    radiusM = radM;
  } else if (coral.form === 'pillar') {
    const radM = sizeM / 2;
    const maxHeightM = sizeM * coral.tallRatio;
    const cellM = Math.max([0.004, 0.006, 0.011, 0.024][fine]!, sizeM / [260, 200, 120, 60][fine]!);
    const field = new DistanceField([-radM * 1.3, -radM * 1.3, -0.05], [radM * 1.3, radM * 1.3, maxHeightM * 1.25], cellM, 0.02);
    const spireCount = 5 + Math.floor(5 * rng.u());
    field.ball([0, 0, 0], [radM * 0.8, radM * 0.8, 0.10]);
    for (let i = 0; i < spireCount; i++) {
      const a = i * GOLD;
      const radial = radM * 0.72 * Math.sqrt((i + 0.3) / spireCount);
      const spireH = maxHeightM * (0.45 + 0.6 * rng.u()) * (1 - 0.3 * radial / radM);
      const pts: Vector3[] = [];
      const rads: number[] = [];
      const widthM = 0.045 + 0.02 * rng.u();
      for (let s = 0; s <= 9; s++) {
        const t = s / 9;
        pts.push([
          radial * Math.cos(a) * (1 + 0.25 * t) + 0.02 * noise(t * 3, i, 1, seed),
          radial * Math.sin(a) * (1 + 0.25 * t) + 0.02 * noise(t * 3, i, 7, seed),
          spireH * t - 0.02,
        ]);
        rads.push(widthM * (1.15 - 0.25 * t + 0.10 * noise(t * 5, i, 3, seed)) * (s === 9 ? 0.75 : 1));
      }
      field.limb(pts, rads, pts.map((_, s) => spireH * (1 - s / 9)));
    }
    const sick = 0.5 + 0.5 * rng.u();
    const built = field.mesh({
      relief: p => 0.0012 * noise(p[0] * 34, p[1] * 34, p[2] * 34, seed) + 0.002 * noise(p[0] * 90, p[1] * 90, p[2] * 90, seed),
      paint: q => paintVertex(0.03, q.n, q.p),
      mat: q => {
        const zFrac = q.p[2] / maxHeightM;
        const nVal = noise(q.p[0] * 3.1 / sizeM, q.p[1] * 3.1 / sizeM, q.p[2] * 3.1 / sizeM, seed + 2)
          + 0.4 * noise(q.p[0] * 22, q.p[1] * 22, q.p[2] * 22, seed);
        if (zFrac < 0.05 + 0.05 * nVal || nVal > 2.7 - 3.2 * deadShare * sick) {
          return noise(q.p[0] * 24, q.p[1] * 24, q.p[2] * 24, 5) > 0.55 ? pinkMat : overMat;
        }
        return liveMat;
      },
    });
    meshes.push(built.mesh);
    if (cup?.kind === 'crown' && fine < 2) {
      const fuzz = [0, 1].map(v =>
        cachedPiece(scene, `${coral.name}-${hueIndex}-fuzz-${v}-${fine}`, () =>
          crown(cupMat, { arms: 9, long: 0.9, fat: 0.05, bow: 0.5, body: 0.5, fine: 2, seed: v, col: [[1, 0.3, 1], [0.6, 0.2, 1]] }),
        ),
      );
      for (const q of spreadSurfacePoints(built.points, rng, () => Math.max(cup.gapM, 0.006), 60000)) {
        if (q.p[2] > 0.04) {
          parts.push({
            mesh: fuzz[rng.u() < 0.5 ? 0 : 1]!,
            m: along(q.n, [rng.n(), rng.n(), 0], q.p, cup.widthM * 1.8),
            tint: [(hue.algae ?? 1) * vary * algaeRetained, 0.4, 1],
          });
        }
      }
    }
    heightM = maxHeightM;
    radiusM = radM;
  } else if (coral.form === 'brain' || coral.form === 'stars' || coral.form === 'mound') {
    const valley = coral.valley;
    const subdiv = coral.form === 'brain'
      ? [sizeM > 0.5 ? 8 : 7, sizeM > 0.72 ? 8 : 7, 6, 5][fine]!
      : valley
        ? [sizeM > 0.32 ? 8 : 7, sizeM > 0.52 ? 8 : 7, 6, 5][fine]!
        : coral.form === 'mound'
          ? [7, 7, 6, 5][fine]!
          : [6, 6, 5, 4][fine]!;
    const globe = icoGlobe(subdiv);
    const vertCount = globe.directions.length;
    const radM = sizeM / 2;
    const domeH = sizeM * coral.tallRatio * 0.70;
    const pts: Vector3[] = [];
    const liveMask = new Uint8Array(vertCount);
    const knobs = coral.form === 'mound'
      ? Array.from({ length: Math.round(26 + 50 * rng.u()) }, (_, i) => {
          const z = 1 - 1.15 * (i + 0.5) / 60;
          const a = i * GOLD + 0.5 * rng.n();
          const r = Math.sqrt(Math.max(0, 1 - z * z));
          return unit([r * Math.cos(a) + 0.12 * rng.n(), r * Math.sin(a) + 0.12 * rng.n(), z + 0.1 * rng.n()]);
        })
      : [];
    const knobOffset = (d: Vector3): number => {
      if (!knobs.length) return 0;
      let a = 9;
      let b = 9;
      for (const k of knobs) {
        const distSq = (d[0] - k[0]) ** 2 + (d[1] - k[1]) ** 2 + (d[2] - k[2]) ** 2;
        if (distSq < a) {
          b = a;
          a = distSq;
        } else if (distSq < b) {
          b = distSq;
        }
      }
      const gap = Math.sqrt(b) - Math.sqrt(a);
      return 0.16 * gap / (0.12 + gap) - 0.5 * a * 0.3;
    };
    const lumps = coral.lumps ?? 0;
    const wobble = (d: Vector3): number =>
      1 + knobOffset(d)
      + (knobs.length ? 0.010 * noise(d[0] * 13, d[1] * 13, d[2] * 13, seed) + 0.0045 * noise(d[0] * 34, d[1] * 34, d[2] * 34, seed) : 0)
      + lumps * (0.30 * noise(d[0] * 1.5, d[1] * 1.5, d[2] * 1.5, seed) + 0.17 * noise(d[0] * 4, d[1] * 4, d[2] * 4, seed));
    for (let i = 0; i < vertCount; i++) {
      const d = globe.directions[i]!;
      const w = wobble(d) * 0.94;
      liveMask[i] = d[2] > -0.35 ? 1 : 0;
      pts.push([d[0] * radM * w, d[1] * radM * w, d[2] > 0 ? d[2] * domeH * w : d[2] * domeH * 0.35]);
    }
    const edgeM = Math.sqrt(4 * Math.PI * radM * Math.sqrt(radM * domeH) / vertCount) * 1.07;
    const baseNormals = shade(pts, globe.faces);
    let wallField: Float32Array | null = null;
    if (valley && edgeM < valley.widthM * 0.35 && coral.form === 'stars') {
      const cells = voronoiCells(pts, baseNormals, liveMask, valley.widthM, 17, rng);
      wallField = cells.wall;
      for (let i = 0; i < vertCount; i++) {
        const w = wallField[i]!;
        pts[i] = mad(pts[i]!, baseNormals[i]!, valley.widthM * (valley.heightRatio * (smooth(-1, 0.75, w) - 0.6) + 0.06 * cells.rib[i]! * smooth(-1, -0.3, w)));
      }
    } else if (valley && edgeM < valley.widthM * 0.35) {
      wallField = valleyMaze(globe.neighbours, liveMask, valley.widthM, edgeM, seed, i => pts[i]!);
      const septa = fine < 1 ? valleySeptaCombs(pts, baseNormals, wallField, globe.neighbours, valley.septaPerCm * 100, seed, liveMask) : null;
      for (let i = 0; i < vertCount; i++) {
        const val = wallField[i]!;
        const ridge = smooth(-0.55, 0.75, val);
        const tooth = septa ? septa[i]! * (0.35 + 0.65 * ridge) * 0.075 : 0;
        pts[i] = mad(pts[i]!, baseNormals[i]!, valley.widthM * (valley.heightRatio * (ridge - 0.5) + tooth));
      }
    }
    const finalNormals = shade(pts, globe.faces);
    const domeMesh = new Mesh();
    const deadZone = (p: Vector3): boolean =>
      p[2] < 0.03 * domeH + 0.012 * noise(p[0] * 30, p[1] * 30, 0, seed)
      || noise(p[0] * 2.4 / sizeM, p[1] * 2.4 / sizeM, p[2] * 2.4 / sizeM, seed + 2)
      + 0.35 * noise(p[0] * 30, p[1] * 30, p[2] * 30, seed) > 2.6 - 3.2 * deadShare;
    const mats = new Int32Array(vertCount);
    for (let i = 0; i < vertCount; i++) {
      const p = pts[i]!;
      const wall = wallField ? smooth(-0.4, 0.6, wallField[i]!) : 0.5;
      const tone = paintVertex(0.05, baseNormals[i]!, p);
      domeMesh.vert(
        p,
        finalNormals[i]!,
        0,
        0,
        wallField
          ? [tone[0] * (1.18 - 0.42 * wall), tone[1] * (0.8 + 0.4 * wall), tone[2] * (hue.fluo && hue.fluo !== 'none' ? 1.7 - 1.6 * wall : 1)]
          : tone,
      );
      mats[i] = deadZone(p) ? overMat : liveMat;
    }
    for (let i = 0; i < globe.faces.length; i += 3) {
      if (globe.directions[globe.faces[i]!]![2] > -0.3) {
        domeMesh.tri(globe.faces[i]!, globe.faces[i + 1]!, globe.faces[i + 2]!, mats[globe.faces[i]!]!);
      }
    }
    meshes.push(domeMesh);
    if (cup?.kind === 'ring' && fine < 2) {
      const cupPts = scatterMeshPoints(domeMesh, cup.gapM, rng);
      placeCups(cupPts, q => !deadZone(q.p), cupShapes('ring'), cup.widthM * 1.04, 0);
    }
    heightM = domeH;
    radiusM = radM;
  } else if (coral.form === 'plate') {
    const plateMesh = new Mesh();
    const tiers = 3 + Math.floor(4 * rng.u());
    const underMat = stuff(scene, `${coral.name}-under`, () => coralFlesh({ algae: 0.4 }, { base: BASE.skeleton, bump: 0.3, fine: 120 }));
    const waviness = coral.plateWaviness ?? 1.0;
    for (let i = 0; i < tiers; i++) {
      plateSheetMesh(
        plateMesh,
        rng,
        sizeM * (1 - 0.42 * i / tiers) * (0.75 + 0.25 * rng.u()),
        sizeM * coral.tallRatio * (i + 0.6) / tiers,
        i * 2.1 + 0.6 * rng.n(),
        liveMat,
        underMat,
        t => paintVertex(t, [0, 0, 1], [t * 9, i, 0], 0.016),
        fine,
        seed + i,
        waviness,
      );
    }
    meshes.push(plateMesh);
    heightM = sizeM * coral.tallRatio * 1.2;
    radiusM = sizeM / 2;
  } else if (coral.form === 'disc') {
    const discMesh = new Mesh();
    const septaCount = fine > 1 ? 24 : 96;
    const radialSteps = fine > 1 ? 10 : 30;
    const radM = sizeM / 2;
    const oval = 1 + 0.25 * rng.u();
    const phase = rng.u() * 9;
    const profile: [number, number][] = [[radM * 0.98, 0.004], [radM * 0.6, 0.012]];
    for (let i = 0; i <= radialSteps; i++) {
      const t = i / radialSteps;
      profile.push([radM * (1 - t), sizeM * coral.tallRatio * (0.16 + 0.62 * (1 - (1 - t) ** 2.2) - 0.34 * smooth(0.86, 1, t))]);
    }
    lathe(discMesh, profile, septaCount * (fine ? 2 : 6), liveMat, {
      warp: (a, i, r, z) => {
        const t = 1 - r / radM;
        const primary = Math.cos(septaCount * a) * 0.5 + 0.5;
        const secondary = Math.cos(septaCount * 0.5 * a) * 0.5 + 0.5;
        const ribMask = i < 2 ? 0 : smooth(0, 0.06, t) * smooth(1.0, 0.85, t);
        const outline = 1 + 0.05 * noise(Math.cos(a) * 1.5 + phase, Math.sin(a) * 1.5, 0, 3);
        const mouthSlit = Math.exp(-((r * Math.sin(a) / radM / 0.05) ** 2) - (r * Math.cos(a) / radM / 0.22) ** 2);
        return [
          r * Math.cos(a) * oval * outline,
          r * Math.sin(a) / oval * outline,
          z
            + sizeM * 0.030 * ribMask * (0.65 * primary + 0.75 * secondary) * smooth(0.02, 0.35, r / radM)
            - sizeM * 0.05 * mouthSlit * (i < 2 ? 0 : 1)
            + sizeM * 0.02 * noise(Math.cos(a) * r / radM * 2, Math.sin(a) * r / radM * 2, phase, 4) * (i < 2 ? 0 : 1),
        ];
      },
      col: (i, a) => {
        const tone = paintVertex(0.05, [0, 0, 1], [Math.cos(a) * i * 0.01, Math.sin(a) * i * 0.01, 0]);
        const k = 1.12 - 0.42 * (0.5 + 0.5 * Math.cos(septaCount * a));
        return [tone[0] * k, tone[1] * (1 + 0.3 * (i < 6 ? 1 : 0)), tone[2]];
      },
    });
    meshes.push(discMesh);
    heightM = sizeM * coral.tallRatio;
    radiusM = radM;
  } else {
    const radM = sizeM / 2;
    const maxHeightM = sizeM * coral.tallRatio;
    const rawStalks = Math.max(5, Math.round(1.25 * (radM / cup!.gapM) ** 2 * 1.9));
    const stalkCount = fine >= 3 ? Math.min(20, rawStalks) : rawStalks;
    const cellM = Math.max(0.003 * (1 + fine), sizeM / (fine >= 3 ? 48 : 160));
    const field = new DistanceField([-radM * 1.1, -radM * 1.1, -0.03], [radM * 1.1, radM * 1.1, maxHeightM * 1.1], cellM, cellM);
    const isTorch = coral.crownProfile === 'torch';
    const seats: [Vector3, Vector3][] = [];
    for (let i = 0; i < stalkCount; i++) {
      const z = 1 - 0.9 * (i + 0.5) / stalkCount;
      const a = i * GOLD;
      const r = Math.sqrt(1 - z * z);
      const dir: Vector3 = [r * Math.cos(a), r * Math.sin(a), z];
      const end: Vector3 = [dir[0] * radM * 0.85, dir[1] * radM * 0.85, 0.12 * maxHeightM + dir[2] * maxHeightM * 0.74];
      field.limb(
        [[0, 0, -0.01], [end[0] * 0.45, end[1] * 0.45, end[2] * 0.6], end],
        [cup!.widthM * 0.2, cup!.widthM * 0.24, cup!.widthM * (isTorch ? 0.26 : 0.42)],
        [0.2, 0.1, 0],
      );
      seats.push([end, unit([dir[0], dir[1], dir[2] + 0.35])]);
    }
    const built = field.mesh({
      relief: p => 0.0008 * noise(p[0] * 200, p[1] * 200, p[2] * 60, 2),
      paint: q => paintVertex(q.tipM, q.n, q.p),
      mat: q => isTorch && q.tipM > 0.02 ? overMat : cupMat,
    });
    meshes.push(built.mesh);
    const algae0 = hue.algae ?? 1;
    const host0 = hue.all ?? 0;
    const crownMeshes = [0, 1, 2, 3].map(v =>
      cachedPiece(scene, `${coral.name}-${hueIndex}-crown-${fine}-${v}`, () =>
        isTorch
          ? crown(cupMat, { arms: 26, rows: 3, long: 0.85, fat: 0.05, bow: 0.9, knob: 0.7, body: 0.46, fine, seed: v + 3, col: [[algae0, 0, 0.4], [algae0 * 0.18, 0, 1.6]] })
          : crown(cupMat, { arms: 22, rows: 2, long: 0.62, fat: 0.04, bow: 1.0, body: 0.62, fine, seed: v + 9, col: [[0, host0, 0], [0, host0 * 0.75, 0]], mouth: [0, host0 * 1.4, 0] }),
      ),
    );
    for (const [pos, dir] of seats) {
      parts.push({
        mesh: crownMeshes[Math.floor(4 * rng.u())]!,
        m: along(dir, [rng.n(), rng.n(), 0], pos, cup!.widthM * (0.85 + 0.3 * rng.u())),
        tint: [vary * algaeRetained, 1, 1],
      });
    }
    heightM = maxHeightM + cup!.widthM;
    radiusM = radM + cup!.widthM * 0.4;
  }

  return finishColony(scene, meshes, parts, radiusM, heightM, coral.name);
}

const wetTissue = (overrides: Stuff): Stuff => ({
  base: BASE.tissue,
  mfp: 0.0018,
  f0: 0.0016,
  rough: 0.6,
  bump: 0.12,
  fine: 500,
  ...overrides,
});

function buildFanNetwork(
  rng: Rand,
  sizeM: Metres,
  gapM: Metres,
  anastomose: boolean,
  curl: number,
): { readonly points: Vector3[]; readonly radiiM: number[]; readonly load: number }[] {
  const seeds: [number, number][] = [];
  const target = Math.min(anastomose ? 18000 : 12000, Math.round((sizeM / gapM) ** 2 * 1.5));
  const rim = (a: number): number => 1 + 0.20 * noise(Math.cos(a) * 1.7, Math.sin(a) * 1.7, 3, rng.s & 255);
  for (let i = 0; i < target * 3; i++) {
    const x = (rng.u() - 0.5) * sizeM * 1.25;
    const y = rng.u() * sizeM * 1.02;
    const mid = sizeM * 0.52;
    const dist = Math.hypot(x / 0.62, y - mid) / (mid * rim(Math.atan2(y - mid, x)));
    if (dist < 1 && y > sizeM * 0.10) seeds.push([x, y]);
  }
  const nodes: { x: number; y: number; up: number; kids: number }[] = [{ x: 0, y: 0, up: -1, kids: 0 }];
  const stepM = gapM * 0.45;
  for (let y = stepM; y < sizeM * 0.14; y += stepM) {
    nodes.push({ x: 0.01 * sizeM * Math.sin(y / sizeM * 30), y, up: nodes.length - 1, kids: 1 });
  }
  const cellM = sizeM * 0.05;
  const keyOf = (x: number, y: number): number => (Math.floor(x / cellM) + 500) * 10000 + Math.floor(y / cellM) + 500;
  const grid = new Map<number, number[]>();
  const best = new Int32Array(seeds.length).fill(-1);
  const nearest = new Float64Array(seeds.length).fill(1e9);
  const consumed = new Uint8Array(seeds.length);
  seeds.forEach((pt, i) => {
    const k = keyOf(pt[0], pt[1]);
    const list = grid.get(k);
    if (list) list.push(i);
    else grid.set(k, [i]);
  });
  const scanNode = (idx: number): void => {
    const q = nodes[idx]!;
    for (let i = -4; i < 5; i++) {
      for (let j = -4; j < 5; j++) {
        for (const s of grid.get(keyOf(q.x + i * cellM, q.y + j * cellM)) ?? []) {
          if (consumed[s]) continue;
          const dist = Math.hypot(seeds[s]![0] - q.x, seeds[s]![1] - q.y);
          if (dist < gapM * 0.62) consumed[s] = 1;
          else if (dist < nearest[s]!) {
            nearest[s] = dist;
            best[s] = idx;
          }
        }
      }
    }
  };
  for (let i = 0; i < nodes.length; i++) scanNode(i);
  for (let iter = 0; iter < 500; iter++) {
    const pulls = new Map<number, [number, number]>();
    for (let s = 0; s < seeds.length; s++) {
      const n = best[s]!;
      if (consumed[s] || n < 0) continue;
      const v = pulls.get(n) ?? [0, 0];
      const dist = nearest[s]!;
      v[0] += (seeds[s]![0] - nodes[n]!.x) / dist;
      v[1] += (seeds[s]![1] - nodes[n]!.y) / dist;
      pulls.set(n, v);
    }
    const start = nodes.length;
    for (const [i, v] of pulls) {
      const length = Math.hypot(v[0], v[1]);
      const q = nodes[i]!;
      if (length < 0.05 || q.kids > 2) continue;
      nodes.push({ x: q.x + v[0] / length * stepM, y: q.y + v[1] / length * stepM + stepM * 0.12, up: i, kids: 0 });
      q.kids++;
    }
    if (nodes.length === start || nodes.length > 60000) break;
    for (let i = start; i < nodes.length; i++) scanNode(i);
  }
  const load = new Float64Array(nodes.length).fill(1);
  for (let i = nodes.length - 1; i > 0; i--) load[nodes[i]!.up]! += load[i]!;
  const project = (x: number, y: number): Vector3 => [
    x,
    curl * sizeM * (0.9 * (x / sizeM) ** 2 + 0.10 * noise(x / sizeM * 3, y / sizeM * 3, 1, 9)) + 0.004 * noise(x * 40, y * 40, 0, 2),
    y,
  ];
  const radiusOf = (i: number): number => gapM * (0.13 + 0.055 * Math.min(14, load[i]!) ** 0.42 + 0.017 * load[i]! ** 0.44);
  const out: { points: Vector3[]; radiiM: number[]; load: number }[] = [];
  const children: number[][] = nodes.map(() => []);
  nodes.forEach((q, i) => { if (q.up >= 0) children[q.up]!.push(i); });
  const trace = (parent: number, startIdx: number): void => {
    const pts = parent >= 0 ? [project(nodes[parent]!.x, nodes[parent]!.y)] : [];
    const rads = parent >= 0 ? [radiusOf(startIdx)] : [];
    let cur = startIdx;
    for (;;) {
      pts.push(project(nodes[cur]!.x, nodes[cur]!.y));
      rads.push(radiusOf(cur));
      const kids = children[cur]!.sort((a, b) => load[b]! - load[a]!);
      for (const branch of kids.slice(1)) trace(cur, branch);
      if (!kids.length) break;
      cur = kids[0]!;
    }
    if (pts.length > 1) out.push({ points: pts, radiiM: rads, load: load[startIdx]! });
  };
  trace(-1, 0);
  if (anastomose) {
    const joinGrid = new Map<number, number[]>();
    const joinKey = (x: number, y: number): number => (Math.floor(x / gapM) + 1000) * 10000 + Math.floor(y / gapM) + 1000;
    nodes.forEach((q, i) => {
      const k = joinKey(q.x, q.y);
      const list = joinGrid.get(k);
      if (list) list.push(i);
      else joinGrid.set(k, [i]);
    });
    nodes.forEach((q, i) => {
      if (i % 2 && children[i]!.length) return;
      let match = -1;
      let bestDist = gapM * 1.5;
      for (let a = -1; a < 2; a++) {
        for (let c = -1; c < 2; c++) {
          for (const j of joinGrid.get(joinKey(q.x + a * gapM, q.y + c * gapM)) ?? []) {
            if (j === i || nodes[j]!.up === i || q.up === j || Math.abs(j - i) < 3 || nodes[j]!.up === q.up) continue;
            const dist = Math.hypot(nodes[j]!.x - q.x, nodes[j]!.y - q.y);
            if (dist < bestDist && dist > gapM * 0.35) {
              bestDist = dist;
              match = j;
            }
          }
        }
      }
      if (match >= 0) {
        const other = nodes[match]!;
        out.push({
          points: [project(q.x, q.y), project((q.x + other.x) / 2 + 0.05 * gapM, (q.y + other.y) / 2), project(other.x, other.y)],
          radiiM: [gapM * 0.14, gapM * 0.12, gapM * 0.14],
          load: 1,
        });
      }
    });
  }
  return out;
}

function buildSponge(
  scene: Scene,
  name: string,
  spec: Extract<BenthicBodyPlan, { readonly kind: 'sponge' }>,
  seed: number,
  sizeM: Metres,
  fine: number,
): GrownColony {
  const rng = new Rand(seed * 53 + 7);
  const [amt1, amt2] = spec.amounts[Math.floor(rng.u() * spec.amounts.length)]!;
  const mat = stuff(scene, name, () => ({
    base: BASE.tissue,
    p1: spec.p1,
    p2: spec.p2,
    mfp: 0.0015,
    rough: 0.95,
    bump: 0.32,
    fine: spec.spongeForm === 'barrel' ? 170 : 240,
    skin: 4,
  }));
  const cellM = Math.max([0.0026, 0.004, 0.008, 0.02][fine]!, sizeM / [230, 170, 90, 40][fine]!);
  const field = new DistanceField([-sizeM * 0.6, -sizeM * 0.6, -0.03], [sizeM * 0.6, sizeM * 0.6, sizeM * 1.2], cellM, cellM * 1.5);
  const holes: { p: Vector3; d: Vector3; r: number; l: number }[] = [];
  if (spec.spongeForm === 'tubes') {
    const count = 3 + Math.floor(6 * rng.u());
    for (let i = 0; i < count; i++) {
      const angle = i * GOLD;
      const offset = 0.07 * sizeM * Math.sqrt(i);
      const tall = sizeM * (0.45 + 0.5 * rng.u());
      const lean = 0.12 + 0.2 * rng.u();
      const pts: Vector3[] = [];
      const rads: number[] = [];
      const width = sizeM * (0.055 + 0.02 * rng.u());
      for (let k = 0; k <= 8; k++) {
        const t = k / 8;
        pts.push([
          Math.cos(angle) * (offset + lean * tall * t * t) + 0.012 * noise(t * 3, i, 0, seed),
          Math.sin(angle) * (offset + lean * tall * t * t) + 0.012 * noise(t * 3, i, 4, seed),
          tall * t,
        ]);
        rads.push(width * (0.72 + 0.42 * t + 0.07 * noise(t * 5, i, 9, seed)));
      }
      field.limb(pts, rads, pts.map(() => 0));
      const endDir = unit(sub(pts[8]!, pts[7]!));
      holes.push({ p: mad(pts[8]!, endDir, width * 0.75), d: endDir, r: width * 0.74, l: tall * 0.6 });
    }
  } else if (spec.spongeForm === 'barrel') {
    const tall = sizeM * 1.05;
    const width = sizeM * 0.40;
    const pts: Vector3[] = [];
    const rads: number[] = [];
    for (let k = 0; k <= 8; k++) {
      const t = k / 8;
      pts.push([0.03 * sizeM * noise(t * 2, 1, 1, seed), 0.03 * sizeM * noise(t * 2, 5, 1, seed), tall * t * 0.78]);
      rads.push(width * (0.66 + 0.44 * Math.sin(Math.PI * (0.12 + 0.62 * t))));
    }
    field.limb(pts, rads, pts.map(() => 0));
    holes.push({ p: [0, 0, tall * 1.18], d: [0, 0, 1], r: width * 0.70, l: tall * 0.78 });
  } else if (spec.spongeForm === 'fingers') {
    const growFinger = (origin: Vector3, dir: Vector3, lengthM: number, radM: number, depth: number): void => {
      const pts: Vector3[] = [origin];
      const rads: number[] = [radM];
      let curDir = dir;
      for (let i = 1; i < 6; i++) {
        curDir = unit([curDir[0] + 0.22 * rng.n(), curDir[1] + 0.22 * rng.n(), curDir[2] + 0.18 * rng.n() + 0.08]);
        pts.push(mad(pts[i - 1]!, curDir, lengthM / 5));
        rads.push(radM * (1 + 0.12 * rng.n()) * (1 - 0.05 * i));
      }
      field.limb(pts, rads, pts.map(() => 0));
      for (let i = 1; i < 6; i++) {
        if (rng.u() < 0.6) {
          const [bx, by] = basis(curDir);
          const angle = rng.u() * TAU;
          const out = add(scale(bx, Math.cos(angle)), scale(by, Math.sin(angle)));
          holes.push({ p: mad(pts[i]!, out, rads[i]!), d: out, r: radM * 0.24, l: radM * 0.6 });
        }
      }
      if (depth < 3) {
        for (let i = 0; i < 2; i++) {
          growFinger(
            pts[2 + Math.floor(3 * rng.u())]!,
            unit([curDir[0] + 0.9 * rng.n(), curDir[1] + 0.9 * rng.n(), curDir[2] + 0.3]),
            lengthM * 0.7,
            radM * 0.88,
            depth + 1,
          );
        }
      }
    };
    for (let i = 0; i < 3; i++) {
      growFinger([0.03 * sizeM * rng.n(), 0.03 * sizeM * rng.n(), 0], unit([0.8 * rng.n(), 0.8 * rng.n(), 1]), sizeM * 0.42, sizeM * 0.034, 0);
    }
  } else {
    for (let i = 0; i < 9; i++) {
      const a = i * GOLD;
      const radial = 0.11 * sizeM * Math.sqrt(i);
      const center: Vector3 = [radial * Math.cos(a), radial * Math.sin(a), 0.05 * sizeM];
      const rad = sizeM * (0.13 + 0.07 * rng.u());
      field.ball(center, [rad, rad, rad * 0.8]);
      if (rng.u() < 0.8) holes.push({ p: [center[0], center[1], center[2] + rad * 0.9], d: [0, 0, 1], r: rad * 0.20, l: rad });
    }
  }
  const ribs = spec.spongeForm === 'barrel' ? 26 : 0;
  const built = field.mesh({
    marginM: sizeM * 0.12,
    relief: p =>
      ribs
        ? sizeM * 0.018 * Math.cos(ribs * Math.atan2(p[1], p[0]) + 2.2 * noise(p[2] * 7 / sizeM, Math.atan2(p[1], p[0]) * 2, 0, seed))
          + sizeM * 0.004 * noise(p[0] * 30 / sizeM, p[1] * 30 / sizeM, p[2] * 18 / sizeM, 2)
        : 0.0016 * noise(p[0] * 130, p[1] * 130, p[2] * 130, seed) + 0.003 * noise(p[0] * 30, p[1] * 30, p[2] * 30, seed),
    cut: p => {
      let minDist = 1e9;
      for (const h of holes) {
        const rel = sub(p, h.p);
        const alongAxis = dot(rel, h.d);
        const radial = Math.sqrt(Math.max(0, dot(rel, rel) - alongAxis * alongAxis));
        minDist = Math.min(minDist, Math.max(radial - h.r, -alongAxis - h.l, alongAxis - h.r * 3));
      }
      return minDist;
    },
    paint: q => {
      const nVal = 1 + 0.16 * noise(q.p[0] * 14, q.p[1] * 14, q.p[2] * 14, seed) + 0.06 * noise(q.p[0] * 70, q.p[1] * 70, q.p[2] * 70, seed);
      const shadeFactor = 1 - 0.22 * smooth(0.2, -0.8, q.n[2]);
      return [amt1 * nVal * shadeFactor, amt2 * nVal, 1];
    },
    mat: () => mat,
  });
  return finishColony(scene, [built.mesh], [], sizeM * 0.42, sizeM, name);
}

export function buildBenthicColony(
  scene: Scene,
  benthic: BenthicRecord,
  seed: number,
  sizeM: Metres,
  fine = 0,
  bend: Bend = stillBend,
): GrownColony {
  const plan = benthic.body;
  switch (plan.kind) {
    case 'fan': {
      const rng = new Rand(seed * 77 + 5);
      const gapM = plan.gapM * [1, 1, 1.8, 3.0][fine]!;
      const limbs = buildFanNetwork(rng, sizeM, gapM, plan.anastomose, 0.25 + 0.3 * rng.u());
      const mesh = new Mesh();
      const mat = stuff(scene, benthic.name, () => wetTissue({ p1: plan.pigment, mfp: 0.0008, bump: 0.35, fine: 900 }));
      const tone = plan.pigmentAmount * (0.8 + 0.4 * rng.u());
      const polypPts: SurfacePoint[] = [];
      for (const limb of limbs) {
        pipe(
          mesh,
          limb.points,
          limb.radiiM.map(r => r * plan.thicknessScale * (fine > 1 ? 1.25 : 1)),
          fine > 1 ? 4 : limb.load > 20 ? 9 : 6,
          mat,
          () => [tone, 0, 1],
        );
        if (plan.polypColour && fine < 2) {
          for (let i = 1; i < limb.points.length; i++) {
            const perSeg = plan.anastomose ? 3 : 7;
            for (let q = 0; q < perSeg; q++) {
              const angle = rng.u() * TAU;
              const dir = unit(sub(limb.points[i]!, limb.points[i - 1]!));
              const [bx, by] = basis(dir);
              const n = add(scale(bx, Math.cos(angle)), scale(by, Math.sin(angle)));
              if (limb.radiiM[i]! < plan.gapM * 0.5) {
                polypPts.push({
                  p: mad(mad(limb.points[i - 1]!, sub(limb.points[i]!, limb.points[i - 1]!), rng.u()), n, limb.radiiM[i]! * plan.thicknessScale * 0.9),
                  n,
                  tipM: 0,
                  tag: 0,
                  dir,
                  radiusM: 0,
                });
              }
            }
          }
        }
      }
      const parts: Part[] = [];
      if (plan.polypColour && polypPts.length) {
        const polypMat = stuff(scene, benthic.name + '-polyp', () => wetTissue({ p1: plan.pigment, p2: PIG.algae, thin: 0.25, bump: 0 }));
        const col: Vector3 = [plan.polypColour[0], plan.polypColour[1], plan.polypColour[2]];
        const polypMeshes = [0, 1, 2].map(k =>
          cachedPiece(scene, `${benthic.name}-p${k}-${fine}`, () => crown(polypMat, { arms: 8, long: 0.55, fat: 0.055, bow: 0.7, body: 0.3, fine: 2, seed: k, col: [col, col] })),
        );
        for (const pt of polypPts) {
          parts.push({
            mesh: polypMeshes[Math.floor(3 * rng.u())]!,
            m: along(unit(mad(pt.n, pt.dir, 0.3)), pt.dir, bend(pt.p), plan.anastomose ? 0.0020 : 0.0036),
          });
        }
      }
      return finishColony(scene, [bent(mesh, bend)], parts, sizeM * 0.4, sizeM, benthic.name);
    }
    case 'whips': {
      const rng = new Rand(seed * 71);
      const mesh = new Mesh();
      const mat = stuff(scene, 'whip', () => wetTissue({ p1: PIG.scarlet, bump: 0.3, fine: 700 }));
      const count = 5 + Math.floor(9 * rng.u());
      const tone = 0.5 + 0.5 * rng.u();
      for (let i = 0; i < count; i++) {
        const a = i * GOLD;
        const h = sizeM * (0.5 + 0.5 * rng.u());
        const lean = 0.1 + 0.35 * rng.u();
        const pts: Vector3[] = [];
        const rads: number[] = [];
        const segs = fine > 1 ? 10 : 34;
        for (let q = 0; q <= segs; q++) {
          const t = q / segs;
          const out = lean * h * t ** 1.3;
          pts.push([Math.cos(a) * out + 0.03 * noise(t * 3, i, 0, seed), Math.sin(a) * out + 0.03 * noise(t * 3, i, 5, seed), h * t]);
          rads.push(0.0038 * (1 - 0.45 * t));
        }
        pipe(mesh, pts, rads, fine > 1 ? 4 : 8, mat, () => [tone, 0, 1]);
      }
      return finishColony(scene, [bent(mesh, bend)], [], sizeM * 0.3, sizeM, benthic.name);
    }
    case 'leather': {
      const rng = new Rand(seed * 91 + 2);
      const mesh = new Mesh();
      const mat = stuff(scene, 'leather', () => wetTissue({ p1: PIG.algae, p2: PIG.yellow, bump: 0.2 }));
      const r = sizeM / 2;
      const tall = sizeM * 0.42;
      const algae0 = 0.5 + 0.2 * rng.u();
      const folds = 4 + Math.floor(4 * rng.u());
      const ph = rng.u() * 9;
      const sides = fine > 1 ? 36 : 140;
      const topZ = (a: number, q: number): number =>
        tall
        + r * (0.13 * noise(Math.cos(a) * folds * 0.42, Math.sin(a) * folds * 0.42, ph, 5) + 0.10 * noise(Math.cos(a) * 1.4, Math.sin(a) * 1.4, ph, 3)) * (q / r) ** 2.2
        - r * 0.24 * (1 - (q / r) ** 2)
        + r * 0.03 * noise(q / r * 4 * Math.cos(a), q / r * 4 * Math.sin(a), ph, 7);
      const profile: [number, number][] = [[r * 0.36, -0.02], [r * 0.27, tall * 0.25], [r * 0.25, tall * 0.5], [r * 0.42, tall * 0.70]];
      const ringCount = fine > 1 ? 7 : 24;
      for (let i = 0; i <= 5; i++) profile.push([r * (0.55 + 0.43 * i / 5), -1]);
      profile.push([r * 1.01, -3]);
      for (let i = 0; i <= ringCount; i++) profile.push([r * 0.985 * (1 - i / ringCount), -2]);
      const warp = (a: number, _i: number, q: number, z: number): Vector3 => {
        const g = 1 + 0.075 * noise(Math.cos(a) * folds * 0.42, Math.sin(a) * folds * 0.42, ph + 3, 5) * (q / r) ** 2 + 0.04 * noise(Math.cos(a) * 3, Math.sin(a) * 3, 0, seed);
        const top = topZ(a, q);
        const thick = 0.05 * r * 1.6;
        const y = z === -2 ? top : z === -3 ? top - thick * 0.5 : z === -1 ? top - thick * (1.0 + 1.2 * (1 - q / r)) : z;
        return [q * g * Math.cos(a), q * g * Math.sin(a), y];
      };
      lathe(mesh, profile, sides, mat, { warp, col: i => i > 9 ? [algae0, 0.35, 1] : [algae0 * 0.35, 0.2, 1] });
      const parts: Part[] = [];
      if (fine < 2) {
        const polypMat = stuff(scene, 'leather-polyp', () => wetTissue({ p1: PIG.algae, p2: PIG.yellow, thin: 0.3, bump: 0 }));
        const polyps = [0, 1, 2].map(k =>
          cachedPiece(scene, `leather-p${k}-${fine}`, () => {
            const m = new Mesh();
            pipe(m, [[0, 0, -0.1], [0.04 * k, 0.05, 0.9], [0.1 * k, 0.03, 1.7]], [0.09, 0.075, 0.1], fine ? 4 : 6, polypMat, () => [0.55, 0.4, 1]);
            m.add(crown(polypMat, { arms: 8, long: 0.45, fat: 0.05, bow: 0.8, body: 0.2, fine: 2, seed: k, col: [[0.45, 0.4, 1], [0.2, 0.3, 1]] }), [1, 0, 0, 0.1 * k, 0, 1, 0, 0.03, 0, 0, 1, 1.65]);
            return m;
          }),
        );
        const count = Math.round((r / 0.0058) ** 2 * 2.4);
        for (let i = 0; i < count; i++) {
          const q = r * 0.97 * Math.sqrt((i + 0.5) / count);
          const a = i * GOLD;
          const p = warp(a, 0, q, -2);
          parts.push({
            mesh: polyps[i % 3]!,
            m: along(unit([0.35 * Math.cos(a) * q / r + 0.15 * rng.n(), 0.35 * Math.sin(a) * q / r + 0.15 * rng.n(), 1]), [rng.n(), rng.n(), 0], bend(p), 0.0062 * (0.7 + 0.5 * rng.u())),
          });
        }
      }
      return finishColony(scene, [bent(mesh, bend)], parts, r, tall * 1.15, benthic.name);
    }
    case 'soft-tree': {
      const rng = new Rand(seed * 17 + 3);
      const hueIdx = Math.floor(rng.u() * 4);
      const pigmentKeys = ['scarlet', 'rose', 'orange', 'violet'] as const;
      const pigmentKey = pigmentKeys[hueIdx]!;
      const mesh = new Mesh();
      const stemMat = stuff(scene, 'softstem' + hueIdx, () => wetTissue({ base: BASE.tissue, p1: PIG[pigmentKey], mfp: 0.006, thin: 0.35, bump: 0.3, fine: 220 }));
      const polypMat = stuff(scene, 'softpolyp' + hueIdx, () => wetTissue({ p1: PIG[pigmentKey], mfp: 0.001 }));
      const parts: Part[] = [];
      const tufts = [0, 1, 2].map(k =>
        cachedPiece(scene, `soft-tuft-${hueIdx}-${k}-${fine}`, () => {
          const m = new Mesh();
          const n = fine > 1 ? 7 : 16;
          for (let i = 0; i < n; i++) {
            const z = 1 - 1.3 * (i + 0.5) / n;
            const a = i * GOLD + k;
            const d: Vector3 = [Math.sqrt(Math.max(0, 1 - z * z)) * Math.cos(a), Math.sqrt(Math.max(0, 1 - z * z)) * Math.sin(a), z];
            m.add(crown(polypMat, { arms: 8, long: 0.35, fat: 0.10, bow: 0.4, body: 0.75, fine: 2, seed: i, col: [[1.0, 0, 1], [0.55, 0, 1]] }), along(d, [0, 0, 1], scale(d, 0.6), 0.55));
          }
          return m;
        }),
      );
      const growBranch = (origin: Vector3, dir: Vector3, lengthM: number, radM: number, order: number): void => {
        const pts: Vector3[] = [origin];
        const rads: number[] = [radM];
        let pos = origin;
        let curDir = dir;
        const segs = fine > 1 ? 3 : 7;
        for (let i = 1; i <= segs; i++) {
          curDir = unit([curDir[0] + 0.12 * rng.n(), curDir[1] + 0.12 * rng.n(), curDir[2] + 0.12 * rng.n() + 0.03]);
          pos = mad(pos, curDir, lengthM / segs);
          pts.push(pos);
          rads.push(radM * (1 - 0.45 * i / segs) * (1 + 0.07 * rng.n()));
        }
        pipe(mesh, pts, rads, fine > 1 ? 5 : 12, stemMat, () => [0.10 + 0.05 * order, 0, 1]);
        if (order >= 2) {
          for (let i = 1; i < pts.length; i++) {
            for (let j = 0; j < 3; j++) {
              const a = rng.u() * TAU;
              const [bx, by] = basis(curDir);
              const out = unit(add(add(scale(bx, Math.cos(a)), scale(by, Math.sin(a))), scale(curDir, 0.5)));
              parts.push({ mesh: tufts[j]!, m: along(out, curDir, bend(mad(pts[i]!, out, rads[i]! * 1.2)), 0.0062 * (0.8 + 0.5 * rng.u())) });
            }
          }
          parts.push({ mesh: tufts[0]!, m: along(curDir, [1, 0, 0], bend(pos), 0.0085) });
          return;
        }
        const subCount = order ? 5 : 9;
        for (let i = 0; i < subCount; i++) {
          const t = order ? 0.25 + 0.75 * i / (subCount - 1) : 0.35 + 0.65 * i / (subCount - 1);
          const idx = Math.min(pts.length - 2, Math.floor(t * (pts.length - 1)));
          const a = i * GOLD + rng.u();
          const [bx, by] = basis(curDir);
          const out = unit(add(add(scale(bx, Math.cos(a)), scale(by, Math.sin(a))), scale(curDir, 0.7)));
          growBranch(mixVec3(pts[idx]!, pts[idx + 1]!, t * (pts.length - 1) - idx), out, lengthM * (order ? 0.48 : 0.42) * (1.15 - 0.4 * t), radM * 0.42, order + 1);
        }
      };
      growBranch([0, 0, -0.01], unit([0.2 * rng.n(), 0.2 * rng.n(), 1]), sizeM * 0.8, sizeM * 0.065, 0);
      return finishColony(scene, [bent(mesh, bend)], parts, sizeM * 0.35, sizeM, benthic.name);
    }
    case 'sponge':
      return buildSponge(scene, benthic.name, plan, seed, sizeM, fine);
    case 'anemone': {
      const rng = new Rand(seed * 5 + 1);
      const mesh = new Mesh();
      const greenFluo = rng.u() < 0.5;
      const tipPigment = rng.u() < 0.5 ? 0.8 : 0;
      const mat = stuff(scene, 'anemone' + (greenFluo ? 1 : 0), () =>
        wetTissue({
          p1: PIG.algae,
          p2: PIG.violet,
          fluo: greenFluo ? { ex: FLUO.green.ex, em: times(FLUO.green.em, 0.5) } : FLUO.none,
          mfp: 0.004,
          thin: 0.25,
          bump: 0.08,
        }),
      );
      const footMat = stuff(scene, 'anemone-foot', () => wetTissue({ p1: PIG.rose, bump: 0.3 }));
      const r = sizeM * 0.33;
      const tentacleCount = fine >= 3 ? 42 : fine > 1 ? 130 : 520;
      lathe(mesh, [[r * 0.6, -0.03, 0.8], [r * 0.62, 0.02, 0.8], [r * 0.95, 0.05, 0.6], [r * 1.0, 0.065, 0.5]], 40, footMat);
      const disc: [number, number, number][] = [];
      for (let i = 0; i <= 8; i++) disc.push([r * (1 - i / 8), 0.065 + 0.012 * noise(i, 1, 1, seed) - 0.03 * (i / 8), 0.6]);
      lathe(mesh, disc, 40, mat, {
        warp: (a, _i, q, z) => [q * Math.cos(a), q * Math.sin(a), z + 0.025 * noise(Math.cos(a) * q * 9, Math.sin(a) * q * 9, seed, 3) * q / r],
      });
      for (let i = 0; i < tentacleCount; i++) {
        const u = Math.sqrt(0.06 + 0.94 * (i + 0.5) / tentacleCount);
        const a = i * GOLD;
        const q = r * u;
        const length = sizeM * (0.17 + 0.06 * rng.u()) * (0.8 + 0.4 * u);
        const segs = fine > 1 ? 4 : 9;
        const pts: Vector3[] = [];
        const rads: number[] = [];
        const dir2: [number, number] = [Math.cos(a), Math.sin(a)];
        const lean = 0.25 + 0.8 * u * u + 0.18 * rng.n();
        const sideSwing = 0.35 * rng.n();
        const z0 = 0.055 + 0.025 * noise(dir2[0] * q * 9, dir2[1] * q * 9, seed, 3) * u;
        for (let j = 0; j <= segs; j++) {
          const t = j / segs;
          const b = lean * t * length * (1 - 0.35 * t);
          const c = sideSwing * length * t * t;
          pts.push([q * dir2[0] + dir2[0] * b - dir2[1] * c, q * dir2[1] + dir2[1] * b + dir2[0] * c, z0 + length * t * (1 - 0.30 * t * lean)]);
          rads.push(sizeM * 0.0092 * (1 - 0.42 * t) * (j === segs ? 0.62 : 1) * (t > 0.8 ? 1.12 : 1));
        }
        pipe(mesh, pts, rads, fine > 1 ? 4 : 7, mat, j => {
          const t = j / segs;
          return [0.62 * (1 - 0.65 * smooth(0.75, 1, t)), tipPigment * smooth(0.82, 0.95, t) * 1.3, 0.6 + 1.2 * t];
        });
      }
      return finishColony(scene, [bent(mesh, bend)], [], sizeM * 0.5, sizeM * 0.3, benthic.name);
    }
    case 'giant-clam': {
      const rng = new Rand(seed * 3 + 1);
      const mesh = new Mesh();
      const hueIdx = Math.floor(3 * rng.u());
      const shellMat = stuff(scene, 'clamshell', () => ({ base: BASE.skeleton, p1: PIG.brown, p2: PIG.pinkcrust, rough: 0.9, bump: 0.5, fine: 150, skin: 2 }));
      const mantleMat = stuff(scene, 'mantle' + hueIdx, () =>
        wetTissue({
          base: hueIdx === 0
            ? band(l => 0.10 + 0.55 * Math.exp(-(((l - 465) / 40) ** 2)))
            : hueIdx === 1
              ? band(l => 0.08 + 0.45 * Math.exp(-(((l - 505) / 45) ** 2)) + 0.2 * smooth(620, 700, l))
              : BASE.tissue,
          p1: PIG.algae,
          p2: PIG.black,
          mfp: 0.002,
          rough: 0.35,
          f0: 0.004,
          mirror: 0.03,
          bump: 0.10,
          fine: 260,
        }),
      );
      const ribs = 5;
      const angleSteps = fine > 1 ? 40 : 150;
      const halfL = sizeM / 2;
      const width = sizeM * 0.30;
      const tall = sizeM * 0.55;
      const gape = 0.36 + 0.2 * rng.u();
      const rimAt = (u: number, sd: number): Vector3 => {
        const x = halfL * Math.cos(u);
        const w = Math.sin(u);
        const flute = Math.cos(ribs * 2 * u) * 0.10 * sizeM * w;
        return [x, sd * (width * w * gape) + flute, tall * (0.72 + 0.25 * w) + 0.05 * sizeM * Math.sin(ribs * 2 * u + sd) * w];
      };
      for (const sd of [-1, 1]) {
        const radialSteps = fine > 1 ? 7 : 26;
        const pts: Vector3[] = [];
        for (let i = 0; i <= radialSteps; i++) {
          for (let k = 0; k <= angleSteps; k++) {
            const t = i / radialSteps;
            const u = Math.PI * k / angleSteps;
            const edge = rimAt(u, sd);
            const bow = Math.sin(Math.PI * 0.5 * t);
            const rib = 1 + 0.16 * Math.cos(ribs * 2 * u) * sd * smooth(0, 0.5, t);
            const scute = 0.018 * sizeM * Math.max(0, Math.sin(t * 34)) ** 3 * smooth(0.2, 0.6, t);
            pts.push([
              edge[0] * (0.25 + 0.75 * bow),
              sd * (width * Math.sin(u) * 0.95 * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.78)) * rib + scute) * (1 - t ** 3) + edge[1] * t ** 3,
              tall * -0.05 + (edge[2] + 0.05 * tall) * t ** 0.85,
            ]);
          }
        }
        const faces: number[] = [];
        for (let i = 0; i < radialSteps; i++) {
          for (let k = 0; k < angleSteps; k++) {
            const a = i * (angleSteps + 1) + k;
            const b = a + angleSteps + 1;
            if (sd > 0) faces.push(a, b, b + 1, a, b + 1, a + 1);
            else faces.push(a, b + 1, b, a, a + 1, b + 1);
          }
        }
        const norms = shade(pts, faces);
        const baseV = mesh.nv;
        pts.forEach((p, i) => mesh.vert(p, norms[i]!, 0, 0, [0.22 + 0.12 * noise(p[0] * 9, p[1] * 9, p[2] * 9, seed), 0.15 + 0.3 * noise(p[0] * 7, p[1] * 7, p[2] * 7, 3), 0]));
        for (let i = 0; i < faces.length; i += 3) mesh.tri(baseV + faces[i]!, baseV + faces[i + 1]!, baseV + faces[i + 2]!, shellMat);
      }
      const mSteps = fine > 1 ? 10 : 44;
      const mPts: Vector3[] = [];
      const mCols: Vector3[] = [];
      for (let i = 0; i <= mSteps; i++) {
        for (let k = 0; k <= angleSteps; k++) {
          const v = i / mSteps * 2 - 1;
          const u = Math.PI * k / angleSteps;
          const ePos = rimAt(u, 1);
          const eNeg = rimAt(u, -1);
          const t = (v + 1) / 2;
          const y = mix(eNeg[1], ePos[1], 0.5 + v * 0.5 * 1.16);
          const z = mix(eNeg[2], ePos[2], t) + 0.03 * sizeM - 0.16 * sizeM * (1 - v * v) * Math.sin(u)
            + 0.02 * sizeM * Math.sin(ribs * 4 * u + 3 * v) * v * v - (Math.abs(v) > 0.93 ? 0.03 * sizeM : 0);
          const spot = noise(ePos[0] * 60 / sizeM, y * 60 / sizeM, 1, seed);
          const wave = noise(ePos[0] * 16 / sizeM, y * 34 / sizeM, 1, seed + 1);
          mPts.push([ePos[0] * 0.98, y, z]);
          mCols.push([0.45 + 0.5 * smooth(-0.2, 0.9, wave), 0.5 * smooth(0.5, 0.9, spot) + 0.7 * Math.exp(-((v / 0.06) ** 2)) * smooth(0.5, 0.9, Math.sin(u)), 0]);
        }
      }
      const mFaces: number[] = [];
      for (let i = 0; i < mSteps; i++) {
        for (let k = 0; k < angleSteps; k++) {
          const a = i * (angleSteps + 1) + k;
          const b = a + angleSteps + 1;
          mFaces.push(a, b, b + 1, a, b + 1, a + 1);
        }
      }
      const mNorms = shade(mPts, mFaces).map(n => n[2] < 0 ? scale(n, -1) : n);
      const baseV = mesh.nv;
      mPts.forEach((p, i) => mesh.vert(p, mNorms[i]!, 0, 0, mCols[i]!));
      for (let i = 0; i < mFaces.length; i += 3) mesh.tri(baseV + mFaces[i]!, baseV + mFaces[i + 1]!, baseV + mFaces[i + 2]!, mantleMat);
      return finishColony(scene, [mesh], [], sizeM * 0.5, tall, benthic.name);
    }
    case 'urchin': {
      const rng = new Rand(seed + 3);
      const mesh = new Mesh();
      const longSpines = rng.u() < 0.6;
      const mat = stuff(scene, 'urchin' + (longSpines ? 1 : 0), () => ({
        base: BASE.dull,
        p1: longSpines ? PIG.black : PIG.violet,
        p2: PIG.black,
        rough: 0.3,
        f0: 0.004,
        bump: 0.1,
        fine: 900,
      }));
      const rad = sizeM * (longSpines ? 0.13 : 0.24);
      const spineCount = fine >= 3 ? 44 : fine > 1 ? 90 : 340;
      const bodyProfile: [number, number][] = [];
      for (let i = 0; i <= 14; i++) {
        const t = Math.PI * i / 14;
        bodyProfile.push([rad * Math.sin(t), rad * 0.72 * (1 - Math.cos(t))]);
      }
      lathe(mesh, bodyProfile, 30, mat, { col: () => [1, 0.4, 0] });
      for (let i = 0; i < spineCount; i++) {
        const z = 1 - 1.55 * (i + 0.5) / spineCount;
        const a = i * GOLD;
        const r = Math.sqrt(Math.max(0, 1 - z * z));
        const d = unit([r * Math.cos(a) + 0.10 * rng.n(), r * Math.sin(a) + 0.10 * rng.n(), z + 0.10 * rng.n()]);
        const p: Vector3 = [rad * r * Math.cos(a), rad * r * Math.sin(a), rad * 0.72 * (1 + z)];
        const length = (longSpines ? sizeM * 0.42 : sizeM * 0.24) * (0.6 + 0.5 * rng.u()) * (z < -0.2 ? 0.6 : 1);
        const w = longSpines ? 0.00085 : 0.0024;
        pipe(mesh, [p, mad(p, d, length * 0.5), mad(p, d, length)], [w, w * 0.8, w * 0.22], fine > 1 ? 3 : 6, mat, () => [1, 0.2, 0]);
      }
      return finishColony(scene, [mesh], [], sizeM * 0.4, sizeM * 0.4, benthic.name);
    }
    case 'starfish': {
      const rng = new Rand(seed * 11);
      const variant = Math.floor(3 * rng.u());
      const starPigments = [PIG.azure, PIG.scarlet, PIG.orange] as const;
      const mat = stuff(scene, 'star' + variant, () => ({
        base: BASE.tissue,
        p1: starPigments[variant]!,
        p2: PIG.black,
        mfp: 0.001,
        rough: 0.7,
        bump: 0.6,
        fine: 420,
        skin: 4,
      }));
      const rad = sizeM / 2;
      const fat = [0.13, 0.17, 0.26][variant]!;
      const field = new DistanceField([-rad * 1.1, -rad * 1.1, -0.01], [rad * 1.1, rad * 1.1, rad * 0.5], Math.max(sizeM / 130, fine > 1 ? sizeM / 40 : 0), rad * 0.05);
      for (let i = 0; i < 5; i++) {
        const a = i * TAU / 5 + 0.12 * rng.n();
        const curve = 0.3 * rng.n();
        const pts: Vector3[] = [];
        const rads: number[] = [];
        for (let k = 0; k <= 8; k++) {
          const t = k / 8;
          const b = a + curve * t * t;
          pts.push([rad * 0.95 * t * Math.cos(b), rad * 0.95 * t * Math.sin(b), rad * fat * 0.55 * (1 - 0.4 * t)]);
          rads.push(rad * fat * (1 - 0.52 * t));
        }
        field.limb(pts, rads, pts.map(() => 0));
      }
      const built = field.mesh({
        relief: p => rad * 0.012 * noise(p[0] * 60 / sizeM, p[1] * 60 / sizeM, p[2] * 60 / sizeM, 1),
        cut: p => p[2] + 0.001,
        paint: q => [0.9 + 0.15 * noise(q.p[0] * 40, q.p[1] * 40, 0, seed), variant === 2 ? 0.25 : 0.06, 0],
        mat: () => mat,
      });
      return finishColony(scene, [built.mesh], [], rad, rad * fat, benthic.name);
    }
    case 'feather-star': {
      const rng = new Rand(seed * 19);
      const variant = Math.floor(3 * rng.u());
      const featherPigments = [PIG.yellow, PIG.scarlet, PIG.brownish] as const;
      const mesh = new Mesh();
      const mat = stuff(scene, 'feather' + variant, () => wetTissue({ p1: featherPigments[variant]!, p2: PIG.black, thin: 0.2, mfp: 0.0006 }));
      const armCount = fine >= 3 ? 10 : 22 + Math.floor(14 * rng.u());
      const amt1 = 1.0;
      const amt2 = [0.02, 0.25, 0.9][variant]!;
      for (let i = 0; i < armCount; i++) {
        const a = i * GOLD;
        const segs = fine > 1 ? 7 : 30;
        const startTilt = 0.5 + 1.0 * ((i * 0.618) % 1);
        const pts: Vector3[] = [];
        const rads: number[] = [];
        const length = sizeM * 0.62 * (0.8 + 0.3 * rng.u());
        const roll = 1.2 + 1.8 * rng.u();
        let pos: Vector3 = [0.008 * Math.cos(a), 0.008 * Math.sin(a), 0.012];
        let theta = startTilt;
        for (let j = 0; j <= segs; j++) {
          pts.push(pos);
          rads.push(0.0016 * (1 - 0.7 * j / segs));
          pos = [
            pos[0] + length / segs * Math.cos(theta) * Math.cos(a),
            pos[1] + length / segs * Math.cos(theta) * Math.sin(a),
            pos[2] + length / segs * Math.sin(theta),
          ];
          theta += roll / segs * (j / segs > 0.55 ? 2.6 : -0.15);
        }
        pipe(mesh, pts, rads, 4, mat, () => [amt1, amt2, 0]);
        if (fine < 2) {
          for (let j = 1; j < segs; j++) {
            for (const subStep of [0, 0.5]) {
              for (const sideSign of [-1, 1]) {
                const t = (j + subStep) / segs;
                const d = unit(sub(pts[j + 1]!, pts[j]!));
                const sideVec: Vector3 = [-Math.sin(a), Math.cos(a), 0];
                const center = mad(pts[j]!, d, subStep * length / segs);
                const pinnuleL = 0.013 * Math.sin(Math.PI * Math.min(1, 0.12 + 0.9 * t)) ** 0.6;
                const dir = unit(add(scale(sideVec, sideSign), scale(d, 0.45)));
                const baseV = mesh.nv;
                const half = 0.00055;
                const up2 = unit(cross(sideVec, d));
                mesh.vert(mad(center, d, -half), up2, 0, 0, [amt1 * 0.9, amt2, 0]);
                mesh.vert(mad(center, d, half), up2, 0, 0, [amt1 * 0.9, amt2, 0]);
                mesh.vert(mad(center, dir, pinnuleL), up2, 0, 0, [amt1 * 0.5, amt2 * 0.6, 0]);
                mesh.tri(baseV, baseV + 1, baseV + 2, mat);
              }
            }
          }
        }
      }
      return finishColony(scene, [bent(mesh, bend)], [], sizeM * 0.5, sizeM * 0.5, benthic.name);
    }
    case 'sea-cucumber': {
      const rng = new Rand(seed * 23);
      const mesh = new Mesh();
      const mat = stuff(scene, 'cucumber', () => ({ base: BASE.tissue, p1: PIG.brownish, p2: PIG.black, rough: 0.6, bump: 0.5, fine: 260, mfp: 0.001 }));
      const pts: Vector3[] = [];
      const rads: number[] = [];
      const segs = fine > 1 ? 9 : 40;
      const curve = 0.5 * rng.n();
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        pts.push([sizeM * (t - 0.5), 0.12 * sizeM * curve * Math.sin(Math.PI * t) + 0.02 * sizeM * noise(t * 3, 1, 1, seed), sizeM * 0.085]);
        rads.push(sizeM * 0.105 * Math.sin(Math.PI * (0.04 + 0.92 * t)) ** 0.45 * (1 + 0.06 * noise(t * 9, 1, 3, seed)));
      }
      pipe(mesh, pts, rads, fine > 1 ? 7 : 26, mat, i => [0.8 + 0.2 * noise(i * 0.5, 1, 1, seed), 0.25 + 0.3 * noise(i * 0.8, 4, 1, seed), 0]);
      const bumps = fine > 1 ? 0 : 160;
      for (let i = 0; i < bumps; i++) {
        const t = 0.08 + 0.84 * rng.u();
        const j = Math.floor(t * segs);
        const a = Math.PI * (0.08 + 0.84 * rng.u());
        const d: Vector3 = [0.2 * rng.n(), Math.cos(a), Math.sin(a)];
        const p = mad(pts[j]!, d, rads[j]! * 0.95);
        pipe(mesh, [p, mad(p, d, sizeM * 0.018), mad(p, d, sizeM * 0.034)], [sizeM * 0.012, sizeM * 0.007, sizeM * 0.002], 5, mat, () => [0.5, 0.05, 0]);
      }
      return finishColony(scene, [mesh], [], sizeM * 0.5, sizeM * 0.2, benthic.name);
    }
    case 'fan-worms': {
      const rng = new Rand(seed * 29);
      const mesh = new Mesh();
      const wormCount = 3 + Math.floor(5 * rng.u());
      const wormPigments = [PIG.azure, PIG.scarlet, PIG.yellow, PIG.brownish] as const;
      for (let q = 0; q < wormCount; q++) {
        const variant = Math.floor(4 * rng.u());
        const plumeMat = stuff(scene, 'fanworm' + variant, () => wetTissue({ p1: wormPigments[variant]!, p2: PIG.black, thin: 0.3 }));
        const tubeMat = stuff(scene, 'wormtube', () => ({ base: BASE.sand, p1: PIG.brown, rough: 1, bump: 0.5, fine: 400, skin: 2 }));
        const a = q * GOLD;
        const origin: Vector3 = [0.022 * Math.sqrt(q) * Math.cos(a), 0.022 * Math.sqrt(q) * Math.sin(a), 0];
        const height = sizeM * (0.25 + 0.4 * rng.u());
        const axis = unit([0.4 * rng.n(), 0.4 * rng.n(), 1]);
        const mouth = mad(origin, axis, height);
        const [bx, by] = basis(axis);
        const crownR = sizeM * (0.15 + 0.1 * rng.u());
        const rays = fine > 1 ? 14 : 44;
        pipe(mesh, [mad(origin, axis, -0.02), mad(origin, axis, height * 0.5), mouth], [0.0034, 0.0034, 0.0038], 8, tubeMat, () => [0.4, 0, 0]);
        for (let i = 0; i < rays; i++) {
          const w = TAU * i / rays;
          const out = add(scale(bx, Math.cos(w)), scale(by, Math.sin(w)));
          const pts: Vector3[] = [];
          for (let j = 0; j < 6; j++) {
            const t = j / 5;
            pts.push(mad(mad(mouth, out, 0.002 + crownR * Math.sin(1.4 * t)), axis, crownR * 0.62 * t * (1 - 0.35 * t)));
          }
          pipe(mesh, pts, [0.0007, 0.0007, 0.0006, 0.0006, 0.0005, 0.0003], 3, plumeMat, j => [j % 2 ? 0.9 : 0.35, 0.1, 0]);
          const sideVec = unit(cross(axis, out));
          for (let j = 1; j < 5; j++) {
            for (const z of [-1, 1]) {
              for (const g of [0, 0.5]) {
                const baseV = mesh.nv;
                const p = mad(pts[j]!, sub(pts[j + 1]!, pts[j]!), g);
                const d = unit(sub(pts[j + 1]!, pts[j]!));
                const nn = unit(cross(sideVec, d));
                for (const u of [mad(p, d, -0.0005), mad(p, d, 0.0005), mad(mad(p, sideVec, z * crownR * 0.16), d, crownR * 0.05)]) {
                  mesh.vert(u, nn, 0, 0, [j % 2 ? 0.9 : 0.35, 0.1, 0]);
                }
                mesh.tri(baseV, baseV + 1, baseV + 2, plumeMat);
              }
            }
          }
        }
      }
      return finishColony(scene, [bent(mesh, bend)], [], 0.05, sizeM * 0.8, benthic.name);
    }
    case 'snails': {
      const rng = new Rand(seed * 31);
      const mesh = new Mesh();
      const mat = stuff(scene, 'snail', () => ({ base: BASE.skeleton, p1: PIG.brownish, p2: PIG.pinkcrust, rough: 0.5, f0: 0.004, bump: 0.25, fine: 400 }));
      shell(mesh, mat, sizeM * 0.5, {
        grow: 1.75,
        drop: 1.4 + rng.u(),
        turns: 5,
        ribs: 7,
        fine: fine > 1 ? 1 : 0,
        col: (t, b) => [0.25 + 0.5 * smooth(0, 1, Math.sin(t * 40 + 3 * b)), 0.5, 0],
      });
      return finishColony(scene, [mesh], [], sizeM * 0.4, sizeM * 0.7, benthic.name);
    }
    case 'halimeda': {
      const rng = new Rand(seed * 41);
      const mat = stuff(scene, 'halimeda', () => ({ base: BASE.skeleton, p1: PIG.green, thin: 0.1, rough: 0.8, bump: 0.2, fine: 900, mfp: 0.0005 }));
      const discId = cachedPiece(scene, `halimeda-${fine}`, () => {
        const m = new Mesh();
        const k = fine > 1 ? 7 : 18;
        const verts: Vector3[] = [];
        for (const z of [-0.07, 0.07]) {
          for (let i = 0; i < k; i++) {
            const a = TAU * i / k;
            const r = 0.5 * (1 + 0.12 * Math.cos(3 * a + 1.6));
            verts.push([r * Math.cos(a) * 1.15, z, 0.5 + r * Math.sin(a)]);
          }
        }
        const centers = [m.vert([0, -0.11, 0.5], [0, -1, 0], 0, 0, [0.85, 0, 0]), m.vert([0, 0.11, 0.5], [0, 1, 0], 0, 0, [0.85, 0, 0])];
        const ring = verts.map((p, i) => m.vert(p, unit([p[0] * 0.8, i < k ? -0.8 : 0.8, (p[2] - 0.5) * 0.8]), 0, 0, [0.7, 0, 0]));
        for (let i = 0; i < k; i++) {
          const j = (i + 1) % k;
          m.tri(centers[0]!, ring[i]!, ring[j]!, mat);
          m.tri(centers[1]!, ring[k + j]!, ring[k + i]!, mat);
          m.tri(ring[i]!, ring[k + i]!, ring[k + j]!, mat);
          m.tri(ring[i]!, ring[k + j]!, ring[j]!, mat);
        }
        return m;
      });
      const parts: Part[] = [];
      const growChain = (p: Vector3, d: Vector3, yAxis: Vector3, depth: number): void => {
        if (depth > 11 || p[2] < 0 || len(p) > sizeM) return;
        const g = 0.0095 * (0.75 + 0.4 * rng.u());
        const xAxis = unit(cross(yAxis, d));
        const yy = cross(d, xAxis);
        const bp = bend(p);
        parts.push({
          mesh: discId,
          m: [xAxis[0] * g, yy[0] * g, d[0] * g, bp[0], xAxis[1] * g, yy[1] * g, d[1] * g, bp[1], xAxis[2] * g, yy[2] * g, d[2] * g, bp[2]],
          tint: [0.7 + 0.5 * rng.u(), 1, 1],
        });
        const branches = rng.u() < 0.42 ? 2 : 1;
        for (let i = 0; i < branches; i++) {
          growChain(
            mad(p, d, g * 0.95),
            unit([d[0] + 0.42 * rng.n(), d[1] + 0.42 * rng.n(), d[2] + 0.30 * rng.n() + 0.05]),
            unit([yy[0] + 0.5 * rng.n(), yy[1] + 0.5 * rng.n(), yy[2]]),
            depth + 1,
          );
        }
      };
      for (let i = 0; i < 16; i++) {
        const a = i * GOLD;
        const r = 0.012 * Math.sqrt(i);
        growChain([r * Math.cos(a), r * Math.sin(a), 0], unit([0.8 * Math.cos(a), 0.8 * Math.sin(a), 1]), [-Math.sin(a), Math.cos(a), 0], 0);
      }
      return finishColony(scene, [], parts, sizeM * 0.6, sizeM * 0.8, benthic.name);
    }
    case 'bushy-weed': {
      const rng = new Rand(seed * 43 + 3);
      const mesh = new Mesh();
      const mat = stuff(scene, benthic.name, () => ({
        base: BASE.tissue,
        p1: plan.pigment,
        p2: PIG.black,
        thin: plan.thin,
        rough: 0.5,
        f0: 0.002,
        bump: 0.35,
        fine: 5,
        skin: 3,
      }));
      const stemCount = Math.round(5 + 4 * rng.u());
      const tone = plan.amount * (0.75 + 0.5 * rng.u());
      const growStem = (origin: Vector3, dir: Vector3, lengthM: number, order: number): void => {
        const pts: Vector3[] = [origin];
        const rads: number[] = [0.0017 * (1 - 0.18 * order)];
        let curDir = dir;
        for (let i = 1; i <= 5; i++) {
          curDir = unit([curDir[0] + 0.16 * rng.n(), curDir[1] + 0.16 * rng.n(), curDir[2] + 0.13 * rng.n() + 0.05]);
          pts.push(mad(pts[i - 1]!, curDir, lengthM / 5));
          rads.push(rads[0]! * (1 - 0.1 * (i - 1)));
        }
        pipe(mesh, pts, rads, 4, mat, () => [tone, 0.05, 0]);
        const bladesPerNode = fine > 1 ? 1 : 4;
        for (let i = 1; i < 6; i++) {
          for (let j = 0; j < bladesPerNode; j++) {
            const a = rng.u() * TAU;
            const [bx, by] = basis(curDir);
            const out = unit(add(add(scale(bx, Math.cos(a)), scale(by, Math.sin(a))), scale(curDir, 0.8)));
            const bladeL = plan.bladeLengthM * (0.6 + 0.7 * rng.u()) * (fine > 1 ? 1.6 : 1);
            const segs = fine > 0 ? 5 : plan.ruffle > 0.26 ? 14 : 7;
            const bladePts: Vector3[] = [];
            for (let z = 0; z <= segs; z++) {
              const t = z / segs;
              bladePts.push(mad(mad(pts[i]!, out, bladeL * t), [(rng.s % 7) * 0.01, 0, -1], bladeL * 0.18 * t * t));
            }
            ribbon(
              mesh,
              bladePts,
              t => plan.bladeWidthM * (fine > 1 ? 1.6 : 1) * Math.sin(Math.PI * Math.min(1, 0.08 + 0.92 * t ** 0.7)) ** 0.7 + 0.0002,
              by,
              mat,
              { across: plan.ruffle > 0.3 ? 6 : 2, ruffle: plan.ruffle, waves: 3, seed: i * 7 + j, col: t => [tone * (0.85 + 0.25 * (1 - t)), 0.02, 0] },
            );
            if (plan.hasFloats && rng.u() < 0.5) {
              pipe(mesh, [pts[i]!, mad(pts[i]!, out, 0.006), mad(pts[i]!, out, 0.009), mad(pts[i]!, out, 0.012)], [0.0005, 0.0026, 0.003, 0.0016], 6, mat, () => [tone * 0.7, 0, 0]);
            }
          }
        }
        if (order < 2) {
          for (let i = 0; i < plan.forks; i++) {
            growStem(pts[1 + Math.floor(4 * rng.u())]!, unit([curDir[0] + 0.8 * rng.n(), curDir[1] + 0.8 * rng.n(), curDir[2] + 0.35]), lengthM * 0.62, order + 1);
          }
        }
      };
      for (let i = 0; i < stemCount; i++) {
        const a = i * GOLD;
        growStem([0.006 * Math.cos(a), 0.006 * Math.sin(a), 0], unit([0.55 * Math.cos(a), 0.55 * Math.sin(a), 1]), sizeM * 0.62, 0);
      }
      return finishColony(scene, [bent(mesh, bend)], [], sizeM * 0.35, sizeM, benthic.name);
    }
  }
}

export function buildSeagrassTuft(
  scene: Scene,
  seed: number,
  heightM: Metres,
  bladeCount: number,
  fine: number,
  bend: Bend,
  radiusM = 0.11,
): Mesh {
  const mesh = new Mesh();
  const mat = stuff(scene, 'grass', () => ({
    base: BASE.tissue,
    p1: PIG.green,
    p2: PIG.brown,
    thin: 0.42,
    rough: 0.55,
    f0: 0.0015,
    bump: 0.25,
    fine: 6,
    skin: 3,
  }));
  const rng = new Rand(seed * 101 + 9);
  for (let i = 0; i < bladeCount; i++) {
    const a = rng.u() * TAU;
    const r = radiusM * Math.sqrt(rng.u());
    const bladeL = heightM * (0.45 + 0.6 * rng.u());
    const halfW = 0.0042 * (0.8 + 0.4 * rng.u());
    const segs = fine > 1 ? 3 : 9;
    const lean = 0.12 + 0.3 * rng.u();
    const leanDir = rng.u() * TAU;
    const age = rng.u();
    const pts: Vector3[] = [];
    for (let j = 0; j <= segs; j++) {
      const t = j / segs;
      pts.push([r * Math.cos(a) + Math.cos(leanDir) * lean * bladeL * t ** 1.8, r * Math.sin(a) + Math.sin(leanDir) * lean * bladeL * t ** 1.8, -0.01 + bladeL * t * (1 - 0.16 * t * lean)]);
    }
    const twist = leanDir + 1.2 + rng.n() * 0.7;
    ribbon(mesh, pts, t => halfW * (fine > 1 ? 1.6 : 1) * (t > 0.96 ? 0.6 : 1), [Math.cos(twist), Math.sin(twist), 0], mat, {
      across: fine > 0 ? 1 : 2,
      cup: 0.12,
      seed: i,
      col: t => [0.55 + 0.35 * (1 - t) + 0.1 * age, 0.05 + 0.5 * smooth(0.55, 1, t + 0.4 * age - 0.2), 0],
    });
  }
  return bent(mesh, bend);
}

// source: Hurd & Pilditch 2011 giant kelp blades with ruffled margins and pneumatocyst floats; legacy reef-life/weed.ts
export function buildKelpPlant(
  scene: Scene,
  seed: number,
  depthM: Metres,
  stipes: number,
  fine: number,
  driftAt: (posM: Vector3) => readonly [number, number],
): GrownColony {
  const rng = new Rand(seed * 211 + 4);
  const mesh = new Mesh();
  const mat = stuff(scene, 'kelp', () => ({
    base: BASE.tissue,
    p1: times(PIG.brown, 0.52),
    p2: PIG.black,
    thin: 0.55,
    rough: 0.4,
    f0: 0.002,
    bump: 0.5,
    fine: 9,
    skin: 3,
  }));
  const parts: Part[] = [];
  const bladeMeshes = [0, 1, 2, 3, 4].map(v =>
    cachedPiece(scene, `kelp-leaf-${v}-${fine}`, () => {
      const m = new Mesh();
      const bRng = new Rand(v + 60);
      const segs = fine > 1 ? 5 : 26;
      const pts: Vector3[] = [];
      const droop = 0.5 + 0.5 * bRng.u();
      for (let j = 0; j <= segs; j++) {
        const t = j / segs;
        pts.push([0.05 * Math.sin(t * 5 + v) * t, 0.075 + 0.9 * t * (1 - 0.12 * droop * t), -droop * 0.42 * t * t + 0.03 * Math.sin(t * 9 + v)]);
      }
      pipe(m, [[0, 0, 0], [0, 0.03, 0.004], [0, 0.05, 0.006]], [0.004, 0.0055, 0.008], 6, mat, () => [0.7, 0, 0]);
      pipe(m, [[0, 0.045, 0.006], [0, 0.055, 0.007], [0, 0.075, 0.008], [0, 0.092, 0.007], [0, 0.104, 0.005]], [0.005, 0.014, 0.019, 0.013, 0.005], fine > 1 ? 6 : 12, mat, () => [0.42, 0, 0]);
      ribbon(m, pts, t => 0.078 * Math.sin(Math.PI * Math.min(1, 0.06 + 0.94 * t ** 0.62)) ** 0.8 * (1 - 0.35 * t) + 0.002, [0, 0, 1], mat, {
        across: fine > 1 ? 2 : 8,
        ruffle: 0.30,
        waves: 7 + v,
        seed: v,
        col: (t, u) => [0.62 + 0.22 * noise(t * 4, u, v, 2) + 0.2 * (1 - t), 0.03 + (t > 0.85 ? 0.1 : 0) + 0.02 * Math.abs(u), 0],
      });
      return m;
    }),
  );
  const growHoldfast = (origin: Vector3, dir: Vector3, radM: number, order: number): void => {
    const pts: Vector3[] = [origin];
    const rads: number[] = [radM];
    let curDir = dir;
    for (let i = 0; i < 5; i++) {
      curDir = unit([curDir[0] + 0.3 * rng.n(), curDir[1] + 0.3 * rng.n(), curDir[2] - 0.14]);
      const next = mad(pts[i]!, curDir, 0.035 * (1 - 0.12 * order));
      if (next[2] < 0.004) {
        next[2] = 0.004;
        curDir = unit([curDir[0], curDir[1], 0]);
      }
      pts.push(next);
      rads.push(radM * (1 - 0.1 * i));
    }
    pipe(mesh, pts, rads, fine > 1 ? 4 : 7, mat, () => [0.95, 0.06, 0]);
    if (order < 4) {
      for (let i = 0; i < 2; i++) {
        growHoldfast(pts[4]!, unit([curDir[0] + 0.75 * rng.n(), curDir[1] + 0.75 * rng.n(), curDir[2]]), radM * 0.8, order + 1);
      }
    }
  };
  const hapteraCount = fine > 1 ? 7 : 26;
  for (let i = 0; i < hapteraCount; i++) {
    const a = i * GOLD;
    growHoldfast([0.05 * Math.cos(a), 0.05 * Math.sin(a), 0.16 + 0.05 * rng.u()], unit([Math.cos(a), Math.sin(a), -0.55 - 0.3 * rng.u()]), 0.0065, 0);
  }
  const safeDepthM = Math.max(1.2, depthM);
  for (let s = 0; s < stipes; s++) {
    const a = s * GOLD;
    const stipeL = safeDepthM * (rng.u() < 0.62 ? 1.08 + 0.35 * rng.u() : 0.35 + 0.6 * rng.u());
    const segs = Math.max(6, Math.round(stipeL / 0.16));
    const pts: Vector3[] = [];
    const rads: number[] = [];
    const ox = 0.05 * Math.cos(a);
    const oy = 0.05 * Math.sin(a);
    const spread = 0.45 + 0.8 * rng.u();
    const twist = rng.u() * 9;
    let canopyRun = 0;
    for (let i = 0; i <= segs; i++) {
      const alongL = stipeL * i / segs;
      let z = 0.12 + alongL * 0.97;
      if (z > safeDepthM - 0.06) {
        canopyRun += stipeL / segs;
        z = safeDepthM - 0.06 - 0.10 * Math.min(1, canopyRun) * (0.5 + 0.5 * Math.sin(alongL * 3 + s));
      }
      const u = Math.min(1, z / safeDepthM);
      const [mx, my] = driftAt([ox, oy, z]);
      const bendC = u ** 1.2;
      pts.push([
        ox + Math.cos(a) * spread * u + 0.22 * Math.sin(alongL * 0.7 + twist) * Math.sqrt(u) + mx * bendC + canopyRun * 0.95,
        oy + Math.sin(a) * spread * u + 0.22 * Math.cos(alongL * 0.6 + twist) * Math.sqrt(u) + my * bendC + canopyRun * 0.25 * Math.sin(twist),
        z,
      ]);
      rads.push(0.0052);
    }
    pipe(mesh, pts, rads, fine > 1 ? 4 : 7, mat, () => [0.8, 0.02, 0]);
    for (let i = 3; i < segs; i++) {
      const pos = pts[i]!;
      const dir = unit(sub(pts[i + 1]!, pts[i - 1]!));
      const t = i / segs;
      const fracH = pos[2] / safeDepthM;
      const sideSign = i % 2 ? 1 : -1;
      const phi = twist + i * 0.35 + 0.5 * rng.n();
      const [bx, by] = basis(dir);
      if (fracH < 0.22 && rng.u() < 0.55) continue;
      const out = unit(add(add(scale(bx, sideSign * Math.cos(phi)), scale(by, sideSign * Math.sin(phi))), scale(dir, 0.55)));
      const [mx, my] = driftAt(pos);
      const bladeAxis = unit(add(scale(out, 1.0 + 0.4 * rng.u()), [mx * 0.5 + 0.22, my * 0.5 + 0.05, 0.42 - 0.9 * rng.u() * (1 - fracH)]));
      const scaleM = (0.50 + 0.16 * rng.u()) * (t > 0.95 ? 0.5 : 1) * (0.7 + 0.3 * fracH);
      const zRef = unit(add([0.4 * rng.n(), 0.4 * rng.n(), 0.8], scale(bladeAxis, -0.2)));
      const xx = unit(cross(bladeAxis, zRef));
      const zz = cross(xx, bladeAxis);
      parts.push({
        mesh: bladeMeshes[Math.floor(5 * rng.u())]!,
        m: [
          xx[0] * scaleM, bladeAxis[0] * scaleM, zz[0] * scaleM, pos[0],
          xx[1] * scaleM, bladeAxis[1] * scaleM, zz[1] * scaleM, pos[1],
          xx[2] * scaleM, bladeAxis[2] * scaleM, zz[2] * scaleM, pos[2],
        ],
        tint: [0.85 + 0.35 * rng.u(), 1, 1],
      });
    }
  }
  return finishColony(scene, [mesh], parts, 1.6, safeDepthM, 'giant-kelp');
}

export interface VentChimneyResult {
  readonly mesh: Mesh;
  readonly mouths: readonly Vector3[];
}

// source: legacy reef-life/deep.ts hydrothermal sulphide chimney and vent life
export function buildVentChimney(scene: Scene, seed: number, heightM: Metres, fine = 0): VentChimneyResult {
  const rng = new Rand(seed);
  const cellM = fine === 0
    ? Math.max(0.008, heightM / 250)
    : Math.max(fine > 1 ? 0.04 : 0.016, heightM / (fine > 1 ? 90 : 210));
  const field = new DistanceField([-heightM * 0.42, -heightM * 0.42, -0.2], [heightM * 0.42, heightM * 0.42, heightM * 1.05], cellM, 0.05);
  const mouths: Vector3[] = [];
  const spireCount = 7;
  for (let i = 0; i < spireCount; i++) {
    const a = i * GOLD + rng.u();
    const radial = i ? heightM * (0.09 + 0.17 * Math.sqrt(i / spireCount)) : 0;
    const h = heightM * (i ? 0.25 + 0.45 * rng.u() : 1);
    const w = heightM * (i ? 0.035 + 0.02 * rng.u() : 0.055);
    const pts: Vector3[] = [];
    const rads: number[] = [];
    for (let k = 0; k <= 14; k++) {
      const t = k / 14;
      pts.push([
        radial * Math.cos(a) * (1 - 0.3 * t) + 0.05 * heightM * noise(t * 2.2, i, 0, seed),
        radial * Math.sin(a) * (1 - 0.3 * t) + 0.05 * heightM * noise(t * 2.2, i, 5, seed),
        h * t - 0.1,
      ]);
      rads.push(w * (1.7 - 1.15 * t ** 0.6) * (1 + 0.20 * noise(t * 8, i, 2, seed)));
    }
    field.limb(pts, rads, pts.map(() => 0));
    if (i < 4) mouths.push(pts[14]!);
    if (i % 2) {
      const flange = pts[8]!;
      const dirA = rng.u() * TAU;
      const flangeL = heightM * 0.10;
      field.limb(
        [flange, add(flange, [flangeL * Math.cos(dirA), flangeL * Math.sin(dirA), 0.01]), add(flange, [1.3 * flangeL * Math.cos(dirA), 1.3 * flangeL * Math.sin(dirA), flangeL * 0.9])],
        [w * 0.7, w * 0.8, w * 0.42],
        [0, 0, 0],
      );
    }
  }
  for (let i = 0; i < 16; i++) {
    const a = i * GOLD;
    const radial = heightM * 0.30 * Math.sqrt(i / 16);
    field.ball([radial * Math.cos(a), radial * Math.sin(a), 0], [heightM * 0.09, heightM * 0.09, heightM * (0.05 + 0.05 * rng.u())]);
  }
  const rockMat = stuff(scene, 'sulphide', () => ({ base: BASE.rust, p1: PIG.black, rough: 1, bump: 0.8, fine: 70, skin: 2 }));
  const matMicrobes = stuff(scene, 'microbes', () => ({ base: BASE.white, p1: PIG.orange, rough: 0.95, bump: 0.7, fine: 160, skin: 2, mfp: 0.002 }));
  const built = field.mesh({
    marginM: 0.25,
    relief: p =>
      0.045 * (0.6 - Math.abs(noise(p[0] * 6, p[1] * 6, p[2] * 4, seed)))
      + 0.022 * (0.6 - Math.abs(noise(p[0] * 17, p[1] * 17, p[2] * 12, seed)))
      + 0.008 * noise(p[0] * 50, p[1] * 50, p[2] * 50, seed),
    cut: p => {
      let minDist = 1e9;
      for (const m of mouths) {
        minDist = Math.min(minDist, Math.max(Math.hypot(p[0] - m[0], p[1] - m[1]) - heightM * 0.014, m[2] - 0.25 - p[2]));
      }
      return minDist;
    },
    paint: q => {
      const nVal = noise(q.p[0] * 3, q.p[1] * 3, q.p[2] * 3, seed + 1);
      const hFrac = q.p[2] / heightM;
      return [mix(0.25, 0.95, smooth(0.35, 0.95, hFrac + 0.3 * nVal)), 0, 0];
    },
    mat: q =>
      noise(q.p[0] * 5, q.p[1] * 5, q.p[2] * 4, seed + 7)
      + 0.4 * noise(q.p[0] * 17, q.p[1] * 17, q.p[2] * 17, 3)
      + 0.3 * noise(q.p[0] * 60, q.p[1] * 60, q.p[2] * 60, 4)
      > 0.62 + 1.6 * (q.p[2] / heightM)
        ? matMicrobes
        : rockMat,
  });
  return { mesh: built.mesh, mouths };
}

export function buildSmokeVolume(
  scene: Scene,
  seed: number,
  heightM: Metres,
  mouthWidthM: Metres,
  seepDensity: number,
  gridSize: readonly [number, number, number] = [44, 44, 96],
): { readonly objectIndex: number; readonly volumeIndex: number; readonly volume: Volume } {
  const n: [number, number, number] = [gridSize[0], gridSize[1], gridSize[2]];
  const halfWidthM = heightM * 0.24;
  const dens = new Float32Array(n[0] * n[1] * n[2]);
  const col = new Uint8Array(4 * dens.length).fill(128);
  const mat = stuff(scene, 'smoke', () => ({ base: flat(0.018), bump: 0, fine: 0, rough: 1 }));
  for (let k = 0; k < n[2]; k++) {
    for (let j = 0; j < n[1]; j++) {
      for (let i = 0; i < n[0]; i++) {
        const z = (k + 0.5) / n[2] * heightM;
        const x = ((i + 0.5) / n[0] * 2 - 1) * halfWidthM;
        const y = ((j + 0.5) / n[1] * 2 - 1) * halfWidthM;
        const width = mouthWidthM + 0.14 * z;
        const cx = 0.11 * z * noise(z * 0.9, seed, 0, 1) - 0.06 * z;
        const cy = 0.10 * z * noise(z * 0.9, seed, 4, 1);
        const s = 1 / (mouthWidthM * 2 + 0.22 * z);
        const turb = 0.55 * noise(x * s * 1.3, y * s * 1.3, z * s * 1.1 - 2, seed)
          + 0.35 * noise(x * s * 2.9, y * s * 2.9, z * s * 2.5, seed + 1)
          + 0.2 * noise(x * s * 6, y * s * 6, z * s * 5, seed + 2);
        const r = Math.hypot(x - cx, y - cy) / width - 0.35 * turb;
        const densityVal = smooth(1.05, 0.52, r) * smooth(-0.65, 0.55, turb + 0.52);
        const idx = (k * n[1] + j) * n[0] + i;
        dens[idx] = seepDensity * densityVal * (mouthWidthM / width) ** 1.15 * smooth(heightM, heightM * 0.70, z) / mouthWidthM;
        col[4 * idx + 3] = 0;
      }
    }
  }
  const volume: Volume = { n, lo: [-halfWidthM, -halfWidthM, 0], hi: [halfWidthM, halfWidthM, heightM], dens, col, leaf: mat, wood: mat };
  const volumeIndex = scene.vol.push(volume) - 1;
  const objectIndex = scene.object([{ vol: volumeIndex, m: UNIT }]);
  return { objectIndex, volumeIndex, volume };
}

export function buildTubeWorms(scene: Scene, seed: number, wormCount: number, clusterRadiusM: Metres, heightM: Metres, fine = 0): Mesh {
  const mesh = new Mesh();
  const rng = new Rand(seed);
  const tubeMat = stuff(scene, 'chitin', () => ({ base: BASE.white, p1: PIG.brownish, rough: 0.6, bump: 0.25, fine: 160, mfp: 0.004 }));
  const gillMat = stuff(scene, 'gills', () => ({ base: BASE.tissue, p1: PIG.scarlet, rough: 0.5, f0: 0.003, bump: 0.5, fine: 500, mfp: 0.002, thin: 0.1 }));
  for (let i = 0; i < wormCount; i++) {
    const a = i * GOLD;
    const u = Math.sqrt((i + 0.5) / wormCount);
    const radial = clusterRadiusM * u;
    const h = heightM * (0.45 + 0.6 * rng.u()) * (1.1 - 0.5 * u * u);
    const lean = 0.55 * u + 0.12 * rng.n();
    const pts: Vector3[] = [];
    const rads: number[] = [];
    const thickM = 0.010 + 0.005 * rng.u();
    const sd = rng.u() * 40;
    const segs = fine ? 5 : 13;
    for (let j = 0; j <= segs; j++) {
      const t = j / segs;
      const out = radial + lean * h * t ** 1.5;
      pts.push([out * Math.cos(a) + 0.05 * h * noise(t * 2.4, sd, 1, 3), out * Math.sin(a) + 0.05 * h * noise(t * 2.4, sd, 8, 3), h * t - 0.03]);
      rads.push(thickM * (0.72 + 0.34 * t + 0.04 * Math.sin(j * 2.6)));
    }
    pipe(mesh, pts, rads, fine ? 6 : 12, tubeMat, j => [0.03 + 0.35 * smooth(0.5, 0, j / segs) * (0.6 + 0.4 * noise(j, sd, 1, 1)), 0, 0]);
    const endDir = unit(sub(pts[segs]!, pts[segs - 1]!));
    const mouth = pts[segs]!;
    const plumeL = 0.09 + 0.10 * rng.u();
    if (rng.u() >= 0.9) continue;
    const plumeMesh = new Mesh();
    lathe(plumeMesh, [[0.55, -0.04, 0.3], [0.62, 0.03, 0.4], [0.5, 0.05, 0.9]], 10, tubeMat);
    lathe(plumeMesh, [[0.5, 0, 1], [1.05, 0.25 * plumeL / thickM, 0.95], [1.2, 0.55 * plumeL / thickM, 0.8], [0.8, 0.85 * plumeL / thickM, 0.75], [0, plumeL / thickM, 0.7]], fine ? 8 : 30, gillMat, {
      warp: (b, j, r, z) => {
        const frill = j && j < 4 ? 1 + 0.16 * Math.cos(9 * b) + 0.08 * Math.cos(17 * b + j) : 1;
        const flatRatio = 0.55 + 0.45 * Math.abs(Math.cos(b));
        return [r * frill * Math.cos(b), r * frill * flatRatio * Math.sin(b), z];
      },
    });
    mesh.add(plumeMesh, along(endDir, [rng.n(), rng.n(), 0], mouth, thickM));
  }
  return mesh;
}

export function buildVentShrimp(scene: Scene): Mesh {
  const mesh = new Mesh();
  const mat = stuff(scene, 'shrimp', () => ({ base: BASE.white, p1: PIG.scarlet, thin: 0.3, mfp: 0.002, bump: 0.1 }));
  const pts: Vector3[] = [];
  const rads: number[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    pts.push([0.5 - t, 0, 0.16 * Math.sin(Math.PI * t ** 1.3)]);
    rads.push(0.085 * Math.sin(Math.PI * (0.08 + 0.80 * t)) ** 0.6 * (1 + 0.06 * Math.sin(i * 3)));
  }
  pipe(mesh, pts, rads, 9, mat, () => [0.25, 0, 0]);
  for (let i = 0; i < 10; i++) {
    const s = i % 2 ? 1 : -1;
    const x = 0.32 - 0.05 * i;
    pipe(mesh, [[x, s * 0.05, 0.02], [x - 0.02, s * 0.16, -0.10], [x + 0.03, s * 0.2, -0.24]], [0.012, 0.01, 0.005], 4, mat, () => [0.2, 0, 0]);
  }
  for (const s of [-1, 1]) {
    pipe(mesh, [[0.5, s * 0.03, 0.03], [0.85, s * 0.16, 0.14], [1.25, s * 0.35, 0.05]], [0.006, 0.004, 0.002], 3, mat, () => [0.3, 0, 0]);
  }
  for (let i = -1; i < 2; i++) {
    pipe(mesh, [[-0.5, 0, 0.05], [-0.64, 0.07 * i, 0.03]], [0.05, 0.035], 5, mat, () => [0.3, 0, 0]);
  }
  return mesh;
}

export function buildWhiteAnemone(scene: Scene, variant: number, fine = 0): Mesh {
  const mat = stuff(scene, 'white-anemone', () => ({ base: BASE.tissue, p1: PIG.rose, thin: 0.2, mfp: 0.005, bump: 0.05 }));
  return crown(mat, { arms: 26, rows: 2, long: 0.6, fat: 0.03, bow: 0.9, body: 0.5, fine, seed: variant, col: [[0.25, 0, 0], [0.05, 0, 0]] });
}

// source: Haddock & Case 1999 marine bioluminescence peaking 440-506 nm; legacy reef-life/deep.ts
export function buildDrifter(scene: Scene, seed: number, kind: 'comb' | 'chain' | 'spark'): Mesh {
  const mesh = new Mesh();
  const rng = new Rand(seed);
  const clearMat = stuff(scene, 'clear', () => ({
    base: flat(0.25),
    p1: PIG.orange,
    p2: PIG.violet,
    thin: 0.88,
    mfp: 0.004,
    rough: 0.2,
    f0: 0.002,
    bump: 0,
  }));
  const blueGlow = stuff(scene, 'cold-light', () => ({ base: flat(0.3), glow: band(l => 1.6 * Math.exp(-(((l - 470) / 26) ** 2))), bump: 0 }));
  const greenGlow = stuff(scene, 'cold-green', () => ({ base: flat(0.3), glow: band(l => 1.6 * Math.exp(-(((l - 506) / 24) ** 2))), bump: 0 }));
  if (kind === 'comb') {
    const profile: [number, number, number?][] = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      profile.push([0.33 * Math.sin(Math.PI * (0.02 + 0.93 * t)) ** 0.7, 0.9 * t - 0.45, 0.1]);
    }
    lathe(mesh, profile, 48, clearMat, {
      warp: (a, _i, r, z) => {
        const lobe = 1 - 0.07 * Math.cos(8 * a);
        return [r * lobe * Math.cos(a), r * lobe * Math.sin(a) * 0.85, z];
      },
    });
    for (let row = 0; row < 8; row++) {
      const a = TAU * (row + 0.5) / 8;
      for (let i = 2; i < 23; i++) {
        const [r, z] = profile[i]!;
        const c: Vector3 = [r * 1.075 * Math.cos(a), r * 1.075 * Math.sin(a) * 0.85, z];
        const side: Vector3 = [-Math.sin(a), Math.cos(a), 0];
        const pulse = Math.exp(-(((i / 23 - ((row * 0.37) % 1)) / 0.3) ** 2));
        pipe(mesh, [mad(c, side, -0.022), mad(c, side, 0.022)], [0.006, 0.006], 4, row % 3 ? blueGlow : greenGlow, () => [0, 0, 0.15 + 0.9 * pulse]);
      }
    }
  } else if (kind === 'chain') {
    const count = 90;
    let pos: Vector3 = [0, 0, 0];
    let theta = 0.3;
    let psi = 0;
    for (let i = 0; i < count; i++) {
      const t = i / count;
      theta += 0.10 * Math.sin(t * 7 + seed);
      psi += 0.05 * Math.cos(t * 5);
      const dir: Vector3 = [Math.cos(theta) * Math.cos(psi), Math.sin(psi), Math.sin(theta) * 0.6];
      const next = mad(pos, dir, 0.05);
      const bell = new Mesh();
      lathe(bell, [[0.2, -0.8], [0.7, -0.3], [0.8, 0.3], [0.3, 0.9], [0, 0.95]], 12, clearMat);
      mesh.add(bell, along(unit([rng.n(), rng.n(), rng.n()]), dir, pos, 0.03));
      pipe(mesh, [pos, next], [0.004, 0.004], 5, clearMat);
      const bead = new Mesh();
      lathe(bead, [[0.6, -0.6], [1, 0], [0.6, 0.6], [0, 0.9]], 7, i % 9 === 4 ? greenGlow : blueGlow);
      mesh.add(bead, along([0, 0, 1], [1, 0, 0], mad(pos, [0, 0, 1], -0.02), 0.008), [1, 1, 0.4 + 1.1 * rng.u()]);
      if (i % 3 === 0) {
        pipe(mesh, [pos, mad(pos, [0.1 * rng.n(), 0.1 * rng.n(), -1], 0.15), mad(pos, [0.25 * rng.n(), 0.25 * rng.n(), -1], 0.36)], [0.002, 0.0015, 0.0006], 3, blueGlow, () => [0, 0, 0.12]);
      }
      pos = next;
    }
  } else {
    const bead = new Mesh();
    lathe(bead, [[0.7, -0.5], [1, 0], [0.6, 0.6], [0, 0.85]], 7, seed % 5 === 0 ? greenGlow : blueGlow);
    mesh.add(bead, UNIT, [1, 1, 1.5]);
  }
  return mesh;
}

export function buildRubbleChip(scene: Scene, variant: number): Mesh {
  const mesh = new Mesh();
  const rng = new Rand(variant + 300);
  const mat = variant % 3 === 0
    ? crustMaterial(scene)
    : variant % 3 === 1
      ? turfMaterial(scene)
      : stuff(scene, 'old-coral', () => ({ base: BASE.skeleton, p1: times(PIG.brown, 0.5), p2: PIG.green, bump: 0.6, fine: 300, skin: 2 }));
  const lengthM = 0.03 + 0.05 * rng.u();
  const radM = 0.004 + 0.005 * rng.u();
  const pts: Vector3[] = [];
  const rads: number[] = [];
  for (let i = 0; i <= 9; i++) {
    const t = i / 9 - 0.5;
    pts.push([lengthM * t, 0.012 * Math.sin(t * 2 + variant), radM * 0.6 + 0.004 * rng.u()]);
    rads.push(radM * (1 + 0.22 * rng.n()) * (Math.abs(t) > 0.45 ? 0.75 : 1));
  }
  pipe(mesh, pts, rads, 9, mat, () => [0.6, 0.3, 0]);
  if (variant % 2) {
    pipe(mesh, [pts[5]!, mad(pts[5]!, [0.3, 1, 0.35], lengthM * 0.18), mad(pts[5]!, [0.5, 1, 0.5], lengthM * 0.36)], [radM * 0.9, radM * 0.8, radM * 0.6], 8, mat, () => [0.6, 0.3, 0]);
  }
  return mesh;
}

export function substrateMaterials(scene: Scene): readonly number[] {
  const lowCoral = (name: string, p2: number[], bump = 0.4): number =>
    stuff(scene, 'low-' + name, () => ({ base: BASE.skeleton, p1: PIG.algae, p2, skin: 4, fine: 420, bump, mfp: 0.001 }));
  return [
    stuff(scene, 'sand', () => ({ base: BASE.sand, p1: PIG.brown, p2: PIG.brownish, skin: 5, fine: 900, bump: 0.35, rough: 1 })),
    turfMaterial(scene),
    crustMaterial(scene),
    lowCoral('brown', PIG.none),
    lowCoral('rose', PIG.rose),
    stuff(scene, 'crust-sponge', () => ({ base: BASE.tissue, p1: PIG.scarlet, p2: PIG.black, skin: 4, fine: 240, bump: 0.3 })),
    lowCoral('green', PIG.yellow),
    stuff(scene, 'basalt', () => ({ base: BASE.basalt, p1: PIG.orange, p2: PIG.none, skin: 2, fine: 60, bump: 0.7, rough: 0.95 })),
    stuff(scene, 'pale-mat', () => ({ base: BASE.white, p1: PIG.orange, skin: 2, fine: 160, bump: 0.6, mfp: 0.002 })),
  ];
}

export function growOrganism(scene: Scene, order: GrowthOrder): GrownColony {
  const clampedLevel = Math.min(FAR_CELLS.length - 1, Math.max(0, order.level));
  const farCells = FAR_CELLS[clampedLevel]!;
  if (farCells > 0) {
    const temp = new Scene();
    const base = order.record.guild === 'stony-coral'
      ? buildCoralColony(temp, order.record, order.seed, order.sizeM, order.env, 2, order.state, order.hueIndex)
      : buildBenthicColony(temp, order.record, order.seed, order.sizeM, 2, stillBend);
    const remap = table(temp).map(entry => stuff(scene, entry.name, () => entry.s));
    const clustered = thinMesh(temp, base.parts, farCells);
    clustered.m = clustered.m.map(idx => remap[idx]!);
    return { ...base, parts: [{ mesh: scene.add(clustered), m: UNIT }], triangles: clustered.nt };
  }
  if (order.record.guild === 'stony-coral') {
    return buildCoralColony(scene, order.record, order.seed, order.sizeM, order.env, clampedLevel, order.state, order.hueIndex);
  }
  const limp = order.record.traits.limpness;
  const bend = limp > 0 && order.swell
    ? swayBend(
        order.swell,
        [-(order.phase01 ?? 0) * 60 * Math.cos(order.swell.headingRad), 0, -(order.depthM ?? 6)],
        order.sizeM * 0.8,
        limp,
        0,
      )
    : stillBend;
  return buildBenthicColony(scene, order.record, order.seed, order.sizeM, clampedLevel, bend);
}

export function findOrganismRecord(name: string): ReefOrganismRecord | undefined {
  return CORALS[name] ?? BENTHICS[name];
}

export { crowd };
