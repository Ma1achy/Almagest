import { failed, succeeded, type Result } from '../../../../core/result';
import { PcgGenerator } from '../random';
import { BASE_HUNTER, placed, type Copy, type Stuff, type Turn } from './hunter';
import { crossVec, dotVec, shellFbm, turnOf, unitVec } from './ico';
import { SICK, type MeshRoomId, type RoomFault, type RoomId } from './room-views';
import {
  SHELL_DESIGNS,
  broken,
  dividing,
  flake,
  relative,
  whole,
  type Mesh,
  type ShellRecord,
  type Vec3,
} from './shell';

export const LEAF = 0;
export const FLESH = 1;
export const SKIN = 2;
export const DROP = 3;

const makeStuff = (overrides: Partial<Stuff> = {}): Stuff => ({
  type: LEAF,
  R0: 0.035,
  rough: 0.42,
  vary: 0.10,
  through: 0,
  ior: 1.36,
  sig: 0,
  g: 0.6,
  alb: [1, 1, 1],
  abs: [0, 0, 0],
  bump: 0,
  bumpk: 1,
  ...overrides,
});

export interface Glow {
  readonly at: Vec3;
  readonly r: number;
  readonly rgb: Vec3;
}

export interface Room {
  readonly kinds: Mesh[];
  readonly copies: Copy[];
  readonly stuffs: Stuff[];
  readonly glows: Glow[];
  readonly deep: number;
}

export function face(direction: Vec3, rollRad = 0): Turn {
  const xAxis = unitVec(direction);
  const yBase = unitVec(crossVec([0.12, 0.31, 1], xAxis));
  const zBase = crossVec(xAxis, yBase);
  const cosR = Math.cos(rollRad);
  const sinR = Math.sin(rollRad);
  return [
    xAxis,
    yBase.map((val, idx) => cosR * val + sinR * zBase[idx]!) as Vec3,
    yBase.map((val, idx) => cosR * zBase[idx]! - sinR * val) as Vec3,
  ];
}

const IDENTITY_TURN: Turn = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

const placeCopy = (at: Vec3, radius: number, turn: Turn | null, kind: number, stuff: number): Copy => ({
  at,
  r: radius,
  turn: turn ?? IDENTITY_TURN,
  kind,
  stuff,
});

function scatterCrowd(
  gen: PcgGenerator,
  count: number,
  low: Vec3,
  high: Vec3,
  kindIndices: readonly number[],
  stuffIndex: number,
  keepClear: readonly (readonly [Vec3, number])[] = [],
  options: { readonly gap?: number; readonly wild?: number; readonly clump?: number } = {},
): Copy[] {
  const { gap = 2.25, wild = 0.5, clump = 0 } = options;
  const centers: Vec3[] = keepClear.map(item => item[0]);
  const radii: number[] = keepClear.map(item => item[1]);
  const placedCopies: Copy[] = [];
  for (let attempt = 0; placedCopies.length < count && attempt < 400 * count; attempt++) {
    const pos = [0, 1, 2].map(axis => low[axis]! + (high[axis]! - low[axis]!) * gen.random()) as Vec3;
    const radius = Math.min(1.06, Math.max(0.72, Math.exp(-0.08 + 0.10 * gen.gauss())));
    if (clump && shellFbm(pos[0] / clump, pos[1] / clump, pos[2] / clump, 1, 5, 3) < 0.35 + 0.25 * gen.gauss()) continue;
    const overlaps = centers.some((other, idx) => {
      const minSep = radii[idx]! + radius + gap - 2;
      const dx = other[0] - pos[0];
      const dy = other[1] - pos[1];
      const dz = other[2] - pos[2];
      return dx * dx + dy * dy + dz * dz < minSep * minSep;
    });
    if (overlaps) continue;
    centers.push(pos);
    radii.push(radius);
    const kind = kindIndices[gen.integer(kindIndices.length)]!;
    const aim = unitVec([wild * gen.gauss(), wild * gen.gauss(), -1 + wild * gen.gauss()]);
    placedCopies.push(placeCopy(pos, radius, face(aim, 6.3 * gen.random()), kind, stuffIndex));
  }
  return placedCopies;
}

// source: Balmer H-alpha : H-beta : H-gamma optically-thin recombination ratios 2.86 : 1 : 0.47 mapped to linear display RGB.
const BALMER_KNOT_RGB: Vec3 = [1, 0.16, 0.52];

export function core(
  center: Vec3,
  radius = 1,
  collapseProgress = 0.45,
  seed = 3,
  power = 0.16,
  samplesPerLoop = 420,
): Glow[] {
  const glows: Glow[] = [];
  const tinted = (gain: number): Vec3 => [BALMER_KNOT_RGB[0] * gain, BALMER_KNOT_RGB[1] * gain, BALMER_KNOT_RGB[2] * gain];
  for (let loop = 0; loop < 3; loop++) {
    const [windA, windB] = loop ? [3, 2 + loop] : [2, 3];
    const loopR = 0.60 * (1 - 0.45 * collapseProgress) * (1 - 0.14 * loop);
    const rot = turnOf(seed + loop);
    for (let i = 0; i < samplesPerLoop; i++) {
      const angle = 2 * Math.PI * i / samplesPerLoop;
      const torusPt: Vec3 = [
        Math.cos(windA * angle) * (1 + 0.38 * Math.cos(windB * angle)) * loopR,
        Math.sin(windA * angle) * (1 + 0.38 * Math.cos(windB * angle)) * loopR,
        0.5 * Math.sin(windB * angle) * loopR,
      ];
      const noiseArg: Vec3 = [torusPt[0] * 3 + loop, torusPt[1] * 3 + loop, torusPt[2] * 3 + loop];
      const frayed = torusPt.map(
        (coord, axis) => coord + (0.06 + 0.55 * collapseProgress) * loopR * shellFbm(noiseArg[0], noiseArg[1], noiseArg[2], 1, 60 + axis + 5 * loop, 3),
      );
      const worldLocal = [0, 1, 2].map(
        axis => frayed[0]! * rot[0][axis]! + frayed[1]! * rot[1][axis]! + frayed[2]! * rot[2][axis]!,
      ) as Vec3;
      const brightness =
        Math.exp(0.9 * shellFbm(worldLocal[0] * 2.2, worldLocal[1] * 2.2, worldLocal[2] * 2.2, 1, 80 + loop, 3)) *
        Math.exp(-2.2 * collapseProgress * Math.max(shellFbm(worldLocal[0], worldLocal[1], worldLocal[2], 1.6, 90 + loop, 2), -0.3));
      const blobR = 0.011 * (1 + 1.2 * collapseProgress) * Math.exp(0.3 * shellFbm(worldLocal[0], worldLocal[1], worldLocal[2], 4, 95, 2));
      glows.push({
        at: [center[0] + worldLocal[0] * radius, center[1] + worldLocal[1] * radius, center[2] + worldLocal[2] * radius],
        r: blobR * radius,
        rgb: tinted(power * brightness / (blobR / 0.011)),
      });
    }
  }
  return [...glows, { at: center, r: 0.30 * radius, rgb: tinted(power * 0.035) }];
}

export const FINE = 7;
export const PLAIN = 6;

export interface RoomShellPalette {
  readonly adult: ShellRecord;
  readonly young: ShellRecord;
}

const DEFAULT_PALETTE: RoomShellPalette = {
  adult: SHELL_DESIGNS.astrophage,
  young: SHELL_DESIGNS.young,
};

export function room(
  id: MeshRoomId,
  fineLevel = FINE,
  plainLevel = PLAIN,
  hunterGridScale = 1,
  palette: RoomShellPalette = DEFAULT_PALETTE,
): Room {
  const kinds: Mesh[] = [];
  const stuffs: Stuff[] = [];
  const addKind = (mesh: Mesh): number => kinds.push(mesh) - 1;
  const addStuff = (overrides: Partial<Stuff>): number => stuffs.push(makeStuff(overrides)) - 1;
  const addVariants = (count = 5): number[] =>
    Array.from({ length: count }, (_, idx) => addKind(whole(relative(palette.adult, 100 + idx), plainLevel)));

  if (id === 'portrait') {
    const gen = new PcgGenerator(5);
    const hero = addKind(whole(palette.adult, fineLevel));
    const others = addVariants();
    const mat = addStuff({ rough: 0.20, vary: 0.07, bump: 0.012, bumpk: 26 });
    const copies = [
      placeCopy([0, 0, 0], 1, face([0.62, -0.70, 0.16], 0.4), hero, mat),
      ...scatterCrowd(gen, 46, [-13, 3, -5], [13, 34, 9], others, mat, [[[0, 0, 0], 2.2]]),
      placeCopy([-3, -3.4, -1.3], 0.95, face([0, 0, -1]), others[1]!, mat),
      placeCopy([3.55, 0.9, 1.15], 0.9, face([-0.4, -0.6, -0.7], 1), others[2]!, mat),
    ];
    return { kinds, stuffs, copies, glows: [], deep: 6 };
  }

  if (id === 'four') {
    const mat = addStuff({ rough: 0.20, vary: 0.07, bump: 0.012, bumpk: 26 });
    const shellKinds = [addKind(whole(palette.adult, fineLevel)), ...addVariants(3)];
    return {
      kinds,
      stuffs,
      copies: [
        placeCopy([-0.55, 0, 0.35], 1, face([0.35, -1, 0.1], 0.4), shellKinds[0]!, mat),
        placeCopy([1.45, 0.7, -0.75], 0.95, face([-0.75, -0.35, 0.55], 1), shellKinds[1]!, mat),
        placeCopy([0.95, 1.6, 1.75], 0.9, face([0.3, 1, 0.3], 1), shellKinds[2]!, mat),
        placeCopy([-1.7, 1.3, -1.45], 0.9, face([-1, -0.5, -0.6], 2), shellKinds[3]!, mat),
      ],
      glows: [],
      deep: 6,
    };
  }

  if (id === 'two') {
    const gen = new PcgGenerator(8);
    const mat = addStuff({ rough: 0.20, vary: 0.07, bump: 0.010, bumpk: 26 });
    const dividingKind = addKind(dividing(palette.young, fineLevel));
    const others = addVariants();
    return {
      kinds,
      stuffs,
      copies: [
        placeCopy([0, 0, 0], 1.25, face([0.93, -0.30, 0.24], 0.3), dividingKind, mat),
        ...scatterCrowd(gen, 40, [-14, 3, -5], [14, 34, 9], others, mat, [[[0, 0, 0], 3]]),
        placeCopy([-4.6, 1.2, 1.6], 0.95, face([0.5, -0.7, -0.7]), others[3]!, mat),
      ],
      glows: [],
      deep: 6,
    };
  }

  if (id === 'burst') {
    const gen = new PcgGenerator(6);
    const mat = addStuff({ rough: 0.20, vary: 0.07, bump: 0.012, bumpk: 26 });
    const thinLeaf = addStuff({ rough: 0.22, vary: 0.08, through: 0.38, bump: 0.02, bumpk: 18 });
    const burstKind = addKind(broken(palette.adult, fineLevel, 5, 1.15, [0.42, -1, 0.62]));
    const others = addVariants();
    const flakes = Array.from({ length: 7 }, (_, idx) => addKind(flake(idx, plainLevel)));
    const sightLine = unitVec([0.35, -8.4, 0.9]);
    const copies = [
      placeCopy([0, 0, 0], 1.25, null, burstKind, thinLeaf),
      ...scatterCrowd(gen, 34, [-14, 5, -5], [14, 34, 9], others, mat, [[[0, 0, 0], 3]]),
    ];
    for (let i = 0; i < 26; i++) {
      const dir = unitVec([0.55 + 0.5 * gen.gauss(), -0.55 + 0.5 * gen.gauss(), 0.75 + 0.5 * gen.gauss()]);
      const dist = 1.9 + 2.6 * gen.random() ** 0.8;
      const pos = dir.map(c => c * dist) as Vec3;
      const offAxis = crossVec(pos, sightLine);
      if (dotVec(offAxis, offAxis) < 1.5 ** 2 && dir[1] < 0) continue;
      copies.push(placeCopy(pos, 0.35 + 0.5 * gen.random(), turnOf(i + 40), flakes[i % 7]!, thinLeaf));
    }
    return { kinds, stuffs, copies, glows: core([0, 0, 0], 1.25), deep: 7 };
  }

  if (id === 'feeding') {
    const gen = new PcgGenerator(3);
    const mat = addStuff({ rough: 0.20, vary: 0.07, bump: 0.012, bumpk: 26 });
    const shellKinds = [addKind(whole(palette.adult, fineLevel)), ...addVariants()];
    const eatenMat = addStuff({ rough: 0.25, vary: 0.08, through: 0.5 });
    const tornShells = [0, 1].map(idx =>
      addKind(broken(relative(palette.adult, 5 + idx), Math.min(7, fineLevel), 2 - idx, 1.25 + 0.3 * idx, [-0.4 + idx, -1, 0.4])),
    );
    const cup = { at: [4.9, -1.5, 1] as Vec3, r: 1, close: 0.66 };
    const hunterPlaced = placed(BASE_HUNTER, [0, 0, 0], IDENTITY_TURN, {
      prey: [{ at: [-1.5, -1, 0.35], r: 0.95 }, { at: [0.55, -0.75, -1.25], r: 0.9 }],
      cup: [cup],
      n: Math.round(190 * hunterGridScale),
      shells: tornShells.map(k => [k, eatenMat] as const),
      kinds: kinds.length,
      stuffs: stuffs.length,
    });
    kinds.push(...hunterPlaced.kinds);
    hunterPlaced.stuffs.forEach(addStuff);
    const copies = [
      ...hunterPlaced.copies,
      placeCopy(cup.at, 1, face([0.4, -0.75, 0.5], 0.6), shellKinds[0]!, mat),
      ...scatterCrowd(gen, 34, [-17, 4, -26], [19, 34, -5], shellKinds.slice(1), mat),
      placeCopy([8.4, -0.6, 3], 0.98, face([0.6, 0.2, 0.8], 1), shellKinds[2]!, mat),
      placeCopy([10.2, 1.2, -3.7], 0.9, face([0.6, -0.8, 0.1], 2), shellKinds[3]!, mat),
      placeCopy([-7.2, -2.5, 3.6], 0.95, face([0.2, -0.8, 0.5], 2), shellKinds[4]!, mat),
    ];
    return { kinds, stuffs, copies, glows: [], deep: 24 };
  }

  if (id === 'nitrogen-2' || id === 'nitrogen-60' || id === 'nitrogen-390') {
    const gen = new PcgGenerator(3);
    const mat = addStuff({ rough: 0.20, vary: 0.07, bump: 0.012, bumpk: 26 });
    const shellKinds = addVariants();
    const hunterPlaced = placed({ ...BASE_HUNTER, grains: 160 }, [0, 0, 0], IDENTITY_TURN, {
      sick: SICK[id],
      n: Math.round(130 * hunterGridScale),
      kinds: kinds.length,
      stuffs: stuffs.length,
    });
    kinds.push(...hunterPlaced.kinds);
    hunterPlaced.stuffs.forEach(addStuff);
    return {
      kinds,
      stuffs,
      copies: [...hunterPlaced.copies, ...scatterCrowd(gen, 26, [-15, 4, -26], [15, 34, -5], shellKinds, mat)],
      glows: [],
      deep: 24,
    };
  }

  const gen = new PcgGenerator(4);
  const shellKinds = addVariants(6);
  const dividingKind = addKind(dividing(palette.young, plainLevel));
  const mat = addStuff({ rough: 0.21, vary: 0.08 });
  return {
    kinds,
    stuffs,
    copies: scatterCrowd(gen, 4200, [-60, 1.5, -13], [60, 130, 19], [...shellKinds, dividingKind], mat, [[[0, -4, 0], 5.5]], {
      gap: 2.3,
      wild: 0.6,
      clump: 13,
    }),
    glows: [],
    deep: 6,
  };
}

export function tryRoom(
  id: RoomId,
  fineLevel = FINE,
  plainLevel = PLAIN,
  hunterGridScale = 1,
): Result<Room, RoomFault> {
  if (id === 'swarm') return failed({ kind: 'marched-swarm-has-no-cell-mesh', room: 'swarm' });
  return succeeded(room(id, fineLevel, plainLevel, hunterGridScale));
}
