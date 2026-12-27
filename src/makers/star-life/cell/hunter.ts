import { PcgGenerator } from '../random';
import { crossVec, dotVec, ico, shellFbm, turnOf, unitVec, type Mesh, type Vec3 } from './shell';
import hunterData from './hunters.json';

export type Turn = [Vec3, Vec3, Vec3];

export interface Copy {
  readonly at: Vec3;
  readonly r: number;
  readonly turn: Turn;
  readonly kind: number;
  readonly stuff: number;
}

export interface Stuff {
  readonly type: number;
  readonly R0: number;
  readonly rough: number;
  readonly vary: number;
  readonly through: number;
  readonly ior: number;
  readonly sig: number;
  readonly g: number;
  readonly alb: Vec3;
  readonly abs: Vec3;
  readonly bump: number;
  readonly bumpk: number;
}

export type HunterId = keyof typeof hunterData.hunters;
export type HunterRecord = Record<
  'seed' | 'size' | 'arms' | 'reach' | 'stout' | 'wander' | 'web' | 'crumple' | 'metal' | 'cloud' | 'grains',
  number
>;

export const HUNTER_DESIGNS: Readonly<Record<HunterId, HunterRecord>> = {
  taumoeba: { ...hunterData.hunters.taumoeba },
  netter: { ...hunterData.hunters.netter },
};

export const HUNTER_RANGES = hunterData.ranges, HUNTER_PARTS = hunterData.parts;
export const BASE_HUNTER: HunterRecord = { ...hunterData.hunters.taumoeba };

export const hunterDesign = (id: HunterId): HunterRecord => ({ ...HUNTER_DESIGNS[id] });

export interface Held {
  readonly at: Vec3;
  readonly r: number;
}

export interface Cup extends Held {
  readonly close: number;
}

const { sin, abs, max, min, sqrt, floor, ceil, PI } = Math;

function smoothMin(a: number, b: number, radius: number): number {
  const h = min(1, max(0, 0.5 + 0.5 * (b - a) / radius));
  return b + (a - b) * h - radius * h * (1 - h);
}

function makePlainMesh(positions: Float32Array, triangles: Uint32Array): Mesh {
  const weights = new Float32Array(positions.length / 3 * 4);
  for (let i = 2; i < weights.length; i += 4) weights[i] = 1;
  return { p: positions, w: weights, t: triangles };
}

// source: Surface Nets isosurface extraction over a regular 3D signed distance grid (cloud/star-life hunter.py).
export function nets(
  field: Float32Array,
  dimensions: readonly [number, number, number],
  origin: Vec3,
  step: number,
): Mesh {
  const [dimX, dimY, dimZ] = dimensions;
  const indexAt = (ix: number, iy: number, iz: number): number => (ix * dimY + iy) * dimZ + iz;
  const cellVertex = new Int32Array(field.length).fill(-1);
  const positions: number[] = [];
  const triangles: number[] = [];
  const strides = [dimY * dimZ, dimZ, 1] as const;

  for (let ix = 0; ix < dimX - 1; ix++) {
    for (let iy = 0; iy < dimY - 1; iy++) {
      for (let iz = 0; iz < dimZ - 1; iz++) {
        const base = indexAt(ix, iy, iz);
        let insideCorners = 0;
        for (let corner = 0; corner < 8; corner++) {
          const offset = (corner >> 2) * dimY * dimZ + ((corner >> 1) & 1) * dimZ + (corner & 1);
          insideCorners += Number(field[base + offset]! < 0);
        }
        if (!insideCorners || insideCorners === 8) continue;
        const cornerVals = [0, 1, 2, 3, 4, 5, 6, 7].map(
          corner => field[base + (corner >> 2) * dimY * dimZ + ((corner >> 1) & 1) * dimZ + (corner & 1)]!,
        );
        const sum = [0, 0, 0];
        let crossings = 0;
        for (let a = 0; a < 8; a++) {
          for (const bit of [1, 2, 4]) {
            const b = a | bit;
            if (b === a || (cornerVals[a]! < 0) === (cornerVals[b]! < 0)) continue;
            const frac = cornerVals[a]! / (cornerVals[a]! - cornerVals[b]!);
            sum[0]! += (a >> 2) + (bit === 4 ? frac : 0);
            sum[1]! += ((a >> 1) & 1) + (bit === 2 ? frac : 0);
            sum[2]! += (a & 1) + (bit === 1 ? frac : 0);
            crossings++;
          }
        }
        cellVertex[base] = positions.length / 3;
        positions.push(
          (ix + sum[0]! / crossings) * step + origin[0],
          (iy + sum[1]! / crossings) * step + origin[1],
          (iz + sum[2]! / crossings) * step + origin[2],
        );
      }
    }
  }

  for (let axis = 0; axis < 3; axis++) {
    const axisB = (axis + 1) % 3;
    const axisC = (axis + 2) % 3;
    const strideA = strides[axis]!;
    const strideB = strides[axisB]!;
    const strideC = strides[axisC]!;
    const low = [1, 1, 1];
    const high = dimensions.map(d => d - 1);
    low[axis] = 0;
    for (let ix = low[0]!; ix < high[0]!; ix++) {
      for (let iy = low[1]!; iy < high[1]!; iy++) {
        for (let iz = low[2]!; iz < high[2]!; iz++) {
          const base = indexAt(ix, iy, iz);
          const insideHere = field[base]! < 0;
          if (insideHere === (field[base + strideA]! < 0)) continue;
          const quad = [cellVertex[base]!, cellVertex[base - strideB]!, cellVertex[base - strideB - strideC]!, cellVertex[base - strideC]!];
          if (!insideHere) quad.reverse();
          triangles.push(quad[0]!, quad[1]!, quad[2]!, quad[0]!, quad[2]!, quad[3]!);
        }
      }
    }
  }
  return makePlainMesh(Float32Array.from(positions), Uint32Array.from(triangles));
}

export interface Arm {
  readonly p: Vec3[];
  readonly r: number[];
}

const ARM_PLACES = 14;

export function arms(hunter: HunterRecord, cups: readonly Cup[], seedling = 0): Arm[] {
  const gen = new PcgGenerator([Math.trunc(hunter.seed), seedling]);
  const bodySize = hunter.size;
  const armCount = Math.round(hunter.arms);
  const candidates = [
    ...cups.map(cup => unitVec(cup.at)),
    ...Array.from({ length: 60 }, () => unitVec([gen.gauss(), gen.gauss(), gen.gauss() * 0.75])),
  ];
  const chosenDirs: Vec3[] = [];
  for (const dir of candidates) {
    if (chosenDirs.length < armCount && chosenDirs.every(prev => dotVec(dir, prev) < 0.72)) chosenDirs.push(dir);
  }
  const uniform = (low: number, high: number): number => low + (high - low) * gen.random();
  return chosenDirs.map((dir, idx) => {
    let reachLen = bodySize * (0.55 + hunter.reach * uniform(0.55, 1.15));
    let swayScale = 1;
    const perpA = unitVec(crossVec(dir, [0.3, 0.2, 1]));
    const perpB = crossVec(dir, perpA);
    if (idx < cups.length) {
      reachLen = Math.hypot(...cups[idx]!.at) - cups[idx]!.r * 0.6;
      swayScale = 0.3;
    }
    const freq1 = uniform(2, 5);
    const amp1 = gen.gauss();
    const freq2 = uniform(2, 5);
    const amp2 = gen.gauss();
    const freq3 = uniform(7, 12);
    const phase3 = uniform(0, 6);
    const samples = Array.from({ length: ARM_PLACES }, (_, step) => step / (ARM_PLACES - 1));
    return {
      p: samples.map(u => {
        const bend = hunter.wander * swayScale * reachLen * 0.35 * sin(PI * u * (swayScale === 1 ? 0.5 : 1));
        return [0, 1, 2].map(
          axis => dir[axis]! * reachLen * u + bend * (perpA[axis]! * sin(u * freq1) * amp1 + perpB[axis]! * sin(u * freq2) * amp2),
        ) as Vec3;
      }),
      r: samples.map(
        u =>
          bodySize *
          hunter.stout *
          (1.15 - 0.75 * u ** 0.7) *
          (1 + 0.22 * sin(u * freq3 + phase3)) *
          (swayScale === 1 ? 1 : 1.1),
      ),
    };
  });
}

const COARSE_BLOCK = 8;

export function flesh(
  hunter: HunterRecord,
  prey: readonly Held[],
  cups: readonly Cup[],
  curves: readonly Arm[],
  gridSide = 150,
): Mesh {
  const bodySize = hunter.size;
  const seed = Math.trunc(hunter.seed);
  const webRadius = hunter.web * bodySize * 0.30;
  const bound = bodySize * (1.1 + hunter.reach * 1.15) + 0.8;
  const low: Vec3 = [-bound, -bound, -bound];
  const high: Vec3 = [bound, bound, bound];
  for (const held of [...cups, ...prey]) {
    for (let axis = 0; axis < 3; axis++) {
      low[axis] = min(low[axis]!, held.at[axis]! - held.r - 1.2);
      high[axis] = max(high[axis]!, held.at[axis]! + held.r + 1.2);
    }
  }
  const step = max(...high.map((val, axis) => val - low[axis]!)) / gridSide;
  const dimensions = high.map((val, axis) => ceil((val - low[axis]!) / step) + 1) as [number, number, number];
  const [dimX, dimY, dimZ] = dimensions;
  let grid = new Float32Array(dimX * dimY * dimZ);

  const armCapsules = curves.map(curve =>
    Float64Array.from(
      curve.p.slice(1).flatMap((endPt, segIdx) => {
        const startPt = curve.p[segIdx]!;
        const edge = [endPt[0] - startPt[0], endPt[1] - startPt[1], endPt[2] - startPt[2]];
        return [...startPt, ...edge, 1 / dotVec(edge, edge), curve.r[segIdx]!, curve.r[segIdx + 1]! - curve.r[segIdx]!];
      }),
    ),
  );

  const armDistance = (capsules: Float64Array, px: number, py: number, pz: number): number => {
    let best = 9e9;
    for (let offset = 0; offset < capsules.length; offset += 9) {
      const qx = px - capsules[offset]!;
      const qy = py - capsules[offset + 1]!;
      const qz = pz - capsules[offset + 2]!;
      const ex = capsules[offset + 3]!;
      const ey = capsules[offset + 4]!;
      const ez = capsules[offset + 5]!;
      const frac = min(1, max(0, (qx * ex + qy * ey + qz * ez) * capsules[offset + 6]!));
      const dx = qx - frac * ex;
      const dy = qy - frac * ey;
      const dz = qz - frac * ez;
      const dist = sqrt(dx * dx + dy * dy + dz * dz) - (capsules[offset + 7]! + capsules[offset + 8]! * frac);
      best = smoothMin(best, dist, 0.12);
    }
    return best;
  };

  const cupAxes = cups.map(cup => unitVec(cup.at));
  const evaluateSdf = (px: number, py: number, pz: number): number => {
    let val = sqrt(px * px + py * py + 1.18 * 1.18 * pz * pz) - bodySize * 0.50;
    for (const capsules of armCapsules) val = smoothMin(val, armDistance(capsules, px, py, pz), webRadius);
    for (const item of prey) {
      val = smoothMin(val, sqrt((px - item.at[0]) ** 2 + (py - item.at[1]) ** 2 + (pz - item.at[2]) ** 2) - item.r * 1.32, 0.5 * webRadius);
    }
    cups.forEach((cup, idx) => {
      const rel: Vec3 = [px - cup.at[0], py - cup.at[1], pz - cup.at[2]];
      const dist = sqrt(dotVec(rel, rel));
      const angle = Math.acos(min(1, max(-1, -dotVec(rel, cupAxes[idx]!) / max(dist, 1e-6)))) / PI;
      const relDir = unitVec(rel);
      const lipEdge = cup.close + 0.07 * shellFbm(relDir[0], relDir[1], relDir[2], 1.7, seed + 5, 3);
      const wallThick = cup.r * (0.10 + 0.30 * min(1, max(0, 1 - angle / max(lipEdge, 0.05))) ** 0.8);
      const cupShell = max(abs(dist - cup.r * 1.10 - wallThick * 0.9) - wallThick, (angle - lipEdge) * PI * dist * 0.8);
      val = max(smoothMin(val, cupShell, 0.28 * cup.r), -(dist - cup.r * 1.075));
    });
    return val;
  };

  const skipMargin = COARSE_BLOCK * step * 0.87 * 1.3 + 0.3 + 1.2 * hunter.crumple * bodySize;
  const fineCrumple = 0.02 + 0.23 * min(1, hunter.crumple * 7) ** 3;
  for (let x0 = 0; x0 < dimX; x0 += COARSE_BLOCK) {
    for (let y0 = 0; y0 < dimY; y0 += COARSE_BLOCK) {
      for (let z0 = 0; z0 < dimZ; z0 += COARSE_BLOCK) {
        const blockCenter = evaluateSdf(
          low[0] + step * (x0 + COARSE_BLOCK / 2),
          low[1] + step * (y0 + COARSE_BLOCK / 2),
          low[2] + step * (z0 + COARSE_BLOCK / 2),
        );
        const farFromSkin = abs(blockCenter) > skipMargin;
        for (let ix = x0; ix < min(dimX, x0 + COARSE_BLOCK); ix++) {
          for (let iy = y0; iy < min(dimY, y0 + COARSE_BLOCK); iy++) {
            for (let iz = z0; iz < min(dimZ, z0 + COARSE_BLOCK); iz++) {
              const px = low[0] + step * ix;
              const py = low[1] + step * iy;
              const pz = low[2] + step * iz;
              grid[(ix * dimY + iy) * dimZ + iz] = farFromSkin
                ? blockCenter
                : evaluateSdf(px, py, pz) +
                  hunter.crumple *
                    bodySize *
                    (0.55 * shellFbm(px, py, pz, 1.5 / bodySize, seed + 20, 2) + fineCrumple * shellFbm(px, py, pz, 2.2, seed + 23, 2));
            }
          }
        }
      }
    }
  }

  for (const [stride, axisLen] of [[dimY * dimZ, dimX], [dimZ, dimY], [1, dimZ]] as const) {
    const smoothed = new Float32Array(grid.length);
    for (let idx = 0; idx < grid.length; idx++) {
      const coord = floor(idx / stride) % axisLen;
      const prev = coord ? idx - stride : idx + stride * (axisLen - 1);
      const next = coord < axisLen - 1 ? idx + stride : idx - stride * (axisLen - 1);
      smoothed[idx] = 0.25 * grid[prev]! + 0.5 * grid[idx]! + 0.25 * grid[next]!;
    }
    grid = smoothed;
  }
  return nets(grid, dimensions, low, step);
}

export interface PlacedHunter {
  readonly copies: Copy[];
  readonly kinds: Mesh[];
  readonly stuffs: Partial<Stuff>[];
}

const STUFF_FLESH = 1;
const STUFF_SKIN = 2;
const STUFF_DROP = 3;
const IDENTITY_TURN: Turn = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

export function placed(
  hunter: HunterRecord,
  at: Vec3,
  turn: Turn,
  options: {
    readonly prey?: readonly Held[];
    readonly cup?: readonly Cup[];
    readonly sick?: number;
    readonly n?: number;
    readonly seedling?: number;
    readonly shells?: readonly (readonly [number, number])[];
    readonly kinds: number;
    readonly stuffs: number;
  },
): PlacedHunter {
  const { prey = [], cup = [], sick = 0, n = 150, seedling = 0, shells = [] } = options;
  const gen = new PcgGenerator([Math.trunc(hunter.seed), 5, seedling]);
  const deformed: HunterRecord = {
    ...hunter,
    crumple: hunter.crumple + 0.13 * sick,
    reach: hunter.reach * (1 - 0.75 * sick),
    size: hunter.size * (1 - 0.22 * sick),
    stout: hunter.stout * (1 + 0.2 * sick),
  };
  const armCurves = arms(deformed, cup, seedling);
  const metalShare = hunter.metal;
  const bodySize = deformed.size;
  const absorption: Vec3 = [
    0.012 * (0.5 + 1.6 * metalShare) * (1 + 1.5 * sick),
    0.030 * (0.5 + 1.6 * metalShare) * (1 + 1.5 * sick),
    0.075 * (0.5 + 1.6 * metalShare) * (1 + 1.5 * sick),
  ];
  const grainBall = ico(4);
  const grainPositions = new Float32Array(grainBall.v.length);
  for (let i = 0; i < grainPositions.length; i += 3) {
    const bump = 1 + 0.10 * shellFbm(grainBall.v[i]!, grainBall.v[i + 1]!, grainBall.v[i + 2]!, 1.5, 3, 2);
    for (let axis = 0; axis < 3; axis++) grainPositions[i + axis] = grainBall.v[i + axis]! * bump;
  }

  const kinds = [flesh(deformed, prey, cup, armCurves, n), makePlainMesh(grainPositions, grainBall.t)];
  const bodyKind = options.kinds;
  const grainKind = options.kinds + 1;
  const fleshStuff = options.stuffs;
  const darkStuff = fleshStuff + 1;
  const paleStuff = fleshStuff + 2;
  const nucleusStuff = fleshStuff + 3;
  const vacuoleStuff = fleshStuff + 4;

  const stuffs: Partial<Stuff>[] = [
    {
      type: STUFF_FLESH,
      ior: 1.05,
      sig: hunter.cloud * (1 + 14 * sick),
      g: 0.88 - 0.25 * sick,
      alb: [0.995, 0.985 - 0.02 * sick, 0.95 - 0.08 * sick],
      abs: absorption,
    },
    { type: STUFF_SKIN, R0: 0.08, rough: 0.35, alb: [0.20, 0.085, 0.035] },
    { type: STUFF_SKIN, R0: 0.04, rough: 0.5, alb: [0.78, 0.70, 0.52], through: 0.6 },
    { type: STUFF_DROP, ior: 1.03, sig: 1.1, g: 0.8, alb: [0.99, 0.97, 0.92], abs: [0.05, 0.07, 0.10] },
    { type: STUFF_DROP, ior: 0.965, abs: [0.02, 0.03, 0.06] },
  ];

  const toWorld = (local: Vec3): Vec3 =>
    [0, 1, 2].map(axis => at[axis]! + local[0] * turn[0][axis]! + local[1] * turn[1][axis]! + local[2] * turn[2][axis]!) as Vec3;

  const copies: Copy[] = [
    { at, r: 1, turn, kind: bodyKind, stuff: fleshStuff },
    { at: toWorld([-0.10 * bodySize, 0.06 * bodySize, 0.05]), r: 0.24 * bodySize, turn: IDENTITY_TURN, kind: grainKind, stuff: nucleusStuff },
  ];

  for (let i = 0; i < Math.trunc(hunter.grains); i++) {
    const arm = armCurves[gen.integer(armCurves.length)]!;
    const seg = Math.trunc(min(12, gen.random() ** 1.3 * 13));
    const offsetDir = unitVec([gen.gauss(), gen.gauss(), gen.gauss()]);
    const radial = arm.r[seg]! * 0.72 * gen.random() ** 0.5;
    const pos = arm.p[seg]!.map((coord, axis) => coord + offsetDir[axis]! * radial) as Vec3;
    if ([...prey, ...cup].some(held => Math.hypot(pos[0] - held.at[0], pos[1] - held.at[1], pos[2] - held.at[2]) < held.r * 1.45)) {
      continue;
    }
    const radius = Math.exp(-2.5 + 0.35 * gen.gauss());
    copies.push({ at: toWorld(pos), r: radius, turn: turnOf(i), kind: grainKind, stuff: gen.random() < metalShare ? darkStuff : paleStuff });
  }

  if (sick < 0.5) {
    for (let i = 0; i < 9; i++) {
      const arm = armCurves[i % armCurves.length]!;
      const seg = 2 + gen.integer(7);
      const pos = arm.p[seg]!.map(coord => coord + gen.gauss() * arm.r[seg]! * 0.15) as Vec3;
      copies.push({
        at: toWorld(pos),
        r: arm.r[seg]! * (0.25 + 0.25 * gen.random()),
        turn: IDENTITY_TURN,
        kind: grainKind,
        stuff: vacuoleStuff,
      });
    }
  }

  shells.forEach(([shellKind, shellStuff], idx) => {
    const held = prey[idx];
    if (held) {
      copies.push(
        { at: toWorld(held.at), r: held.r * 1.17, turn: IDENTITY_TURN, kind: grainKind, stuff: vacuoleStuff },
        { at: toWorld(held.at), r: held.r * 0.98, turn: turnOf(shellKind + 3), kind: shellKind, stuff: shellStuff },
      );
    }
  });

  return { copies, kinds, stuffs };
}
