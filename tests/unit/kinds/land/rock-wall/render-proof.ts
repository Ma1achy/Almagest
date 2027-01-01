import { clamp, dot, unit } from '../../../../../src/core/math/vec';
import { bit, fractalNoise2D, fractalNoise3D, hash, mix, noise2D, noise3D, sat, smooth } from '../../../../../src/makers/land/terrain/patterns/lib.ts';
import type { RockFaceRecord } from '../../../../../src/makers/land/terrain/rock-look/records';
import { screeApronAt } from '../../../../../src/makers/land/terrain/rock-look/scree';
import {
  evalRockBoulders,
  evalRockSolid,
  normalRockSolid,
  packRockSolidRecord,
  rockNoise2,
  rockNoise3,
  type RockSolidEval,
} from '../../../../../src/makers/land/terrain/rock-look/solid';
import { plane } from '../../../makers/land/terrain/rock-look/plane';
import { rockWeatheringAt } from '../../../../../src/makers/land/terrain/rock-look/weathering';

export interface RenderImage {
  readonly width: number;
  readonly height: number;
  readonly rgb: Uint8Array;
}

export interface ReliefMetrics {
  readonly meanLuma: number;
  readonly stdLuma: number;
  readonly contrast2: number;
  readonly contrast8: number;
  readonly contrast32: number;
  readonly overhangShare: number;
  readonly shadowShare: number;
  readonly screeShare: number;
}

export type ProofSceneKind = 'causeway' | 'granite' | 'sandstone' | 'mountain' | 'sea-cliff';

export interface SceneCamera {
  readonly eye: readonly [number, number, number];
  readonly look: readonly [number, number, number];
  readonly fovDeg: number;
  readonly sunDir: readonly [number, number, number];
  readonly exposure?: number;
}

export interface ProofScene {
  readonly kind: ProofSceneKind;
  readonly record: RockFaceRecord;
  readonly packed: readonly number[];
  readonly hasWater: boolean;
  readonly waterLevelM: number;
  readonly hasSnow: boolean;
  readonly hasTurf: boolean;
  readonly maxRayM: number;
  readonly maxZ: number;
  readonly solidReachM: number;
  readonly boulderSizes: readonly [number, number, number];
  readonly boulderWorn: number;
  readonly boulderRough: number;
  readonly outline: (x: number, y: number, z: number) => number;
  readonly outlineAndGrad?: (x: number, y: number, z: number, eps: number) => { d: number; grad: [number, number, number] };
  readonly ground: (x: number, y: number) => number;
  readonly snowDepth: (x: number, y: number) => number;
  readonly boulderCover: (x: number, y: number) => [number, number, number];
  readonly roof: (x: number, y: number) => number;
}

// source: legacy crags/src/crag.rs TONES linear sRGB rock reflectances
const PALETTES: Readonly<Record<string, {
  skin: readonly [number, number, number];
  soft: readonly [number, number, number];
  fresh: readonly [number, number, number];
  ochre: readonly [number, number, number];
  dark: readonly [number, number, number];
  lichen: readonly [number, number, number];
  soil: readonly [number, number, number];
}>> = {
  limestone: { skin: [0.245, 0.236, 0.216], soft: [0.205, 0.185, 0.150], fresh: [0.44, 0.395, 0.325], ochre: [0.38, 0.255, 0.135], dark: [0.048, 0.048, 0.046], lichen: [0.29, 0.30, 0.25], soil: [0.20, 0.180, 0.145] },
  beddedLimestone: { skin: [0.315, 0.300, 0.272], soft: [0.245, 0.222, 0.185], fresh: [0.50, 0.455, 0.385], ochre: [0.42, 0.285, 0.155], dark: [0.058, 0.058, 0.055], lichen: [0.31, 0.32, 0.26], soil: [0.24, 0.215, 0.175] },
  chalk: { skin: [0.60, 0.585, 0.535], soft: [0.47, 0.445, 0.390], fresh: [0.76, 0.75, 0.71], ochre: [0.48, 0.38, 0.24], dark: [0.085, 0.085, 0.080], lichen: [0.36, 0.37, 0.22], soil: [0.28, 0.26, 0.22] },
  basalt: { skin: [0.068, 0.066, 0.062], soft: [0.052, 0.050, 0.046], fresh: [0.105, 0.101, 0.095], ochre: [0.16, 0.105, 0.058], dark: [0.020, 0.020, 0.019], lichen: [0.22, 0.23, 0.18], soil: [0.062, 0.060, 0.056] },
  sandstone: { skin: [0.34, 0.185, 0.102], soft: [0.225, 0.112, 0.062], fresh: [0.47, 0.275, 0.152], ochre: [0.40, 0.200, 0.088], dark: [0.044, 0.036, 0.032], lichen: [0.28, 0.27, 0.19], soil: [0.28, 0.155, 0.088] },
  schist: { skin: [0.185, 0.178, 0.164], soft: [0.135, 0.128, 0.116], fresh: [0.31, 0.295, 0.258], ochre: [0.26, 0.165, 0.085], dark: [0.038, 0.039, 0.036], lichen: [0.24, 0.26, 0.16], soil: [0.16, 0.152, 0.130] },
  granite: { skin: [0.335, 0.308, 0.268], soft: [0.270, 0.246, 0.210], fresh: [0.485, 0.448, 0.392], ochre: [0.36, 0.245, 0.140], dark: [0.052, 0.050, 0.046], lichen: [0.28, 0.295, 0.235], soil: [0.185, 0.132, 0.082] },
};

function mixRgb(a: readonly [number, number, number], b: readonly [number, number, number], t: number): [number, number, number] {
  const k = clamp(t, 0, 1);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

// source: legacy photo-real/gpu/parts.wgsl film() camera curve
function filmicByte(linear: number): number {
  const w = 6.0;
  const k = 0.85;
  const y = Math.max(linear - 0.002, 0);
  const t = 0.18 * (Math.max(y, 1e-7) / 0.18) ** 1.18;
  const mapped = clamp((t * (1 + t / (w * w)) / (k + t)) * ((k + 0.18) / (1 + 0.18 / (w * w))), 0, 1);
  const srgb = mapped <= 0.0031308 ? 12.92 * mapped : 1.055 * (mapped ** (1 / 2.4)) - 0.055;
  return Math.round(clamp(srgb, 0, 1) * 255);
}

// source: legacy rock-look/gpu/light.wgsl shape() EON directional matte factor
function eonShape(rough: number, n: readonly [number, number, number], l: readonly [number, number, number], v: readonly [number, number, number]): number {
  const a = Math.max(dot(n as [number, number, number], l as [number, number, number]), 0);
  const b = Math.max(dot(n as [number, number, number], v as [number, number, number]), 0);
  const s = dot(l as [number, number, number], v as [number, number, number]) - a * b;
  const q = s > 0 ? s / Math.max(Math.max(a, b), 1e-3) : s;
  return Math.max(1 + rough * q, 0) / (1 + 0.0724882 * rough);
}

function skyColor(dir: readonly [number, number, number], sun: readonly [number, number, number]): [number, number, number] {
  const up = clamp(dir[2], 0, 1);
  const horiz = (1 - up) ** 2.2;
  const mu = clamp(dot(dir as [number, number, number], sun as [number, number, number]), -1, 1);
  const sunGlow = Math.exp(-3.2 * Math.max(0, 1 - mu)) * (0.35 + 0.65 * horiz);
  const zenith: [number, number, number] = [0.13, 0.31, 0.70];
  const horizon: [number, number, number] = [0.72, 0.82, 0.88];
  let base = mixRgb(zenith, horizon, horiz);
  if (up > 0.04) {
    const u = dir[0] / (up + 0.22);
    const v = dir[1] / (up + 0.22);
    const wisp = smooth(0.32, 0.82, rockNoise2(u * 0.55 + v * 1.4, v * 0.35 - u * 0.2, 941) + 0.45 * rockNoise2(u * 1.5 + v * 3.8, v * 0.9, 942));
    const cirrus = wisp * smooth(0.04, 0.18, up) * smooth(0.75, 0.22, up) * 0.22;
    base = mixRgb(base, [0.95, 0.97, 1.0], cirrus);
  }
  return [base[0] + sunGlow * 1.18, base[1] + sunGlow * 1.00, base[2] + sunGlow * 0.72];
}

function smax(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + 0.25 * h * h * k;
}

// source: legacy rock-look/scenes.ts and legacy crags/src/relief.rs landform outlines
export function buildProofScene(kind: ProofSceneKind, record: RockFaceRecord): ProofScene {
  const sd = record.seed;
  if (kind === 'causeway') {
    const isFarCliff = record.wallHeightM > 18;
    const packed = packRockSolidRecord(record);
    if (isFarCliff) {
      const cliffEdge = (x: number, y: number) => y - 16 - 4.5 * noise2D(x / 22, 1.3, sd + 11) - 1.6 * noise2D(x / 6.5, 2.7, sd + 12);
      const topH = (x: number, y: number) => 28 + 3.2 * noise2D(x / 36, y / 36, sd + 13) + 1.1 * noise2D(x / 11, y / 11, sd + 14);
      const plateauH = (x: number, y: number) => {
        const d = cliffEdge(x, y);
        return -1.2 + (topH(x, y) + 1.2) * smooth(-3.5, 4.5, d) + 0.6 * noise2D(x / 8, y / 8, sd + 15);
      };
      return {
        kind,
        record,
        packed,
        hasWater: true,
        waterLevelM: 0.0,
        hasSnow: false,
        hasTurf: false,
        maxRayM: 420,
        maxZ: 42,
        solidReachM: 4.5,
        boulderSizes: [1.4, 0.65, 0.3],
        boulderWorn: 0.05,
        boulderRough: 0.015,
        outline: (x, y, z) => (z - plateauH(x, y)) * 0.42,
        ground: (x, y) => plateauH(x, y) - 2.6,
        snowDepth: () => 0,
        boulderCover: (x, y) => {
          const d = cliffEdge(x, y);
          const nearFoot = smooth(4, -2, d) * smooth(-14, -4, d);
          return [0.16 * nearFoot, 0.25 * nearFoot, 0.35 * nearFoot];
        },
        roof: (x, y) => topH(x, y) + 2,
      };
    }
    const colTop = (x: number, y: number) =>
      1.7 + 0.9 * noise2D(x / 8, y / 8, 372) + 0.45 * noise2D(x / 2.3, y / 2.3, 373) - 0.10 * (y - 4)
      + 8.2 * smooth(-5.5, -17.5, x + 2.8 * noise2D(y / 6, 1, 374))
      + 2.3 * smooth(0.3, -0.3, x + 4.4 + 0.7 * noise2D(y / 2.6, 4, 375)) * smooth(-1, 2, y);
    return {
      kind,
      record,
      packed,
      hasWater: true,
      waterLevelM: 0.35,
      hasSnow: false,
      hasTurf: false,
      maxRayM: 120,
      maxZ: 12,
      solidReachM: 2.5,
      boulderSizes: [0.6, 0.3, 0.15],
      boulderWorn: 0.04,
      boulderRough: 0.01,
      outline: (x, y, z) => {
        const h = colTop(x, y);
        const e = 0.25;
        const gx = (colTop(x + e, y) - colTop(x - e, y)) / (2 * e);
        const gy = (colTop(x, y + e) - colTop(x, y - e)) / (2 * e);
        return (z - h) / Math.hypot(gx, gy, 1);
      },
      outlineAndGrad: (x, y, z, eps) => {
        const h = colTop(x, y);
        const e = Math.max(0.25, Math.min(1.5, eps));
        const gx = (colTop(x + e, y) - colTop(x - e, y)) / (2 * e);
        const gy = (colTop(x, y + e) - colTop(x, y - e)) / (2 * e);
        const inv = 1 / Math.hypot(gx, gy, 1);
        return { d: (z - h) * inv, grad: [-gx * inv, -gy * inv, inv] };
      },
      ground: (x, y) => Math.min(8, colTop(x, y)) - 3.5,
      snowDepth: () => 0,
      boulderCover: () => [0, 0, 0],
      roof: (x, y) => Math.min(10, colTop(x, y)) + 0.9,
    };
  }

  if (kind === 'granite') {
    const packed = packRockSolidRecord(record);
    const gFront = (x: number, z: number) =>
      9 + 1.5 * noise2D(x / 8.5, 2, 511) + 0.45 * noise2D(x / 4.2, 5, 512) + 0.13 * z + 0.35 * noise2D(x / 6.5, z / 5.5, 513);
    const gTop = (x: number, y: number) =>
      13.5 + 2.2 * noise2D(x / 7, y / 9, 514) + 0.6 * noise2D(x / 3.5, y / 3.5, 515);
    const gFloor = (x: number, y: number) =>
      0.20 * fractalNoise2D(x, y, 7, 0.95, 0.05, 516, 5) + 0.9 * smooth(1, 10, y) + 0.02 * y;
    return {
      kind,
      record,
      packed,
      hasWater: false,
      waterLevelM: -1e6,
      hasSnow: false,
      hasTurf: true,
      maxRayM: 160,
      maxZ: 20,
      solidReachM: 6.5,
      boulderSizes: [1.5, 0.7, 0.32],
      boulderWorn: 0.06,
      boulderRough: 0.02,
      outline: (x, y, z) => smax((gFront(x, z) - y) * 0.97, z - gTop(x, y), 1.4),
      ground: gFloor,
      snowDepth: () => 0,
      boulderCover: (x, y) => {
        const s = smooth(2.5, 7.5, y + 1.2 * noise2D(x / 4, y / 4, 517));
        return [0.18 * s + 0.02, 0.28 * s + 0.02, 0.35 * s + 0.02];
      },
      roof: (_x, y) => (y > 4.5 ? 18.5 : -1e9),
    };
  }

  if (kind === 'sandstone') {
    const packed = packRockSolidRecord(record);
    const tall = record.wallHeightM > 40;
    const wallH = tall ? 135 : 14;
    const sFront = (x: number, z: number) => {
      if (!tall) {
        return 10 + 2.6 * noise2D(x / 9, 1, 541) + 0.7 * noise2D(x / 3, 4, 542) + 0.22 * z;
      }
      const gullyWave = Math.sin(x / 34 + 0.6 * noise2D(x / 85, 1.2, sd + 541));
      const gullyIndent = 18 * smooth(0.35, 1.0, gullyWave) * smooth(0, 120, z + 15);
      return 38 + 14 * noise2D(x / 48, 1.4, sd + 542) + 5.5 * noise2D(x / 16, z / 32, sd + 543) + gullyIndent + 0.26 * z;
    };
    const sTop = (x: number, y: number) => wallH + (tall ? 14 : 2.2) * noise2D(x / (tall ? 65 : 12), y / (tall ? 65 : 12), sd + 544);
    const sFloor = (x: number, y: number) => {
      const f0 = sFront(x, 0);
      const away = Math.max(0, f0 - y);
      const apron = screeApronAt(record, x, away, 0.2);
      const scaleH = tall ? Math.min(apron.heightM, 34) : Math.min(apron.heightM, 2.5);
      return 0.35 * fractalNoise2D(x, y, tall ? 18 : 9, 0.9, 0.1, sd + 545, 5) + scaleH;
    };
    return {
      kind,
      record,
      packed,
      hasWater: false,
      waterLevelM: -1e6,
      hasSnow: false,
      hasTurf: false,
      maxRayM: tall ? 750 : 120,
      maxZ: tall ? 165 : 22,
      solidReachM: tall ? 18 : 6.5,
      boulderSizes: tall ? [2.2, 1.0, 0.45] : [1.1, 0.5, 0.24],
      boulderWorn: 0.05,
      boulderRough: 0.015,
      outline: (x, y, z) => smax((sFront(x, z) - y) * 0.92, z - sTop(x, y), tall ? 6.0 : 1.4),
      ground: sFloor,
      snowDepth: () => 0,
      boulderCover: (x, y) => {
        const d = Math.max(0, sFront(x, 0) - y);
        const down = sat(d / (tall ? 48 : 9));
        const on = smooth(tall ? 65 : 12, tall ? 12 : 1, d);
        return [on * (0.04 + 0.26 * down * down), on * (0.12 + 0.32 * down), on * (0.34 - 0.08 * down)];
      },
      roof: (_x, y) => (y > (tall ? 8 : 4.5) ? wallH + 20 : -1e9),
    };
  }

  if (kind === 'sea-cliff') {
    const packed = packRockSolidRecord(record);
    const chalkEdge = (x: number, y: number) =>
      -x - 34 + 0.10 * (y - 60) + 17 * noise2D(y / 95, 1, 381) + 5 * noise2D(y / 31, x / 60, 382) + 1.6 * noise2D(y / 9, x / 20, 383);
    const stacks: readonly [number, number, number, number][] = [[44, 145, 11, 46], [70, 210, 8, 34]];
    const chalkTop = (x: number, y: number) => {
      const d = Math.max(0, chalkEdge(x, y));
      return 56 + 0.08 * Math.min(d, 220) + 1.8 * fractalNoise2D(x, y, 55, 0.9, 0.5, 384, 4);
    };
    const seaForms = (x: number, y: number, z: number): number => {
      let d = 1e9;
      for (const [ax, ay, rad, topH] of stacks) {
        const t = sat(z / topH);
        const cyl = Math.hypot(x - ax, (y - ay) * 0.85) - rad * (1.12 - 0.36 * t + 0.14 * Math.exp(-z / 2.5)) - 1.4 * noise3D(x / 9, y / 9, z / 24, 387);
        d = Math.min(d, Math.max(cyl, z - topH + 0.12 * (x - ax)));
      }
      return d;
    };
    const beachH = (x: number, y: number) => {
      const d = chalkEdge(x, y) - 7;
      if (d > 0) return chalkTop(x, y);
      return -2.4 + 4.8 * smooth(-26, 0, d + 5 * noise2D(y / 14, x / 14, 385)) + 0.35 * fractalNoise2D(x, y, 9, 0.8, 0.2, 386, 4);
    };
    return {
      kind,
      record,
      packed,
      hasWater: true,
      waterLevelM: 0.0,
      hasSnow: false,
      hasTurf: true,
      maxRayM: 480,
      maxZ: 82,
      solidReachM: 16,
      boulderSizes: [1.4, 0.65, 0.28],
      boulderWorn: 0.10,
      boulderRough: 0.015,
      outline: (x, y, z) => {
        const notch = 1.15 * Math.exp(-(((z - 1.6) / 1.3) ** 2));
        const mainWall = Math.max(-0.92 * chalkEdge(x, y) + 0.06 * z + notch + 1.2 * noise3D(x / 13, y / 13, z / 20, 399), z - chalkTop(x, y));
        return Math.min(seaForms(x, y, z) + notch, mainWall);
      },
      ground: beachH,
      snowDepth: () => 0,
      boulderCover: (x, y) => {
        const d = chalkEdge(x, y);
        const shingle = smooth(2, -5, d) * smooth(-24, -8, d);
        return [0.14 * shingle, 0.28 * shingle, 0.42 * shingle];
      },
      roof: (x, y) => {
        let r = chalkEdge(x, y) > -14 ? chalkTop(x, y) + 4 : -1e9;
        for (const [ax, ay, rad, topH] of stacks) {
          if (Math.hypot(x - ax, y - ay) < 2 * rad + 8) r = Math.max(r, topH + 4);
        }
        return r;
      },
    };
  }

  // Mountain amphitheatre with tall fluted buttress towers, vertical couloirs, snow ledges, and smooth coalescing scree cones
  const packed = packRockSolidRecord(record);
  const massifH = (x: number, y: number): number => {
    const amphCurve = 0.00038 * (x - 15) * (x - 15);
    const wallDist = y - 185 + amphCurve + 28 * Math.sin(x / 210) + 18 * noise2D(x / 180, 1.1, sd + 601);
    const sideWall = x - 195 + 18 * noise2D(y / 110, 2.3, sd + 602) - 0.32 * y;
    const cirqueIn = smax(wallDist, sideWall * 1.1, 32);
    const valleyFloor = 0.85 * fractalNoise2D(x, y, 32, 0.85, 0.25, sd + 603, 5) + 0.010 * Math.max(0, y + 360);
    if (cirqueIn < -95) {
      return valleyFloor;
    }
    const baseRise = Math.max(0, cirqueIn) * 2.45;
    const towerProfile = 185 + 42 * noise2D(x / 165, y / 165, sd + 604) + 28 * noise2D(x / 56, y / 56, sd + 605)
      + 16 * Math.abs(noise2D(x / 26, y / 26, sd + 606));
    const rawH = Math.min(baseRise, towerProfile);
    // Deep vertical couloirs carving separate fluted limestone buttress towers along the cirque wall
    const c1 = 0.98 * x + 0.18 * y;
    const c2 = 0.92 * x - 0.39 * y;
    const g1 = Math.abs(noise2D(c1 / 46 + 0.14 * noise2D(x / 160, y / 160, sd + 607), y / 300, sd + 608));
    const g2 = Math.abs(noise2D(c2 / 26, y / 140, sd + 609));
    const couloir = (52 * smooth(0.24, 0.0, g1) + 22 * smooth(0.20, 0.0, g2)) * smooth(16, 85, rawH);
    const bench = 8.5 * Math.sin((rawH + 0.05 * x) / 22) * smooth(24, 80, rawH);
    const hRock = Math.max(valleyFloor, rawH - couloir + bench);
    // Smooth coalescing 32-deg scree cones fanning out cleanly below each couloir
    const away = Math.max(0, -cirqueIn + 22);
    const coneBoost = 1 + 0.50 * smooth(0.28, 0.0, g1);
    const talus = valleyFloor + Math.max(0, 44 * coneBoost - 0.62 * away) * smooth(105, 36, away);
    return smax(hRock, talus, 14);
  };

  const snowDepth = (x: number, y: number): number => {
    const h = massifH(x, y);
    const e = 8.0;
    const hx = (massifH(x + e, y) - massifH(x - e, y)) / (2 * e);
    const hy = (massifH(x, y + e) - massifH(x, y - e)) / (2 * e);
    const slope = Math.hypot(hx, hy);
    const hollow = 0.25 * (massifH(x + e, y) + massifH(x - e, y) + massifH(x, y + e) + massifH(x, y - e)) - h;
    const patch = noise2D(x / 46, y / 28, sd + 621) + 0.45 * noise2D(x / 16, y / 12, sd + 622);
    if (h < 14) {
      return smooth(0.24, 0.52, patch - 0.08 * slope + 0.12 * hollow) * 0.45;
    }
    const ledgeSnow = smooth(1.25, 0.60, slope) * smooth(-0.12, 0.35, patch + 0.16 * hollow + 0.22 * smooth(40, 210, h));
    const gullySnow = smooth(0.8, 4.5, hollow) * smooth(1.75, 0.90, slope) * smooth(-0.25, 0.25, patch);
    return Math.max(ledgeSnow, gullySnow) * 1.4;
  };

  return {
    kind,
    record,
    packed,
    hasWater: false,
    waterLevelM: -1e6,
    hasSnow: true,
    hasTurf: true,
    maxRayM: 1800,
    maxZ: 430,
    solidReachM: 36,
    boulderSizes: [2.2, 0.95, 0.40],
    boulderWorn: 0.03,
    boulderRough: 0.015,
    outline: (x, y, z) => {
      const h = massifH(x, y);
      const e = 3.0;
      const gx = (massifH(x + e, y) - massifH(x - e, y)) / (2 * e);
      const gy = (massifH(x, y + e) - massifH(x, y - e)) / (2 * e);
      return (z - h) / Math.hypot(gx, gy, 1);
    },
    ground: massifH,
    snowDepth,
    boulderCover: (x, y) => {
      const h = massifH(x, y);
      const nearEye = smooth(-280, -370, y);
      const atTalus = smooth(4, 18, h) * smooth(75, 25, h);
      const w = Math.max(nearEye * 0.85, atTalus * 0.45);
      return [0.16 * w, 0.28 * w, 0.38 * w];
    },
    roof: () => 450,
  };
}

function sceneOutlineGrad(scene: ProofScene, x: number, y: number, z: number, eps: number): { d: number; grad: [number, number, number] } {
  if (scene.outlineAndGrad) return scene.outlineAndGrad(x, y, z, eps);
  const d0 = scene.outline(x, y, z);
  if (d0 > 28 || d0 < -28) {
    return { d: d0, grad: [0, 0, 1] };
  }
  const dx = scene.outline(x + eps, y, z) - scene.outline(x - eps, y, z);
  const dy = scene.outline(x, y + eps, z) - scene.outline(x, y - eps, z);
  const dz = scene.outline(x, y, z + eps) - scene.outline(x, y, z - eps);
  const gl = Math.hypot(dx, dy, dz);
  return {
    d: d0,
    grad: gl > 1e-6 ? [dx / gl, dy / gl, dz / gl] : [0, 0, 1],
  };
}

interface TraceHit {
  readonly kind: 'sky' | 'rock' | 'floor' | 'boulder' | 'water';
  readonly t: number;
  readonly pos: [number, number, number];
  readonly solid: RockSolidEval | null;
  readonly stoneId: number;
  readonly stoneSize: number;
}

function evalSceneSolid(
  scene: ProofScene,
  x: number,
  y: number,
  z: number,
  pixelM: number,
  coarseOnly = false,
): { distM: number; safeM: number; kind: 'rock' | 'floor' | 'boulder'; solid: RockSolidEval | null; stoneId: number; stoneSize: number } {
  const gH = scene.ground(x, y);
  const dzFloor = z - gH;
  let gx = 0;
  let gy = 0;
  let slope = 0;
  let dFloor = dzFloor;
  if (scene.kind === 'mountain' ? dzFloor < 42 : dzFloor < 2.4) {
    const gEps = Math.max(0.25, Math.min(2.5, pixelM * 3));
    gx = (scene.ground(x + gEps, y) - scene.ground(x - gEps, y)) / (2 * gEps);
    gy = (scene.ground(x, y + gEps) - scene.ground(x, y - gEps)) / (2 * gEps);
    slope = Math.hypot(gx, gy);
    dFloor = dzFloor / Math.hypot(gx, gy, 1);
  } else {
    dFloor = dzFloor * 0.72;
  }

  let bestD = dFloor;
  let bestSafe = Math.max(Math.abs(dFloor) * 0.72, 0);
  let bestKind: 'rock' | 'floor' | 'boulder' = 'floor';
  let bestSolid: RockSolidEval | null = null;
  let bestStoneId = 0;
  let bestStoneSize = 0;

  const needSolid = scene.kind === 'causeway'
    || (scene.kind === 'mountain' ? slope > 0.62 && gH > 14 && dzFloor < 42 : z <= scene.roof(x, y) + 4);
  if (needSolid) {
    if (scene.kind === 'mountain') {
      const inv = 1 / Math.hypot(gx, gy, 1);
      const sEval = evalRockSolid([x, y, z], plane([x, y, z], dFloor, [-gx * inv, -gy * inv, inv]), pixelM, scene.packed);
      const rockOn = smooth(0.62, 1.05, slope);
      bestD = mix(dFloor, sEval.distanceM, rockOn);
      bestSafe = Math.min(bestSafe, mix(bestSafe, sEval.safeStepM, rockOn));
      if (rockOn > 0.25) {
        bestKind = 'rock';
        bestSolid = sEval;
      }
    } else {
      const d0 = scene.outline(x, y, z);
      if (d0 > scene.solidReachM) {
        const dFar = d0 - scene.solidReachM * 0.85;
        if (scene.kind === 'causeway' || dFar < bestD) {
          bestD = dFar;
          bestSafe = Math.min(bestSafe, dFar * 0.80);
        }
      } else {
        const oEps = scene.kind === 'causeway' ? Math.max(0.35, Math.min(2.5, pixelM * 4)) : Math.max(1.4, Math.min(4.5, pixelM * 6));
        const og = sceneOutlineGrad(scene, x, y, z, oEps);
        const sEval = evalRockSolid([x, y, z], plane([x, y, z], og.d, og.grad), pixelM, scene.packed);
        if (scene.kind === 'causeway') {
          bestD = sEval.distanceM;
          bestSafe = sEval.safeStepM;
          bestKind = 'rock';
          bestSolid = sEval;
        } else if (sEval.distanceM < bestD) {
          bestD = sEval.distanceM;
          bestSafe = Math.min(bestSafe, sEval.safeStepM);
          bestKind = 'rock';
          bestSolid = sEval;
        }
      }
    }
  }

  if (!coarseOnly && bestD > -0.05 && scene.boulderSizes[0] >= 2.8 * pixelM && dzFloor < 1.15 * scene.boulderSizes[0] && dzFloor > -0.65 * scene.boulderSizes[0]) {
    const covers = scene.boulderCover(x, y);
    if (covers[0] > 0.002 || covers[1] > 0.002 || covers[2] > 0.002) {
      const bEval = evalRockBoulders(
        [x, y, z],
        gH,
        [gx, gy],
        pixelM,
        scene.boulderSizes,
        covers,
        scene.boulderWorn,
        scene.boulderRough,
        scene.record.seed + 520,
      );
      if (bEval.distanceM < bestD) {
        bestD = bEval.distanceM;
        bestSafe = Math.min(bestSafe, bEval.safeStepM);
        bestKind = 'boulder';
        bestSolid = null;
        bestStoneId = bEval.stoneId;
        bestStoneSize = bEval.sizeM;
      }
    }
  }

  return { distM: bestD, safeM: bestSafe, kind: bestKind, solid: bestSolid, stoneId: bestStoneId, stoneSize: bestStoneSize };
}

function tracePrimary(
  scene: ProofScene,
  eye: readonly [number, number, number],
  ray: readonly [number, number, number],
  tanHalf: number,
  heightPx: number,
  tStart = 0.05,
): TraceHit {
  let t = Math.max(0.05, tStart);
  let tPrev = t;
  const maxT = scene.maxRayM;
  const waterT = scene.hasWater && ray[2] < -1e-5 && eye[2] > scene.waterLevelM
    ? (scene.waterLevelM - eye[2]) / ray[2]
    : 1e9;

  for (let step = 0; step < 160 && t < maxT; step++) {
    if (t >= waterT) {
      return {
        kind: 'water',
        t: waterT,
        pos: [eye[0] + ray[0] * waterT, eye[1] + ray[1] * waterT, scene.waterLevelM],
        solid: null,
        stoneId: 0,
        stoneSize: 0,
      };
    }
    const px = eye[0] + ray[0] * t;
    const py = eye[1] + ray[1] * t;
    const pz = eye[2] + ray[2] * t;
    if (pz > scene.maxZ && ray[2] >= 0) {
      return { kind: 'sky', t: maxT, pos: [0, 0, 0], solid: null, stoneId: 0, stoneSize: 0 };
    }
    const pixelM = Math.max(0.001, (2 * t * tanHalf) / heightPx);
    const ev = evalSceneSolid(scene, px, py, pz, pixelM);
    if (step === 0 && t > 0.051 && ev.distM < 0) {
      t = 0.05;
      tPrev = 0.05;
      continue;
    }
    const epsHit = Math.max(0.0015, pixelM * 0.45);
    if (ev.distM < epsHit) {
      let tHit = t;
      let hitEv = ev;
      if (ev.distM < 0 && t > tPrev + 1e-5) {
        let lo = tPrev;
        let hi = t;
        for (let b = 0; b < 4; b++) {
          const mid = 0.5 * (lo + hi);
          const mEv = evalSceneSolid(scene, eye[0] + ray[0] * mid, eye[1] + ray[1] * mid, eye[2] + ray[2] * mid, pixelM);
          if (mEv.distM < 0) {
            hi = mid;
            hitEv = mEv;
          } else {
            lo = mid;
          }
        }
        tHit = hi;
      }
      return {
        kind: hitEv.kind,
        t: tHit,
        pos: [eye[0] + ray[0] * tHit, eye[1] + ray[1] * tHit, eye[2] + ray[2] * tHit],
        solid: hitEv.solid,
        stoneId: hitEv.stoneId,
        stoneSize: hitEv.stoneSize,
      };
    }
    tPrev = t;
    t += Math.max(pixelM * 0.48, Math.min(ev.safeM, Math.max(18, t * 0.22)));
  }

  if (waterT < maxT) {
    return {
      kind: 'water',
      t: waterT,
      pos: [eye[0] + ray[0] * waterT, eye[1] + ray[1] * waterT, scene.waterLevelM],
      solid: null,
      stoneId: 0,
      stoneSize: 0,
    };
  }
  return { kind: 'sky', t: maxT, pos: [0, 0, 0], solid: null, stoneId: 0, stoneSize: 0 };
}

function traceSunShadow(
  scene: ProofScene,
  origin: readonly [number, number, number],
  sun: readonly [number, number, number],
  pixelM: number,
  maxDistM: number,
): number {
  let t = Math.max(0.045, pixelM * 4.5);
  let vis = 1.0;
  for (let step = 0; step < 17 && t < maxDistM; step++) {
    const px = origin[0] + sun[0] * t;
    const py = origin[1] + sun[1] * t;
    const pz = origin[2] + sun[2] * t;
    if (pz > scene.maxZ && sun[2] >= 0) break;
    const shadowPx = Math.max(pixelM * 2.5, 0.08 * t);
    const ev = evalSceneSolid(scene, px, py, pz, shadowPx, t > 0.9);
    if (ev.distM < 0.002) return 0.0;
    vis = Math.min(vis, clamp((14 * ev.distM) / t, 0, 1));
    if (vis < 0.02) return 0.0;
    t += Math.max(shadowPx * 1.65, Math.min(ev.safeM, Math.max(14, t * 0.38)));
  }
  return vis;
}

const HEMI_DIRS: readonly (readonly [number, number, number])[] = [
  [0.0, 0.0, 1.0],
  [0.72, 0.0, 0.694],
  [-0.50, 0.56, 0.66],
];

function hemisphereLight(
  scene: ProofScene,
  pos: readonly [number, number, number],
  n: readonly [number, number, number],
  sun: readonly [number, number, number],
  bounceAlbedo: readonly [number, number, number],
  pixelM: number,
  sunPower: number,
): [number, number, number] {
  const s = n[2] >= 0 ? 1 : -1;
  const a = -1 / (s + n[2]);
  const b = n[0] * n[1] * a;
  const t1: [number, number, number] = [1 + s * n[0] * n[0] * a, s * b, -s * n[0]];
  const t2: [number, number, number] = [b, s + n[1] * n[1] * a, -n[1]];
  let rAcc = 0;
  let gAcc = 0;
  let bAcc = 0;
  let wSum = 0;
  const maxProbeM = clamp(pixelM * 140, 1.6, 30);

  for (let i = 0; i < HEMI_DIRS.length; i++) {
    const ld = HEMI_DIRS[i]!;
    const dx = t1[0] * ld[0] + t2[0] * ld[1] + n[0] * ld[2];
    const dy = t1[1] * ld[0] + t2[1] * ld[1] + n[1] * ld[2];
    const dz = t1[2] * ld[0] + t2[2] * ld[1] + n[2] * ld[2];
    const w = ld[2];
    wSum += w;

    let hitOcc = false;
    let t = Math.max(0.06, pixelM * 4.0);
    for (let st = 0; st < 3 && t < maxProbeM; st++) {
      const qx = pos[0] + dx * t;
      const qy = pos[1] + dy * t;
      const qz = pos[2] + dz * t;
      if (qz > scene.maxZ && dz >= 0) break;
      const ev = evalSceneSolid(scene, qx, qy, qz, Math.max(pixelM * 5.0, 0.28 * t), true);
      if (ev.distM < 0.02 + 0.035 * t) {
        hitOcc = true;
        break;
      }
      t += Math.max(0.30 + 0.55 * t, ev.safeM);
    }

    if (!hitOcc && dz > -0.05) {
      const sky = skyColor([dx, dy, Math.max(dz, 0.02)], sun);
      rAcc += w * sky[0] * 0.88;
      gAcc += w * sky[1] * 0.88;
      bAcc += w * sky[2] * 0.88;
    } else {
      const bounceLit = 0.26 + 0.74 * Math.max(0, dot([-dx, -dy, -dz], sun as [number, number, number]));
      const bounce = (bounceLit * sunPower * 0.48) / Math.PI;
      rAcc += w * bounceAlbedo[0] * bounce;
      gAcc += w * bounceAlbedo[1] * bounce;
      bAcc += w * bounceAlbedo[2] * bounce;
    }
  }
  return [rAcc / wSum, gAcc / wSum, bAcc / wSum];
}

function hitNormal(scene: ProofScene, hit: TraceHit, pixelM: number): [number, number, number] {
  const [x, y, z] = hit.pos;
  if (hit.kind === 'rock' && scene.kind !== 'mountain') {
    const oEps = scene.kind === 'causeway' ? Math.max(0.35, Math.min(2.5, pixelM * 4)) : Math.max(1.4, Math.min(4.5, pixelM * 6));
    const og = sceneOutlineGrad(scene, x, y, z, oEps);
    return normalRockSolid([x, y, z], plane([x, y, z], og.d, og.grad), pixelM, scene.packed);
  }
  const eps = clamp(0.45 * pixelM, 0.002, 1.8);
  const d0 = evalSceneSolid(scene, x + eps, y - eps, z - eps, pixelM, hit.kind === 'rock').distM;
  const d1 = evalSceneSolid(scene, x - eps, y - eps, z + eps, pixelM, hit.kind === 'rock').distM;
  const d2 = evalSceneSolid(scene, x - eps, y + eps, z - eps, pixelM, hit.kind === 'rock').distM;
  const d3 = evalSceneSolid(scene, x + eps, y + eps, z + eps, pixelM, hit.kind === 'rock').distM;
  let nx = d0 - d1 - d2 + d3;
  let ny = -d0 - d1 + d2 + d3;
  let nz = -d0 + d1 - d2 + d3;
  if (hit.kind === 'floor' && pixelM < 0.25) {
    const scale = Math.max(0.06, pixelM * 3.5);
    const bump = 0.28 * smooth(0.25, 0.03, pixelM);
    const bx = rockNoise2(x / scale, y / scale, scene.record.seed + 811) + 0.45 * rockNoise2(x / (scale * 0.4), y / (scale * 0.4), scene.record.seed + 812);
    const by = rockNoise2(x / scale + 7, y / scale, scene.record.seed + 813) + 0.45 * rockNoise2(x / (scale * 0.4) + 5, y / (scale * 0.4), scene.record.seed + 814);
    const l0 = Math.hypot(nx, ny, nz) || 1;
    nx = nx / l0 + bump * bx;
    ny = ny / l0 + bump * by;
    nz = nz / l0;
  }
  const l = Math.hypot(nx, ny, nz);
  return l > 1e-7 ? [nx / l, ny / l, nz / l] : [0, 0, 1];
}

function rockAlbedo(
  scene: ProofScene,
  hit: TraceHit,
  n: readonly [number, number, number],
  pixelM: number,
  pal: typeof PALETTES[string],
): { albedo: [number, number, number]; rough: number; wet: number; open: number; overhangM: number } {
  const [x, y, z] = hit.pos;
  const sd = scene.record.seed;

  if (hit.kind === 'floor') {
    if (scene.hasSnow && scene.snowDepth(x, y) > 0.16) {
      const snowTint = 0.94 + 0.06 * noise3D(x / 6, y / 6, z / 6, sd + 701);
      return { albedo: [0.86 * snowTint, 0.89 * snowTint, 0.95 * snowTint], rough: 0.72, wet: 0, open: 1, overhangM: 0 };
    }
    const gNoise = fractalNoise2D(x, y, 4.5, 0.6, pixelM, sd + 705, 5);
    const pebbleScale = Math.max(0.05, pixelM * 3.0);
    const pebble = rockNoise2(x / pebbleScale, y / pebbleScale, sd + 706);
    let col = mixRgb(pal.soil, pal.skin, clamp(0.32 + 0.25 * gNoise + 0.22 * smooth(0.15, 0.65, pebble), 0, 1));
    if (scene.hasTurf) {
      const tuft = smooth(0.05, 0.55, rockNoise2(x / Math.max(0.12, pixelM * 4), y / Math.max(0.12, pixelM * 4), sd + 707));
      const turfMask = scene.kind === 'sea-cliff'
        ? smooth(42, 52, z) * smooth(0.55, 0.82, n[2])
        : scene.kind === 'mountain'
          ? smooth(24, 6, z) * smooth(0.70, 0.94, n[2]) * smooth(-0.35, 0.35, fractalNoise2D(x, y, 28, 0.55, pixelM, sd + 709, 5))
          : smooth(-0.25, 0.45, fractalNoise2D(x, y, 2.2, 0.5, pixelM, 532, 6) + 0.32 - 0.11 * y) * smooth(0.6, 0.9, n[2]) * (0.35 + 0.65 * tuft);
      const grassCol: [number, number, number] = scene.kind === 'mountain' ? [0.165, 0.152, 0.095] : [0.088, 0.148, 0.036];
      const dryGrass: [number, number, number] = scene.kind === 'mountain' ? [0.225, 0.195, 0.132] : [0.185, 0.145, 0.068];
      col = mixRgb(col, mixRgb(grassCol, dryGrass, 0.42 * tuft), (scene.kind === 'mountain' ? 0.68 : 0.84) * turfMask);
    }
    const rubbleSpeck = 0.78 + 0.44 * sat(0.5 + 0.5 * rockNoise2(x / Math.max(0.12, pixelM * 2.5), y / Math.max(0.12, pixelM * 2.5), sd + 708));
    col = [col[0] * rubbleSpeck, col[1] * rubbleSpeck, col[2] * rubbleSpeck];
    const wet = scene.hasWater ? smooth(scene.waterLevelM + 0.8, scene.waterLevelM + 0.05, z) : 0;
    if (wet > 0) col = [col[0] * (1 - 0.42 * wet), col[1] * (1 - 0.42 * wet), col[2] * (1 - 0.42 * wet)];
    return { albedo: col, rough: mix(0.92, 0.24, wet), wet, open: 0.92, overhangM: 0 };
  }

  if (hit.kind === 'boulder') {
    const id = hit.stoneId;
    const tint = 0.82 + 0.36 * bit(id, 3);
    let col = mixRgb(pal.skin, pal.fresh, 0.35 * bit(id, 13));
    col = [col[0] * tint, col[1] * tint, col[2] * tint];
    const micro = 0.90 + 0.20 * rockNoise3(x / Math.max(0.06, pixelM * 4), y / Math.max(0.06, pixelM * 4), z / Math.max(0.06, pixelM * 4), sd + 711);
    col = [col[0] * micro, col[1] * micro, col[2] * micro];
    const wet = scene.hasWater ? smooth(scene.waterLevelM + 0.6, scene.waterLevelM + 0.05, z) : 0;
    if (wet > 0) col = [col[0] * (1 - 0.40 * wet), col[1] * (1 - 0.40 * wet), col[2] * (1 - 0.40 * wet)];
    return { albedo: col, rough: mix(0.84, 0.22, wet), wet, open: 0.95, overhangM: 0 };
  }

  const s = hit.solid!;
  const weather = rockWeatheringAt(
    scene.record,
    hit.pos,
    n,
    s,
    (qx, qy, qz) => scene.outline(qx, qy, qz),
    pixelM,
  );

  if (scene.hasSnow && (weather.snowShare > 0.42 || (scene.snowDepth(x, y) > 0.25 && n[2] > 0.58))) {
    const snowTint = 0.94 + 0.06 * rockNoise3(x / 5, y / 5, z / 5, sd + 720);
    return { albedo: [0.87 * snowTint, 0.90 * snowTint, 0.96 * snowTint], rough: 0.72, wet: 0, open: 1, overhangM: weather.overhangM };
  }

  if (scene.kind === 'sea-cliff' && n[2] > 0.74 && z > 44) {
    const grass = 0.85 + 0.30 * rockNoise2(x / 3, y / 3, sd + 724);
    return { albedo: [0.085 * grass, 0.140 * grass, 0.045 * grass], rough: 0.94, wet: 0, open: 0.9, overhangM: weather.overhangM };
  }

  let col = mixRgb(pal.soft, pal.skin, smooth(0.22, 0.76, s.hardness));
  const bedTone = 0.88 + 0.24 * bit(s.bedId, 4);
  const blockTone = 0.91 + 0.18 * bit(s.blockId, 7);
  col = [col[0] * bedTone * blockTone, col[1] * bedTone * blockTone, col[2] * bedTone * blockTone];

  const mottle = 1 + 0.18 * fractalNoise3D(x, y, z, 2.8, 0.62, pixelM, sd + 731, 5);
  const grainScale = Math.max(0.025, pixelM * 2.4);
  const microGrain = 1 + 0.11 * smooth(0.18, 0.01, pixelM) * rockNoise3(x / grainScale, y / grainScale, z / grainScale, sd + 733);
  col = [col[0] * mottle * microGrain, col[1] * mottle * microGrain, col[2] * mottle * microGrain];

  // Close-up mineral grain, laminae, and vesicles
  if (pixelM < 0.03 && scene.record.materialId === 'granite') {
    const k = smooth(0.03, 0.008, pixelM);
    const gx = Math.floor(x / 0.009);
    const gy = Math.floor(y / 0.009);
    const gz = Math.floor(z / 0.009);
    const ch = hash(hash(gx, gy, sd + 741), gz, 7);
    const r = bit(ch, 0);
    const crystal: [number, number, number] = r < 0.30 ? [0.30, 0.29, 0.28] : r < 0.72 ? [0.46, 0.42, 0.38] : r < 0.88 ? [0.42, 0.31, 0.25] : [0.045, 0.042, 0.040];
    col = mixRgb(col, crystal, 0.52 * k);
  }
  if (pixelM < 0.15 && scene.record.materialId === 'sandstone') {
    const k = smooth(0.15, 0.025, pixelM);
    const lam = rockNoise3(x / 1.4, y / 1.4, (z + 0.22 * x) / 0.055, sd + 745);
    const f = 1 + 0.18 * k * lam;
    col = [col[0] * f, col[1] * f, col[2] * f];
  }
  if (scene.kind === 'sea-cliff' && pixelM < 0.22) {
    const fk = Math.floor(z / 2.2);
    const zBand = Math.abs(z - (fk + 0.5) * 2.2 - 0.12 * rockNoise2(x / 7, y / 7, sd + 748));
    if (zBand < 0.14) {
      const flint = smooth(0.14, 0.04, zBand) * smooth(0.35, 0.72, rockNoise3(x / 0.45, y / 0.45, z / 0.25, sd + 749));
      col = mixRgb(col, [0.06, 0.065, 0.072], 0.75 * flint * smooth(0.22, 0.06, pixelM));
    }
  }

  // Dry ochre under overhangs, pale rockfall scars, water seepage, lichen, shore zones
  col = mixRgb(col, pal.ochre, 0.48 * weather.ochreRoofShare);
  col = mixRgb(col, pal.fresh, 0.36 * s.freshShare);
  const dryHere = smooth(0.35, 0.05, weather.wetShare);
  if (weather.shoreZone === 'kelp') {
    col = mixRgb(col, [0.055, 0.088, 0.032], 0.65);
  } else if (weather.shoreZone === 'black-tar') {
    col = mixRgb(col, [0.042, 0.044, 0.042], 0.42);
  } else if (weather.shoreZone === 'grey-gold' && dryHere > 0.2) {
    const goldPatch = smooth(0.42, 0.76, fractalNoise3D(x, y, z, 0.22, 0.65, pixelM, sd + 755, 4));
    col = mixRgb(col, [0.34, 0.26, 0.12], 0.32 * goldPatch * weather.lichenShare * dryHere);
  }
  if (weather.lichenShare > 0.02 && dryHere > 0.1) {
    const topBias = scene.kind === 'causeway' ? (Math.abs(n[2]) > 0.6 ? 0.85 : 0.30) : 0.80;
    const patch = smooth(0.22, 0.58, fractalNoise3D(x, y, z, 0.22, 0.65, pixelM, sd + 757, 4));
    col = mixRgb(col, pal.lichen, 0.40 * patch * weather.lichenShare * topBias * dryHere);
  }
  col = mixRgb(col, pal.dark, 0.55 * weather.waterStreakShare);

  // Subtle pore occlusion ONLY inside tight interior seams (never painted dark lines!)
  const open = mix(0.68, 1.0, smooth(0.0, 0.015 + 1.4 * pixelM, s.edgeM));
  const wet = weather.wetShare;
  if (wet > 0) {
    const wetDark = 1 - 0.34 * wet;
    col = [col[0] * wetDark, col[1] * wetDark, col[2] * wetDark];
  }
  const rough = mix(scene.kind === 'causeway' ? 0.78 : 0.85, 0.20, wet);
  return { albedo: col, rough, wet, open, overhangM: weather.overhangM };
}

export function renderProofScene(
  scene: ProofScene,
  cam: SceneCamera,
  width: number,
  height: number,
): { image: RenderImage; metrics: ReliefMetrics } {
  const runner = createSceneRenderer(scene, cam, width, height);
  for (let py = 0; py < height; py++) runner.renderRow(py);
  return runner.finish();
}

function createSceneRenderer(
  scene: ProofScene,
  cam: SceneCamera,
  width: number,
  height: number,
): { renderRow: (py: number) => void; finish: () => { image: RenderImage; metrics: ReliefMetrics } } {
  const rgb = new Uint8Array(width * height * 3);
  const lumaBuf = new Float32Array(width * height);
  const pal = PALETTES[scene.record.profileId] ?? PALETTES[scene.record.materialId] ?? PALETTES.limestone!;

  const fwd = unit([cam.look[0] - cam.eye[0], cam.look[1] - cam.eye[1], cam.look[2] - cam.eye[2]]);
  const right = unit([fwd[1], -fwd[0], 0]);
  const up = unit([
    right[1] * fwd[2] - right[2] * fwd[1],
    right[2] * fwd[0] - right[0] * fwd[2],
    right[0] * fwd[1] - right[1] * fwd[0],
  ]);
  const sun = unit([cam.sunDir[0], cam.sunDir[1], cam.sunDir[2]]);
  const tanHalf = Math.tan((cam.fovDeg * Math.PI) / 360);
  const aspect = width / height;
  const sunPower = 5.8;
  const sunCol: [number, number, number] = [1.10 * sunPower, 1.00 * sunPower, 0.85 * sunPower];
  const exposure = cam.exposure ?? 0.68;

  let hitCount = 0;
  let overhangPx = 0;
  let shadowPx = 0;
  let screePx = 0;

  // Conservative 1/4-res depth prepass at full-res LOD so primary rays start near the true surface without overshooting silhouettes
  const usePrepass = width >= 120 && height >= 120;
  const cStride = 4;
  const cw = Math.ceil(width / cStride) + 1;
  const ch = Math.ceil(height / cStride) + 1;
  const coarseT = new Float32Array(cw * ch);
  if (usePrepass) {
    for (let cy = 0; cy < ch; cy++) {
      const py = Math.min(height - 1, cy * cStride);
      const ny = 1 - (2 * (py + 0.5)) / height;
      for (let cx = 0; cx < cw; cx++) {
        const px = Math.min(width - 1, cx * cStride);
        const nx = ((2 * (px + 0.5)) / width - 1) * aspect;
        const ray = unit([
          fwd[0] + right[0] * nx * tanHalf + up[0] * ny * tanHalf,
          fwd[1] + right[1] * nx * tanHalf + up[1] * ny * tanHalf,
          fwd[2] + right[2] * nx * tanHalf + up[2] * ny * tanHalf,
        ]);
        const h = tracePrimary(scene, cam.eye, ray, tanHalf, height, 0.05);
        coarseT[cy * cw + cx] = h.t;
      }
    }
  }

  // Edge-aware 2x2 hemisphere ambient cache (invalidates whenever depth or normal jumps across an edge)
  const hw = Math.ceil(width / 2);
  const hemiCache = new Float32Array(hw * 3);
  const hemiDepth = new Float32Array(hw);
  const hemiNz = new Float32Array(hw);

  const renderRow = (py: number): void => {
    const ny = 1 - (2 * (py + 0.5)) / height;
    const cy0 = Math.floor(py / cStride);
    const computeHemiRow = (py & 1) === 0 || !usePrepass;
    for (let px = 0; px < width; px++) {
      const nx = ((2 * (px + 0.5)) / width - 1) * aspect;
      const ray = unit([
        fwd[0] + right[0] * nx * tanHalf + up[0] * ny * tanHalf,
        fwd[1] + right[1] * nx * tanHalf + up[1] * ny * tanHalf,
        fwd[2] + right[2] * nx * tanHalf + up[2] * ny * tanHalf,
      ]);

      let tStart = 0.05;
      if (usePrepass) {
        const cx0 = Math.floor(px / cStride);
        let minT = scene.maxRayM;
        for (let oy = Math.max(0, cy0 - 1); oy <= Math.min(ch - 1, cy0 + 2); oy++) {
          for (let ox = Math.max(0, cx0 - 1); ox <= Math.min(cw - 1, cx0 + 2); ox++) {
            const v = coarseT[oy * cw + ox]!;
            if (v < minT) minT = v;
          }
        }
        if (minT >= scene.maxRayM * 0.995) {
          const sky = skyColor(ray, sun);
          const idx = (py * width + px) * 3;
          rgb[idx] = filmicByte(sky[0] * exposure);
          rgb[idx + 1] = filmicByte(sky[1] * exposure);
          rgb[idx + 2] = filmicByte(sky[2] * exposure);
          lumaBuf[py * width + px] = (0.2126 * rgb[idx]! + 0.7152 * rgb[idx + 1]! + 0.0722 * rgb[idx + 2]!) / 255;
          continue;
        }
        tStart = Math.max(0.05, minT * 0.86 - Math.max(0.75, minT * 0.06));
      }

      const hit = tracePrimary(scene, cam.eye, ray, tanHalf, height, tStart);
      let col: [number, number, number];

      if (hit.kind === 'sky') {
        col = skyColor(ray, sun);
      } else if (hit.kind === 'water') {
        const [wx, wy] = hit.pos;
        const wAmp = 0.26;
        const wnx = wAmp * (0.42 * rockNoise2(wx * 0.85, wy * 1.1, 901) + 0.36 * rockNoise2(wx * 3.1, wy * 3.9, 902) + 0.34 * rockNoise2(wx * 10.5, wy * 13.0, 905));
        const wny = wAmp * (0.42 * rockNoise2(wx * 0.85 + 5, wy * 1.1, 903) + 0.36 * rockNoise2(wx * 3.1 + 3, wy * 3.9, 904) + 0.34 * rockNoise2(wx * 10.5 + 7, wy * 13.0, 906));
        const wn = unit([wnx, wny, 1]);
        const ndv = Math.max(0.02, -dot(wn, ray));
        const fres = 0.02 + 0.98 * ((1 - ndv) ** 5);
        const refl = unit([ray[0] + 2 * ndv * wn[0], ray[1] + 2 * ndv * wn[1], ray[2] + 2 * ndv * wn[2]]);
        const reflCol = skyColor([refl[0], refl[1], Math.max(refl[2], 0.01)], sun);
        const halfV = unit([sun[0] - ray[0], sun[1] - ray[1], sun[2] - ray[2]]);
        const ndh = Math.max(0, dot(wn, halfV));
        const glint = Math.pow(ndh, 24) * 3.6 + Math.pow(ndh, 190) * 28.0;
        const deep: [number, number, number] = scene.kind === 'causeway' ? [0.068, 0.215, 0.248] : [0.055, 0.175, 0.235];
        const sunVis = traceSunShadow(scene, [wx, wy, hit.pos[2] + 0.05], sun, 0.08, 65);
        col = mixRgb([deep[0] * (0.45 + 0.55 * sunVis), deep[1] * (0.45 + 0.55 * sunVis), deep[2] * (0.45 + 0.55 * sunVis)], reflCol, fres);
        col = [col[0] + glint * sunVis, col[1] + glint * 0.96 * sunVis, col[2] + glint * 0.88 * sunVis];
      } else {
        hitCount++;
        if (hit.kind === 'floor' || hit.kind === 'boulder') screePx++;
        const pixelM = Math.max(0.001, (2 * hit.t * tanHalf) / height);
        const n = hitNormal(scene, hit, pixelM);
        const mat = rockAlbedo(scene, hit, n, pixelM, pal);
        if (mat.overhangM > 0.25) overhangPx++;

        const ndl = Math.max(0, dot(n, sun));
        const liftM = Math.max(0.04, pixelM * 3.5);
        const sunVis = ndl > 0.001
          ? traceSunShadow(
            scene,
            [hit.pos[0] + n[0] * liftM, hit.pos[1] + n[1] * liftM, hit.pos[2] + n[2] * liftM],
            sun,
            pixelM,
            Math.min(scene.maxRayM * 0.55, Math.max(25, hit.t * 1.8)),
          )
          : 0;
        if (ndl * sunVis < 0.12) shadowPx++;

        const viewDir: [number, number, number] = [-ray[0], -ray[1], -ray[2]];
        const eon = eonShape(mat.rough, n, sun, viewDir);
        const directScale = (ndl * sunVis * eon) / Math.PI;
        const hx = px >> 1;
        const canReuse = usePrepass
          && !(computeHemiRow && (px & 1) === 0)
          && hemiDepth[hx]! > 0
          && Math.abs(hit.t - hemiDepth[hx]!) < 0.08 * hit.t
          && Math.abs(n[2] - hemiNz[hx]!) < 0.42;
        let hemi: [number, number, number];
        if (!canReuse) {
          hemi = hemisphereLight(
            scene,
            [hit.pos[0] + n[0] * Math.max(0.03, pixelM * 2.5), hit.pos[1] + n[1] * Math.max(0.03, pixelM * 2.5), hit.pos[2] + n[2] * Math.max(0.03, pixelM * 2.5)],
            n,
            sun,
            pal.skin,
            pixelM,
            sunPower,
          );
          hemiCache[hx * 3] = hemi[0];
          hemiCache[hx * 3 + 1] = hemi[1];
          hemiCache[hx * 3 + 2] = hemi[2];
          hemiDepth[hx] = hit.t;
          hemiNz[hx] = n[2];
        } else {
          hemi = [hemiCache[hx * 3]!, hemiCache[hx * 3 + 1]!, hemiCache[hx * 3 + 2]!];
        }
        const openBounce = (c: number) => mat.open / Math.max(0.1, 1 - c * (1 - mat.open));
        const halfV = unit([sun[0] + viewDir[0], sun[1] + viewDir[1], sun[2] + viewDir[2]]);
        const ndh = Math.max(0, dot(n, halfV));
        const specPow = mix(14, 72, mat.wet);
        const specStrength = mix(0.02, 0.16, mat.wet) * ((specPow + 2) / (8 * Math.PI)) * (ndh ** specPow) * ndl * sunVis;

        col = [
          mat.albedo[0] * (directScale * sunCol[0] + openBounce(mat.albedo[0]) * hemi[0]) + specStrength * sunCol[0],
          mat.albedo[1] * (directScale * sunCol[1] + openBounce(mat.albedo[1]) * hemi[1]) + specStrength * sunCol[1],
          mat.albedo[2] * (directScale * sunCol[2] + openBounce(mat.albedo[2]) * hemi[2]) + specStrength * sunCol[2],
        ];
      }

      // Distance aerial scattering
      if (hit.kind !== 'sky' && hit.t > 20) {
        const thru = Math.exp(-hit.t / 7500);
        const hazeCol = skyColor([ray[0], ray[1], Math.max(ray[2], 0.04)], sun);
        col = mixRgb(hazeCol, col, thru);
      }

      const exposed: [number, number, number] = [col[0] * exposure, col[1] * exposure, col[2] * exposure];
      const idx = (py * width + px) * 3;
      rgb[idx] = filmicByte(exposed[0]);
      rgb[idx + 1] = filmicByte(exposed[1]);
      rgb[idx + 2] = filmicByte(exposed[2]);
      lumaBuf[py * width + px] = (0.2126 * rgb[idx]! + 0.7152 * rgb[idx + 1]! + 0.0722 * rgb[idx + 2]!) / 255;
    }
  };

  const finish = (): { image: RenderImage; metrics: ReliefMetrics } => {
  const count = Math.max(1, width * height);
  let sum = 0;
  for (let i = 0; i < count; i++) sum += lumaBuf[i]!;
  const meanLuma = sum / count;
  let varSum = 0;
  for (let i = 0; i < count; i++) {
    const diff = lumaBuf[i]! - meanLuma;
    varSum += diff * diff;
  }
  const stdLuma = Math.sqrt(varSum / count);
  const scaleContrast = (stepPx: number) => {
    let acc = 0;
    let pairs = 0;
    for (let y = 0; y < height - stepPx; y += Math.max(1, stepPx >> 1)) {
      for (let x = 0; x < width - stepPx; x += Math.max(1, stepPx >> 1)) {
        const c = lumaBuf[y * width + x]!;
        acc += Math.abs(c - lumaBuf[y * width + x + stepPx]!) + Math.abs(c - lumaBuf[(y + stepPx) * width + x]!);
        pairs += 2;
      }
    }
    return pairs > 0 ? acc / pairs : 0;
  };

  const hits = Math.max(1, hitCount);
  return {
    image: { width, height, rgb },
    metrics: {
      meanLuma,
      stdLuma,
      contrast2: scaleContrast(2),
      contrast8: scaleContrast(8),
      contrast32: scaleContrast(32),
      overhangShare: overhangPx / hits,
      shadowShare: shadowPx / hits,
      screeShare: screePx / hits,
    },
  };
  };
  return { renderRow, finish };
}
