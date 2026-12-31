import { eastNorth } from '../../../../core/physics/frames/stand';
import { each } from '../../../../core/math/geometry/components';
import { smoothstep01 } from '../../../../core/math/smooth';
import { add, cross, scale, unit, type Vector3 } from '../../../../core/math/vec';
import { latticeWeather } from '../../../../core/random/lattice.twin';
import { packHalf2 } from '../march/half';
import type { VolumeBoundRecord } from '../march';
import {
  packSkyVolumeBound,
  skyVolumeFlags,
  type CloudFogInput,
  type CloudPageInput,
  type CloudReliefInput,
  type CloudSkyInput,
  type CloudVolumeSceneOptions,
  type CloudVoxInput,
} from './pack';

export interface CloudClusterInput {
  readonly centerEastM: number;
  readonly centerNorthM: number;
  readonly centerHeightM: number;
  readonly boundRadiusM: number;
  readonly puffFirst: number;
  readonly puffCount: number;
  readonly carveScaleM: number;
  readonly flags: number;
}

export interface CloudPuffInput {
  readonly eastM: number;
  readonly northM: number;
  readonly heightM: number;
  readonly radiusM: number;
  readonly squash: number;
  readonly dry: number;
  readonly baseM: number;
  readonly extScale: number;
}

export type CloudSheetInput =
  | {
    readonly kind: 0;
    readonly baseM: number;
    readonly topM: number;
    readonly extPerM: number;
    readonly cover: number;
    readonly cellWidthM: number;
    readonly lumpiness: number;
    readonly rolls: number;
    readonly iceShare: number;
    readonly holes: number;
    readonly dirSin: number;
    readonly dirCos: number;
    readonly seed: number;
  }
  | {
    readonly kind: 1;
    readonly baseM: number;
    readonly topM: number;
    readonly extPerM: number;
    readonly cover: number;
    readonly cellWidthM: number;
    readonly threads: number;
    readonly fallDepthM: number;
    readonly iceShare: number;
    readonly dirSin: number;
    readonly dirCos: number;
    readonly trailEastM: number;
    readonly trailNorthM: number;
    readonly seed: number;
  }
  | {
    readonly kind: 2;
    readonly baseM: number;
    readonly topM: number;
    readonly extPerM: number;
    readonly ampM: number;
    readonly wavelengthM: number;
    readonly centerEastM: number;
    readonly centerNorthM: number;
    readonly halfWidthM: number;
    readonly lackM: number;
    readonly dirSin: number;
    readonly dirCos: number;
    readonly iceShare: number;
    readonly seed: number;
  }
  | {
    readonly kind: 3;
    readonly centerEastM: number;
    readonly centerNorthM: number;
    readonly baseM: number;
    readonly topM: number;
    readonly wideM: number;
    readonly reachM: number;
    readonly roofShare: number;
    readonly leanEast: number;
    readonly leanNorth: number;
    readonly dirSin: number;
    readonly dirCos: number;
    readonly rainMmH: number;
    readonly pouches: number;
    readonly stopM: number;
    readonly seed: number;
    readonly freezeM: number;
  }
  | {
    readonly kind: 4;
    readonly baseM: number;
    readonly topM: number;
    readonly cover: number;
    readonly cellWidthM: number;
    readonly fadeStartM: number;
    readonly fadeEndM: number;
    readonly street: number;
    readonly dirSin: number;
    readonly dirCos: number;
    readonly freezeM: number;
    readonly glaciationM: number;
    readonly seed: number;
  };

export interface CloudFogGridInput {
  readonly dimX: number;
  readonly dimY: number;
  readonly originEastM: number;
  readonly originNorthM: number;
  readonly sizeEastM: number;
  readonly sizeNorthM: number;
  readonly extPerM: number;
  readonly iceShare: number;
  readonly clockH: number;
  readonly windEastMS: number;
  readonly windNorthMS: number;
  readonly farSeaStartNorthM?: number;
  readonly farSeaDepthM?: number;
  readonly cells: Float32Array;
}

export interface CloudVolumeInput extends CloudVolumeSceneOptions {
  readonly east: Vector3;
  readonly north: Vector3;
  readonly up: Vector3;
  readonly surfaceM: number;
  readonly leastM: Vector3;
  readonly sizeM: Vector3;
  readonly freezeM: number;
  readonly glaciationM: number;
  readonly minStepM: number;
  readonly maxSteps?: number;
  readonly dropPhaseG?: number;
  readonly icePhaseG?: number;
  readonly clusters: readonly CloudClusterInput[];
  readonly puffs: readonly CloudPuffInput[];
  readonly sheets: readonly CloudSheetInput[];
  readonly sheetsAt?: (direction: Vector3) => readonly CloudSheetInput[];
  readonly fog?: CloudFogGridInput;
  readonly sky?: CloudSkyInput;
}

export function cloudBoxBounds(
  east: Vector3,
  north: Vector3,
  up: Vector3,
  surfaceM: number,
  centerEastM: number,
  centerNorthM: number,
  halfEastM: number,
  halfNorthM: number,
  lowHeightM: number,
  highHeightM: number,
): { leastM: Vector3; sizeM: Vector3 } {
  let lo: Vector3 = [Infinity, Infinity, Infinity];
  let hi: Vector3 = [-Infinity, -Infinity, -Infinity];
  for (const de of [-halfEastM, 0, halfEastM]) {
    for (const dn of [-halfNorthM, 0, halfNorthM]) {
      const e = centerEastM + de, n = centerNorthM + dn;
      const dist = Math.hypot(e, n);
      const angle = dist / surfaceM;
      const cosA = Math.cos(angle);
      const sinRatio = dist > 1e-3 ? Math.sin(angle) / dist : 1 / surfaceM;
      const dir: Vector3 = [
        up[0] * cosA + (east[0] * e + north[0] * n) * sinRatio,
        up[1] * cosA + (east[1] * e + north[1] * n) * sinRatio,
        up[2] * cosA + (east[2] * e + north[2] * n) * sinRatio,
      ];
      for (const h of [lowHeightM, highHeightM]) {
        const pt = scale(dir, surfaceM + h);
        lo = each(i => Math.min(lo[i]!, pt[i]!));
        hi = each(i => Math.max(hi[i]!, pt[i]!));
      }
    }
  }
  const padM = Math.max(50, (highHeightM - lowHeightM) * 0.05);
  const leastM = add(lo, [-padM, -padM, -padM]);
  const sizeM = each(i => Math.max(1, hi[i]! - lo[i]! + 2 * padM));
  return { leastM, sizeM };
}

function grad3(h: number, x: number, y: number, z: number): number {
  const a = (h & 1023) * (2 / 1023) - 1;
  const b = ((h >>> 10) & 1023) * (2 / 1023) - 1;
  const c = ((h >>> 20) & 1023) * (2 / 1023) - 1;
  return a * x + b * y + c * z;
}

const COMPACT_BILLOW_SIDE = 32;
let compactBillowsCache: Float32Array | undefined;

// source: cloud/planet-clouds-4 noise.rs Block::get (periodic 16-cell Worley + 3D gradient noise at compact 32^3).
function compactBillows(): Float32Array {
  if (compactBillowsCache) return compactBillowsCache;
  const N = COMPACT_BILLOW_SIDE;
  const M = 16;
  const wrap = (a: number) => ((a % M) + M) % M;
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const out = new Float32Array(N * N * N * 4);
  const step = M / N;
  for (let k = 0; k < N; k++) {
    const qz = k * step, cz = Math.floor(qz), fz = qz - cz, wz = fade(fz);
    for (let j = 0; j < N; j++) {
      const qy = j * step, cy = Math.floor(qy), fy = qy - cy, wy = fade(fy);
      for (let i = 0; i < N; i++) {
        const qx = i * step, cx = Math.floor(qx), fx = qx - cx, wx = fade(fx);
        let d = 9;
        for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const h = latticeWeather(wrap(cx + dx), wrap(cy + dy), wrap(cz + dz), 900);
          const u = cx + dx + (h & 1023) / 1023 - qx;
          const v = cy + dy + ((h >>> 10) & 1023) / 1023 - qy;
          const w = cz + dz + ((h >>> 20) & 1023) / 1023 - qz;
          const dd = u * u + v * v + w * w;
          if (dd < d) d = dd;
        }
        const at = ((k * N + j) * N + i) * 4;
        out[at] = 0.55 - Math.sqrt(d);
        for (let a = 0; a < 3; a++) {
          const seed = 950 + a;
          const gv = (ox: number, oy: number, oz: number) =>
            grad3(latticeWeather(wrap(cx + ox), wrap(cy + oy), wrap(cz + oz), seed), fx - ox, fy - oy, fz - oz);
          out[at + 1 + a] = 3.52 * mix(
            mix(mix(gv(0, 0, 0), gv(1, 0, 0), wx), mix(gv(0, 1, 0), gv(1, 1, 0), wx), wy),
            mix(mix(gv(0, 0, 1), gv(1, 0, 1), wx), mix(gv(0, 1, 1), gv(1, 1, 1), wx), wy),
            wz,
          );
        }
      }
    }
  }
  compactBillowsCache = out;
  return out;
}

function u8(x: number): number {
  return Math.max(0, Math.min(255, Math.round(x * 255)));
}

function pack4u8(a: number, b: number, c: number, d: number): number {
  return (u8(a) | (u8(b) << 8) | (u8(c) << 16) | (u8(d) << 24)) >>> 0;
}

function packPageTexel(c: Float32Array, words: Uint32Array, off: number) {
  words[off] = packHalf2(c[0]!, c[1]!);
  words[off + 1] = packHalf2(c[3]!, c[4]!);
  words[off + 2] = pack4u8(
    (c[12]! - 1) / 10,
    (c[13]! - c[12]!) / 2.55,
    (c[7]! - 3) / 17.4,
    (c[7]! - c[6]!) / 6.4,
  );
  let on = 0;
  const enc = (k: number, bit: number) => {
    if (k <= 0) return 0;
    on |= bit;
    return Math.pow(k, 0.25) / 4.47;
  };
  words[off + 3] = pack4u8(enc(c[2]!, 1), enc(c[5]!, 2), enc(c[14]!, 4), enc(c[8]!, 8));
  words[off + 4] = pack4u8(c[15]!, c[10]!, c[22]!, c[11]! / 75);
  words[off + 5] = pack4u8((c[16]! + 1.6) / 3.2, (c[17]! + 1.6) / 3.2, (c[18]! + 1.6) / 3.2, (c[19]! + 1.6) / 3.2);
  words[off + 6] = packHalf2(c[20]!, c[21]!);
  words[off + 7] = ((packHalf2(c[23]!, 0) & 0xffff) | (on << 16)) >>> 0;
}

function sheetNoise2(x: number, y: number, seed: number): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const wx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const wy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const g = (ox: number, oy: number) => {
    const h = latticeWeather((ix + ox) | 0, (iy + oy) | 0, 0, seed);
    const gx = (h & 1023) * (2 / 1023) - 1;
    const gy = ((h >>> 10) & 1023) * (2 / 1023) - 1;
    return gx * (fx - ox) + gy * (fy - oy);
  };
  const a = g(0, 0) + (g(1, 0) - g(0, 0)) * wx;
  const b = g(0, 1) + (g(1, 1) - g(0, 1)) * wx;
  return 2.6 * (a + (b - a) * wy);
}

function sheetFbm2(x: number, y: number, octaves: number, seed: number): number {
  let sum = 0, amp = 1, freq = 1, norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * sheetNoise2(x * freq + o * 13.7, y * freq - o * 7.3, seed + o * 97);
    norm += amp * amp;
    amp *= 0.52;
    freq *= 2.03;
  }
  return sum / Math.sqrt(norm);
}

function sheetWorley2(x: number, y: number, seed: number): [number, number] {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  let d1 = 9, d2 = 9;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const h = latticeWeather((ix + dx) | 0, (iy + dy) | 0, 0, seed);
    const u = dx + (h & 1023) / 1023 - fx;
    const v = dy + ((h >>> 10) & 1023) / 1023 - fy;
    const d = u * u + v * v;
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
  }
  return [Math.sqrt(d1), Math.sqrt(d2) - Math.sqrt(d1)];
}

// source: cloud/planet-clouds-4 clouds.rs (Page::slopes & Page::bound) and anvil.rs (Rankine half-body plume).
// source: OURS, the weather is read as often as the picture asks for, VT_INTERIOR times across a box
const WEATHER_TEXELS = 3;
// source: Hansen and Travis (1974), asymmetry of cloud drops and of ice near 0.85
const ONWARD = 0.85;

function evenPerKm(perKm: number, thickKm: number, cover: number): number {
  // source: two-stream reflection of a sheet that takes no light, x / (2 + x) with x = (1 - g) depth, and columns apart from each other
  const depth = (1 - ONWARD) * perKm * thickKm, back = Math.min(cover, 1) * depth / (2 + depth);
  return 2 * back / (1 - back) / ((1 - ONWARD) * thickKm);
}

function buildPageFromSheets(
  up: Vector3,
  radiusKm: number,
  halfKm: number,
  even: readonly CloudSheetInput[],
  sheetsAt?: (direction: Vector3) => readonly CloudSheetInput[],
): { readonly page: CloudPageInput; readonly laid: readonly CloudSheetInput[] } {
  const size = 48;
  const clampedHalf = Math.min(Math.max(halfKm, 8), radiusKm * 0.5);
  const texelKm = (2 * clampedHalf) / size;
  const cols = new Float32Array(size * size * 24);
  const c = new Float32Array(24);
  const [east, north] = eastNorth(up), across = Math.ceil(size / WEATHER_TEXELS);
  const read = sheetsAt && Array.from({ length: across * across }, (_, k) => {
    const [e, n] = [k % across, Math.floor(k / across)].map(x => ((x + 0.5) * WEATHER_TEXELS - size * 0.5) * texelKm) as [number, number];
    return sheetsAt(sphereOffset(up, east, north, radiusKm, e, n));
  });
  for (let j = 0; j < size; j++) {
    const nKm = (j + 0.5 - size * 0.5) * texelKm;
    for (let i = 0; i < size; i++) {
      const eKm = (i + 0.5 - size * 0.5) * texelKm;
      c.fill(0);
      const sheets = read?.[Math.floor(j / WEATHER_TEXELS) * across + Math.floor(i / WEATHER_TEXELS)] ?? even;
      for (const s of sheets) {
        if ((s.kind === 0 || s.kind === 1) && texelKm > s.cellWidthM * 1e-3) {
          const baseKm = s.baseM * 1e-3, topKm = s.topM * 1e-3, k = topKm > baseKm ? evenPerKm(s.extPerM * 1e3, topKm - baseKm, s.cover) : 0;
          const at = s.kind === 0 ? 0 : 6;
          if (topKm > 0 && k > c[at + 2]!) c.set([baseKm, topKm, k], at);
        } else if (s.kind === 0) {
          const baseKm = s.baseM * 1e-3;
          const topKm = s.topM * 1e-3;
          const thickKm = Math.max(topKm - baseKm, 0.05);
          const cw = Math.max(s.cellWidthM * 1e-3, texelKm * 1.4);
          const along = eKm * s.dirSin + nKm * s.dirCos;
          const across = -eKm * s.dirCos + nKm * s.dirSin;
          const [f1, edge] = sheetWorley2(eKm / cw, nKm / cw, s.seed + 17);
          const dome = Math.max(0, 0.72 - f1) * 1.5;
          const roll = s.rolls > 0 ? Math.cos((across / cw) * Math.PI * 2) * 0.5 + 0.5 : 0.5;
          const n2 = sheetFbm2(along / (cw * 1.3), across / (cw * 1.3), 3, s.seed + 53);
          const field = 0.52 * dome + 0.28 * (0.5 + 0.5 * n2) + 0.20 * roll - s.holes * smoothstep01(0.08, 0.35, edge) * 0.35;
          const thresh = (1 - Math.min(s.cover, 1)) * 0.75;
          const fill = s.cover >= 0.96
            ? 0.85 + 0.30 * Math.max(0, Math.min(1, field))
            : smoothstep01(thresh - 0.16, thresh + 0.24, field);
          if (fill > 0.01) {
            const topMod = baseKm + thickKm * (0.68 + 0.45 * fill * (0.5 + 0.5 * s.lumpiness));
            const k = s.extPerM * 1e3 * fill;
            if (k > c[2]!) {
              c[0] = baseKm;
              c[1] = topMod;
              c[2] = k;
              c[10] = s.lumpiness;
              c[15] = s.cover < 0.88 ? Math.min(1, s.cover * fill) : 0;
            }
          }
        } else if (s.kind === 1) {
          const baseKm = s.baseM * 1e-3;
          const topKm = s.topM * 1e-3;
          const cw = Math.max(s.cellWidthM * 1e-3, texelKm * 1.4);
          const along = eKm * s.dirSin + nKm * s.dirCos;
          const across = -eKm * s.dirCos + nKm * s.dirSin;
          const warp = sheetNoise2(along / (cw * 3), across / (cw * 1.2), s.seed + 11) * cw * 0.35;
          const streak = 0.5 + 0.5 * sheetFbm2(along / (cw * 5.2), (across + warp) / cw, 3, s.seed + 31);
          const thresh = (1 - Math.min(s.cover, 1)) * 0.72;
          const veilMod = s.cover >= 0.92 ? (1 - Math.min(s.cover, 1)) * 2 : 1;
          const fill = s.cover >= 0.92
            ? 1 + veilMod * (streak - 0.5)
            : smoothstep01(thresh - 0.15, thresh + 0.25, streak) * (0.6 + 0.8 * s.threads);
          if (fill > 0.01) {
            // source: filamentous cirrus mean optical depth vs peak streak extinction (~0.30 vertical profile fill).
            const k = s.extPerM * 1e3 * Math.min(s.cover, 1) * 0.30 * fill;
            if (k > c[8]!) {
              const fall = Math.min(s.fallDepthM * 1e-3, 1.4) * Math.max(0, streak - 0.35) * veilMod;
              c[6] = Math.max(3.5, baseKm - fall);
              c[7] = topKm + 0.12 * (streak - 0.5) * veilMod;
              c[8] = k;
              c[20] = s.trailEastM * 1e-3;
              c[21] = s.trailNorthM * 1e-3;
            }
          }
        } else if (s.kind === 2) {
          const de = eKm - s.centerEastM * 1e-3;
          const dn = nKm - s.centerNorthM * 1e-3;
          const along = de * s.dirSin + dn * s.dirCos;
          const across = -de * s.dirCos + dn * s.dirSin;
          const wl = Math.max(s.wavelengthM * 1e-3, texelKm * 2.5);
          const hw = Math.max(s.halfWidthM * 1e-3, wl * 0.8);
          const env = Math.exp(-0.5 * ((along / (hw * 1.4)) ** 2 + (across / hw) ** 2));
          const liftM = s.ampM * env * Math.cos((along / wl) * Math.PI * 2);
          const excess = liftM - s.lackM;
          if (excess > 0) {
            const frac = Math.min(1, excess / Math.max(s.ampM * 0.6, 50));
            const baseKm = Math.max(1, s.baseM * 1e-3);
            const thickKm = Math.max(0.08, (s.topM - s.baseM) * 1e-3 * (0.35 + 0.65 * frac));
            const k = s.extPerM * 1e3 * frac;
            if (k > c[14]!) {
              c[12] = baseKm;
              c[13] = baseKm + thickKm;
              c[14] = k;
              c[23] = 0.5;
            }
          }
        } else if (s.kind === 3) {
          const de = eKm - s.centerEastM * 1e-3;
          const dn = nKm - s.centerNorthM * 1e-3;
          const al = de * s.dirSin + dn * s.dirCos;
          const ac = -de * s.dirCos + dn * s.dirSin;
          const stopKm = Math.max(s.stopM * 1e-3, s.wideM * 0.28e-3, 1.8);
          const reachKm = Math.max(s.reachM * 1e-3, stopKm * 2.5);
          const rho = Math.hypot(al, ac);
          const theta = Math.atan2(ac, al);
          const q0 = Math.PI - Math.abs(theta);
          const r0 = q0 < 0.02 ? stopKm : (stopKm * q0) / Math.max(Math.sin(q0), 1e-4);
          const rim = Math.pow(Math.pow(1 / Math.max(r0, 1e-4), 4) + Math.pow(1 / reachKm, 4), -0.25);
          const far = rho / Math.max(rim, 0.5);
          if (far < 1.15) {
            const fib = sheetFbm2(al / (stopKm * 2.5), ac / (stopKm * 0.8), 2, s.seed + 71);
            const edge = 1 - far + 0.09 * fib;
            const body = smoothstep01(0, 0.35, edge);
            const coreR = Math.max(s.wideM * 0.22e-3, 1.5);
            const core = Math.exp(-((rho / coreR) ** 2));
            const topKm = s.topM * 1e-3;
            const baseKm = s.baseM * 1e-3;
            const anvilThick = 0.4 + (2.4 * Math.exp(-rho / (1.3 * stopKm)) + 0.8 * body);
            const iceK = (28 * core + body * 9 * Math.exp(-Math.max(al, 0) / (reachKm * 0.7))) * Math.max(s.roofShare, 0.25) / anvilThick;
            if (iceK > c[8]!) {
              c[6] = Math.max(baseKm + 1.0, topKm - anvilThick);
              c[7] = topKm + 0.55 * core - 0.35 * smoothstep01(0.5, 1.1, far);
              c[8] = iceK;
            }
            if (core > 0.12) {
              const towerTop = baseKm + (topKm - baseKm) * (0.45 + 0.55 * Math.pow(core, 0.55));
              const towerK = 36 * core * Math.max(s.roofShare, 0.25);
              if (towerK > c[5]!) {
                c[3] = baseKm;
                c[4] = towerTop;
                c[5] = towerK;
                c[22] = Math.max(c[22]!, core * s.roofShare);
              }
            }
            if (s.rainMmH > 0 && core > 0.25) {
              c[11] = Math.max(c[11]!, s.rainMmH * smoothstep01(0.25, 0.75, core));
            }
          }
        } else if (s.kind === 4) {
          const distM = Math.hypot(eKm, nKm) * 1e3;
          const fade = s.fadeEndM > s.fadeStartM ? smoothstep01(s.fadeStartM, s.fadeEndM, distM) : 1;
          if (fade > 0.01) {
            const cw = Math.max(s.cellWidthM * 1e-3, texelKm * 1.5);
            const along = eKm * s.dirSin + nKm * s.dirCos;
            const across = -eKm * s.dirCos + nKm * s.dirSin;
            const stretch = 1 + 2.4 * s.street;
            const [f1] = sheetWorley2(along / (cw * stretch), across / cw, s.seed + 89);
            const cell = Math.max(0, 0.65 - f1) * 1.7;
            const thresh = (1 - Math.min(s.cover, 1)) * 0.78;
            const fill = smoothstep01(thresh - 0.12, thresh + 0.25, cell) * fade;
            if (fill > 0.01) {
              const baseKm = s.baseM * 1e-3;
              const topKm = baseKm + Math.max(s.topM - s.baseM, 150) * 1e-3 * (0.4 + 0.6 * fill);
              const k = 18 * fill;
              if (k > c[2]!) {
                c[0] = baseKm;
                c[1] = topKm;
                c[2] = k;
                c[10] = 0.8;
                c[15] = s.cover * fill;
              }
            }
          }
        }
      }
      cols.set(c, (j * size + i) * 24);
    }
  }

  const slopeDen = 2 * texelKm;
  const topLowAt = (x: number, y: number) => {
    const o = (Math.max(0, Math.min(size - 1, y)) * size + Math.max(0, Math.min(size - 1, x))) * 24;
    return cols[o + 2]! > 0 ? cols[o + 1]! : cols[o]!;
  };
  const topHighAt = (x: number, y: number) => {
    const o = (Math.max(0, Math.min(size - 1, y)) * size + Math.max(0, Math.min(size - 1, x))) * 24;
    const hMid = cols[o + 5]! > 0 ? cols[o + 4]! : 0;
    const hHi = cols[o + 8]! > 0 ? cols[o + 7]! : 0;
    return Math.max(hMid, hHi);
  };
  const words = new Uint32Array(size * size * 8);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const idx = j * size + i;
      const o = idx * 24;
      cols[o + 16] = Math.max(-1.6, Math.min(1.6, (topLowAt(i + 1, j) - topLowAt(i - 1, j)) / slopeDen));
      cols[o + 17] = Math.max(-1.6, Math.min(1.6, (topLowAt(i, j + 1) - topLowAt(i, j - 1)) / slopeDen));
      cols[o + 18] = Math.max(-1.6, Math.min(1.6, (topHighAt(i + 1, j) - topHighAt(i - 1, j)) / slopeDen));
      cols[o + 19] = Math.max(-1.6, Math.min(1.6, (topHighAt(i, j + 1) - topHighAt(i, j - 1)) / slopeDen));
      packPageTexel(cols.subarray(o, o + 24), words, idx * 8);
    }
  }

  const lay = [0, 3, 12, 6];
  const spanLen = [8, 32, 128].reduce((sum, bl) => {
    const m = Math.floor(size / bl) + 1;
    return sum + m * m * 8;
  }, 0);
  const spans = new Float32Array(spanLen);
  let pos = 0;
  for (const bl of [8, 32, 128]) {
    const m = Math.floor(size / bl) + 1;
    for (let bj = 0; bj < m; bj++) {
      for (let bi = 0; bi < m; bi++) {
        for (let k = 0; k < 4; k++) {
          const l = lay[k]!;
          let lo = 1e6;
          let hi = -1e6;
          const y0 = Math.max(0, bj * bl - 1);
          const y1 = Math.min(size - 1, (bj + 1) * bl);
          const x0 = Math.max(0, bi * bl - 1);
          const x1 = Math.min(size - 1, (bi + 1) * bl);
          for (let y = y0; y <= y1; y++) {
            for (let x = x0; x <= x1; x++) {
              const o = (y * size + x) * 24;
              if (cols[o + l + 2]! > 0) {
                lo = Math.min(lo, cols[o + l]!);
                hi = Math.max(hi, cols[o + l + 1]!);
              }
            }
          }
          spans[pos++] = lo;
          spans[pos++] = hi;
        }
      }
    }
  }
  return { page: { c: unit(up), halfKm: clampedHalf, size, words, spans }, laid: read?.flat() ?? even };
}

function sphereOffset(up: Vector3, east: Vector3, north: Vector3, radiusKm: number, eKm: number, nKm: number): Vector3 {
  const dist = Math.hypot(eKm, nKm);
  if (dist < 1e-9) return unit(up);
  const a = dist / radiusKm;
  const k = Math.sin(a) / dist;
  return unit(add(add(scale(up, Math.cos(a)), east, eKm * k), north, nKm * k));
}

function rasterizePuffGroup(
  up: Vector3,
  east: Vector3,
  north: Vector3,
  radiusKm: number,
  puffs: readonly CloudPuffInput[],
): CloudVoxInput {
  let minE = Infinity, maxE = -Infinity, minN = Infinity, maxN = -Infinity, maxTop = 0;
  for (const p of puffs) {
    minE = Math.min(minE, p.eastM - p.radiusM);
    maxE = Math.max(maxE, p.eastM + p.radiusM);
    minN = Math.min(minN, p.northM - p.radiusM);
    maxN = Math.max(maxN, p.northM + p.radiusM);
    maxTop = Math.max(maxTop, p.heightM + p.radiusM * Math.max(p.squash, 1));
  }
  const cE = 0.5 * (minE + maxE) * 1e-3;
  const cN = 0.5 * (minN + maxN) * 1e-3;
  const spanKm = Math.max(maxE - minE, maxN - minN) * 1e-3;
  const halfKm = Math.max(spanKm * 0.5 + 0.6, 1.4);
  const nx = 32;
  const cellKm = (2 * halfKm) / nx;
  const topKm = maxTop * 1e-3 + 2 * cellKm;
  const nz = Math.max(16, Math.min(48, Math.ceil(topKm / cellKm) + 2));
  const total = nx * nx * nz;
  const depth = new Float32Array(total).fill(-1e6);
  const dry = new Float32Array(total).fill(0);
  const foot = new Float32Array(nx * nx).fill(1e6);

  const center = sphereOffset(up, east, north, radiusKm, cE, cN);
  const s = Math.hypot(center[0], center[1]);
  const ve: Vector3 = s < 1e-9 ? [1, 0, 0] : [-center[1] / s, center[0] / s, 0];
  const vn = cross(center, ve);

  const localPuffs = puffs.map(p => {
    const dir = sphereOffset(up, east, north, radiusKm, p.eastM * 1e-3, p.northM * 1e-3);
    const eKm = (dir[0] * ve[0] + dir[1] * ve[1] + dir[2] * ve[2]) * radiusKm;
    const nKm = (dir[0] * vn[0] + dir[1] * vn[1] + dir[2] * vn[2]) * radiusKm;
    const zKm = p.heightM * 1e-3;
    const rKm = Math.max(p.radiusM * 1e-3, cellKm * 0.6);
    const sq = Math.max(p.squash, 0.25);
    const baseKm = p.baseM * 1e-3;
    const dryEff = p.extScale < 0.99
      ? Math.max(p.dry, Math.min(0.70, 0.72 - 0.24 * Math.sqrt(Math.max(p.extScale, 0.01))))
      : p.dry;
    return { eKm, nKm, zKm, rKm, sq, baseKm, dryEff };
  });

  for (let k = 0; k < nz; k++) {
    const z = k * cellKm;
    for (let j = 0; j < nx; j++) {
      const y = (j + 0.5) * cellKm - halfKm;
      for (let i = 0; i < nx; i++) {
        const x = (i + 0.5) * cellKm - halfKm;
        let best = -1e6;
        let bestDry = 0;
        for (const p of localPuffs) {
          const d = p.rKm - Math.hypot(x - p.eKm, y - p.nKm, (z - p.zKm) / p.sq);
          if (d > best) {
            best = d;
            bestDry = p.dryEff;
          }
          if (d > -2 * cellKm) {
            const idx2 = j * nx + i;
            if (p.baseKm < foot[idx2]!) foot[idx2] = p.baseKm;
          }
        }
        const idx = (k * nx + j) * nx + i;
        depth[idx] = best;
        dry[idx] = bestDry;
      }
    }
  }
  for (let i = 0; i < nx * nx; i++) {
    if (foot[i]! > 1e5) foot[i] = localPuffs[0]?.baseKm ?? 1;
  }

  const rawPairs = new Float32Array(total * 2);
  for (let i = 0; i < total; i++) {
    rawPairs[i * 2] = Math.max(-halfKm * 2, Math.min(halfKm * 2, depth[i]!));
    rawPairs[i * 2 + 1] = dry[i]!;
  }
  return { c: center, halfKm, nx, nz, cellKm, rawPairs, foot };
}

function buildVoxFromPuffs(
  up: Vector3,
  east: Vector3,
  north: Vector3,
  radiusKm: number,
  puffs: readonly CloudPuffInput[],
): CloudVoxInput[] {
  if (!puffs.length) return [];
  let minE = Infinity, maxE = -Infinity, minN = Infinity, maxN = -Infinity;
  for (const p of puffs) {
    minE = Math.min(minE, p.eastM); maxE = Math.max(maxE, p.eastM);
    minN = Math.min(minN, p.northM); maxN = Math.max(maxN, p.northM);
  }
  const spanE = maxE - minE, spanN = maxN - minN;
  if (Math.max(spanE, spanN) > 12000 && puffs.length >= 2) {
    const splitE = spanE >= spanN;
    const mid = splitE ? 0.5 * (minE + maxE) : 0.5 * (minN + maxN);
    const a: CloudPuffInput[] = [];
    const b: CloudPuffInput[] = [];
    for (const p of puffs) {
      if ((splitE ? p.eastM : p.northM) <= mid) a.push(p);
      else b.push(p);
    }
    const out: CloudVoxInput[] = [];
    if (a.length) out.push(rasterizePuffGroup(up, east, north, radiusKm, a));
    if (b.length) out.push(rasterizePuffGroup(up, east, north, radiusKm, b));
    return out;
  }
  return [rasterizePuffGroup(up, east, north, radiusKm, puffs)];
}

function buildFogAndRelief(
  up: Vector3,
  fog: CloudFogGridInput,
): { relief: CloudReliefInput; fog: CloudFogInput } {
  const nx = Math.max(8, fog.dimX);
  const halfKm = Math.max(fog.sizeEastM, fog.sizeNorthM) * 0.5e-3;
  const h = new Float32Array(nx * nx);
  const mat = new Float32Array(nx * nx * 3);
  const d = new Float32Array(nx * nx * 5);
  let hiKm = 0.05;
  for (let j = 0; j < nx; j++) {
    const sy = Math.min(fog.dimY - 1, Math.floor((j * fog.dimY) / nx));
    for (let i = 0; i < nx; i++) {
      const sx = Math.min(fog.dimX - 1, Math.floor((i * fog.dimX) / nx));
      const src = (sy * fog.dimX + sx) * 8;
      const gKm = (fog.cells[src] ?? 0) * 1e-3;
      const depKm = Math.max(0, (fog.cells[src + 1] ?? 0) * 1e-3);
      const uMS = fog.cells[src + 2] ?? fog.windEastMS;
      const vMS = fog.cells[src + 3] ?? fog.windNorthMS;
      const lidKm = (fog.cells[src + 4] ?? (gKm * 1e3 + depKm * 1e3)) * 1e-3;
      const slopeKm = Math.max(0.01, (fog.cells[src + 5] ?? 20) * 1e-3);
      const idx = j * nx + i;
      h[idx] = gKm;
      if (gKm > hiKm) hiKm = gKm;
      d[idx * 5] = depKm;
      d[idx * 5 + 1] = uMS;
      d[idx * 5 + 2] = vMS;
      d[idx * 5 + 3] = lidKm;
      d[idx * 5 + 4] = slopeKm;
    }
  }
  const top: Float32Array[] = [];
  let prev = h;
  let m = nx;
  while (m > 4) {
    const nm = Math.ceil(m / 2);
    const next = new Float32Array(nm * nm);
    for (let j = 0; j < nm; j++) {
      for (let i = 0; i < nm; i++) {
        let best = -1e9;
        for (let dj = 0; dj < 2; dj++) for (let di = 0; di < 2; di++) {
          const y = Math.min(m - 1, j * 2 + dj);
          const x = Math.min(m - 1, i * 2 + di);
          best = Math.max(best, prev[y * m + x]!);
        }
        next[j * nm + i] = best;
      }
    }
    top.push(next);
    prev = next;
    m = nm;
  }
  const nb = Math.max(1, Math.ceil(nx / 8));
  const span = new Float32Array(nb * nb).fill(-1);
  for (let j = 0; j < nx; j++) {
    for (let i = 0; i < nx; i++) {
      const idx = j * nx + i;
      const roof = Math.max(h[idx]!, 0) + 1.45 * d[idx * 5]! + 0.01;
      if (d[idx * 5]! > 0.0008) {
        const bi = Math.min(nb - 1, i >> 3);
        const bj = Math.min(nb - 1, j >> 3);
        span[bj * nb + bi] = Math.max(span[bj * nb + bi]!, roof);
      }
    }
  }
  const nl = 9;
  const sun = new Float32Array(nx * nx * nl);
  const kExt = fog.extPerM * 1e3;
  for (let idx = 0; idx < nx * nx; idx++) {
    const dep = d[idx * 5]!;
    if (dep <= 0.0008) continue;
    for (let l = 0; l < nl; l++) {
      const remain = Math.max(0, 1 - (l + 0.15) / nl);
      sun[idx * nl + l] = kExt * dep * remain;
    }
  }
  return {
    relief: { c: unit(up), halfKm, nx, hiKm: hiKm + 0.05, h, mat, top },
    fog: {
      nx, nb, q: 1, day: 0, steam: 0, k: kExt, clock: fog.clockH,
      wind: [fog.windEastMS, fog.windNorthMS], d, span, sun,
    },
  };
}

export function packCloudVolume(input: CloudVolumeInput): VolumeBoundRecord {
  if (input.sky) {
    return packSkyVolumeBound({
      sky: input.sky,
      leastM: input.leastM,
      sizeM: input.sizeM,
      up: input.up,
      minStepM: input.minStepM,
      maxSteps: input.maxSteps,
      lamps: input.lamps,
      lightGrid: input.lightGrid,
      airData: input.airData,
      seaSurface: input.seaSurface,
      sunDisc: input.sunDisc,
      sphereGround: input.sphereGround,
      slot: input.slot,
    });
  }

  const hasClouds = input.puffs.length > 0 || input.sheets.length > 0 || Boolean(input.sheetsAt) || Boolean(input.fog);
  if (!hasClouds) {
    return {
      leastM: input.leastM,
      sizeM: input.sizeM,
      maxExtinctionPerM: 0,
      maxEmissionPerM: 0,
      minStepM: input.minStepM,
      up: input.up,
      surfaceM: input.surfaceM,
      recordFirst: 0,
      recordCount: 1,
      lamps: input.lamps,
      lightGrid: input.lightGrid,
      airData: input.airData,
      flags: skyVolumeFlags(input, false),
      maxSteps: input.maxSteps ?? 192,
      slot: input.slot,
      extras: [new Float32Array(4), new Float32Array(4), new Float32Array(4), new Float32Array(4), new Float32Array(4)],
    };
  }

  const radiusKm = input.surfaceM * 1e-3;
  // source: OURS, the arc from the middle of a box to its farthest corner, so that no ray in the box misses the page
  const cornerKm = Math.hypot(...input.sizeM) * 0.5e-3, halfKm = 2 * radiusKm * Math.asin(Math.min(1, cornerKm / (2 * radiusKm)));
  const drawn = input.sheets.length || input.sheetsAt ? buildPageFromSheets(input.up, radiusKm, halfKm, input.sheets, input.sheetsAt) : undefined;
  const vox = buildVoxFromPuffs(input.up, input.east, input.north, radiusKm, input.puffs);
  const fogPair = input.fog ? buildFogAndRelief(input.up, input.fog) : undefined;
  const starDir = input.lamps[0]?.direction ?? input.up;

  let maxExt = vox.length > 0 ? 0.14 : 0;
  let maxTopKm = 2.0;
  for (const v of vox) maxTopKm = Math.max(maxTopKm, (v.nz - 1) * v.cellKm + 0.5);
  if (input.fog && input.fog.extPerM > 0) maxExt = Math.max(maxExt, input.fog.extPerM);
  for (const s of drawn?.laid ?? []) {
    maxTopKm = Math.max(maxTopKm, s.topM * 1e-3 + 0.5);
    if (s.kind === 0 || s.kind === 2) maxExt = Math.max(maxExt, s.extPerM * 1.4);
    else if (s.kind === 1) maxExt = Math.max(maxExt, s.extPerM * 2.0);
    else maxExt = Math.max(maxExt, 0.09);
  }

  const volume = packSkyVolumeBound({
    sky: {
      radiusKm,
      topKm: Math.min(Math.max(maxTopKm + 2.0, 4.0), 19.0),
      hours: 48,
      eyeDir: input.up,
      flowKmH: [0, 0, 0],
      starDir,
      quality: 1,
      lean: true,
      drawClouds: true,
      shafts: false,
      billowSide: COMPACT_BILLOW_SIDE,
      sheets: drawn ? [drawn.page] : [],
      billows: compactBillows(),
      vox,
      fog: fogPair?.fog,
      relief: fogPair?.relief,
    },
    leastM: input.leastM,
    sizeM: input.sizeM,
    up: input.up,
    minStepM: input.minStepM,
    maxSteps: input.maxSteps ?? 400,
    maxExtinctionPerM: maxExt,
    lamps: input.lamps,
    lightGrid: input.lightGrid,
    airData: input.airData,
    seaSurface: input.seaSurface,
    sunDisc: input.sunDisc,
    sphereGround: input.sphereGround,
    slot: input.slot,
  });
  return { ...volume, sharedBillows: true };
}

interface DenseGrid {
  readonly up: Vector3;
  readonly halfM: number;
  readonly lowM: number;
  readonly topM: number;
  readonly cellM: number;
  extinctionPerKm(eastM: number, northM: number, heightM: number): number;
}

function freeWays(filled: Uint8Array, nx: number, nz: number): Float32Array {
  const ways = Float32Array.from(filled, full => full ? 0 : 1e3), at = (i: number, j: number, k: number) => (k * nx + j) * nx + i;
  // source: Borgefors (1986), two sweeps over the cells already passed give the way to the nearest full one along sides and corners
  for (const way of [1, -1]) {
    const order = (n: number) => Array.from({ length: n }, (_, i) => way > 0 ? i : n - 1 - i), across = order(nx);
    for (const k of order(nz)) for (const j of across) for (const i of across) {
      let least = ways[at(i, j, k)]!;
      for (let step = 0; step < 13 && least > 0; step++) {
        const x = i + way * (step % 3 - 1), y = j + way * (Math.floor(step / 3) % 3 - 1), z = k + way * (Math.floor(step / 9) - 1);
        if (x >= 0 && y >= 0 && z >= 0 && x < nx && y < nx && z < nz) least = Math.min(least, 1 + ways[at(x, y, z)]!);
      }
      ways[at(i, j, k)] = least;
    }
  }
  return ways;
}

function denseBlock({ up, halfM, lowM, topM, cellM, extinctionPerKm }: DenseGrid): CloudVoxInput {
  const nx = Math.ceil(2 * halfM / cellM) + 4, nz = Math.ceil((topM - lowM) / cellM) + 3, halfKm = nx * cellM / 2000;
  const rawPairs = new Float32Array(2 * nx * nx * nz), filled = new Uint8Array(nx * nx * nz);
  for (let k = 0, o = 0; k < nz; k++) for (let j = 0; j < nx; j++) for (let i = 0; i < nx; i++, o++) {
    const perKm = extinctionPerKm((i + 0.5 - nx / 2) * cellM, (j + 0.5 - nx / 2) * cellM, lowM + k * cellM);
    rawPairs[2 * o] = perKm;
    filled[o] = Number(perKm > 0);
  }
  freeWays(filled, nx, nz).forEach((cells, o) => { rawPairs[2 * o + 1] = Math.max(0, cells - 1) * cellM * 1e-3; });
  return { c: up, halfKm, nx, nz, cellKm: cellM * 1e-3, rawPairs, foot: new Float32Array(nx * nx), dense: true };
}

// source: OURS, every box that cuts a small cloud reads one block of all of it, so that no joint can show
export function packDenseVolume(grid: DenseGrid, radiusM: number, box: { readonly leastM: Vector3; readonly sizeM: Vector3 }, star: Vector3): VolumeBoundRecord {
  const block = denseBlock(grid), most = block.rawPairs.reduce((top, x, i) => i % 2 ? top : Math.max(top, x), 0);
  return { ...packSkyVolumeBound({
    sky: { radiusKm: (radiusM + grid.lowM) * 1e-3, topKm: (block.nz - 1) * block.cellKm, hours: 48, eyeDir: grid.up, flowKmH: [0, 0, 0], starDir: star, quality: 1, lean: true, drawClouds: true, shafts: false,
      billowSide: COMPACT_BILLOW_SIDE, sheets: [], billows: compactBillows(), vox: [block] },
    ...box, up: grid.up, minStepM: 0, maxExtinctionPerM: 2 * most * 1e-3, lamps: [],
  }), sharedBillows: true };
}
