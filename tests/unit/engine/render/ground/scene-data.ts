// source: photo-real/src/{rock,valley,air}.rs

import type { Vec3 } from '../../../../../src/core/physics/frames/coordinates';
import {
  AIR_MS_H,
  AIR_MS_W,
  AIR_SKY_H,
  AIR_SKY_W,
  AIR_TR_H,
  AIR_TR_W,
  buildAirTables,
  type AirTables,
} from './air-lut';
import {
  buildCarbonateStrata,
  prBit,
  prCrest2,
  prFbm,
  prGradNoise,
  prHash,
  prRidge,
  prSmooth,
  type CarbonateStrata,
} from './strata';
import type { GroundWorldRecord } from './records';

export interface WallSheetSpec {
  readonly foot: readonly (readonly [number, number])[];
  readonly seed: number;
  readonly topM: number;
  readonly dip: number;
  readonly apron: number;
  readonly baseM: number;
  readonly snowBias: number;
  readonly spur: number;
  readonly lean: number;
  readonly gap?: number;
}

export interface WallCouloir {
  readonly atX: number;
  readonly atY: number;
  readonly s: number;
  readonly w: number;
  readonly a: number;
  readonly cone: number;
  readonly sBits: number;
}

export interface BuiltWallSheet {
  readonly spec: WallSheetSpec;
  readonly strata: CarbonateStrata;
  readonly pts: readonly (readonly [number, number])[];
  readonly cum: readonly number[];
  readonly lenM: number;
  readonly cuts: readonly WallCouloir[];
  readonly parts: readonly { cx: number; cy: number; r: number; from: number }[];
  readonly splineCount: number;
  readonly splinePosNorm: Float32Array;
  readonly splineMeta: Float32Array;
  readonly colStrideVec4: number;
  readonly colCum: Float32Array;
  readonly macroW: number;
  readonly macroH: number;
  readonly macroZMax: number;
  readonly maxCrestM: number;
  readonly macroGrid: Float32Array;
  readonly bbox: readonly [number, number, number, number];
}

const f32Bits = new Float32Array(1);
const u32Bits = new Uint32Array(f32Bits.buffer);

function floatBitsOf(x: number): number {
  f32Bits[0] = x;
  return u32Bits[0]!;
}

function u32AsFloat(u: number): number {
  u32Bits[0] = u >>> 0;
  return f32Bits[0]!;
}

function smax(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + h * h * k * 0.25;
}

function placeOnPolyline(
  pts: readonly (readonly [number, number])[],
  cum: readonly number[],
  lenM: number,
  sIn: number,
): [number, number, number, number] {
  const s = Math.max(0, Math.min(lenM, sIn));
  let lo = 0;
  let hi = cum.length;
  while (lo < hi) {
    const m = (lo + hi) >>> 1;
    if (cum[m]! <= s) lo = m + 1;
    else hi = m;
  }
  const i = Math.max(1, Math.min(pts.length - 1, lo));
  const a = pts[i - 1]!;
  const b = pts[i]!;
  const l = Math.max(cum[i]! - cum[i - 1]!, 1e-6);
  const t = (s - cum[i - 1]!) / l;
  const normAt = (kRaw: number): [number, number] => {
    const k = Math.max(1, Math.min(pts.length - 2, kRaw));
    const p0 = pts[k - 1]!;
    const p1 = pts[k + 1]!;
    const nx = p1[1] - p0[1];
    const ny = p0[0] - p1[0];
    const nl = Math.hypot(nx, ny) || 1;
    return [nx / nl, ny / nl];
  };
  const n0 = normAt(i - 1);
  const n1 = normAt(i);
  const nx = n0[0] + (n1[0] - n0[0]) * t;
  const ny = n0[1] + (n1[1] - n0[1]) * t;
  const nl = Math.hypot(nx, ny) || 1;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, nx / nl, ny / nl];
}

export function buildWallSheet(spec: WallSheetSpec): BuiltWallSheet {
  const { foot, seed, topM, dip, apron, spur, lean } = spec;
  const gap = spec.gap ?? 1.0;
  const pts: [number, number][] = [];
  const n = foot.length;
  const getPt = (i: number) => foot[Math.max(0, Math.min(n - 1, i))]!;
  for (let i = 0; i < n - 1; i++) {
    const a = getPt(i - 1), b = getPt(i), c = getPt(i + 1), d = getPt(i + 2);
    for (let k = 0; k < 24; k++) {
      const t = k / 24;
      const cr = (p0: number, p1: number, p2: number, p3: number) =>
        0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
      pts.push([cr(a[0], b[0], c[0], d[0]), cr(a[1], b[1], c[1], d[1])]);
    }
  }
  pts.push([foot[n - 1]![0], foot[n - 1]![1]]);

  const cum: number[] = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
  }
  const lenM = cum[cum.length - 1]!;

  const kScale = topM / 500;
  const cuts: WallCouloir[] = [];
  let sCur = 60;
  let ci = 0;
  while (sCur < lenM) {
    const h = prHash(ci, 5, 5, seed);
    const u1 = prBit(h, 1);
    const u2 = prBit(h, 2);
    const u3 = prBit(h, 3);
    const u4 = prBit(h, 4);
    const w = (9 + 46 * u1 ** 3) * kScale;
    const a = Math.min(26 + 100 * u2 ** 1.6, 20 + 2 * (9 + 46 * u1 ** 3)) * kScale;
    const cone = (30 + 95 * u3 ** 1.5) * Math.min(kScale, 1.6) * apron;
    const [px, py, nx, ny] = placeOnPolyline(pts, cum, lenM, sCur);
    cuts.push({ atX: px + nx * 14, atY: py + ny * 14, s: sCur, w, a, cone, sBits: floatBitsOf(sCur) });
    sCur += (45 - 150 * Math.log(1 - 0.97 * u4)) * kScale * gap;
    ci++;
  }

  const parts: { cx: number; cy: number; r: number; from: number }[] = [];
  for (let i = 1; i < pts.length; i += 12) {
    const end = Math.min(i + 12, pts.length);
    const mid = pts[i - 1 + (((end - (i - 1)) / 2) | 0)]!;
    let rad = 0;
    for (let j = i - 1; j < end; j++) {
      const d = Math.hypot(pts[j]![0] - mid[0], pts[j]![1] - mid[1]);
      if (d > rad) rad = d;
    }
    parts.push({ cx: mid[0], cy: mid[1], r: rad, from: i });
  }

  const strata = buildCarbonateStrata(seed, dip, -900, 3200, Math.max(topM / 560, 1) ** 0.8, lean);
  const unitCount = strata.units.length;
  const colStrideVec4 = Math.ceil(unitCount / 4);

  const crestAt = (s: number): number => {
    const r = prRidge(s / (520 * kScale), 0.5, 0.5, 0.42, 4, seed + 31);
    let t = topM * (0.72 + (0.24 + 0.10 * spur) * prGradNoise(s / (900 * kScale), 0.5, 0.5, seed + 30) + 0.34 * r)
      + 9 * kScale * prGradNoise(s / 24, 2, 0.5, seed + 32)
      + 3 * kScale * prGradNoise(s / 7, 3, 0.5, seed + 33);
    for (const c of cuts) {
      const x = Math.abs(s - c.s) / (c.w * 1.4);
      if (x < 1) t -= 0.30 * c.a * (1 - x) ** 2;
    }
    return t;
  };

  const splineCount = 192;
  const splinePosNorm = new Float32Array(splineCount * 4);
  const splineMeta = new Float32Array(splineCount * 4);
  const colCum = new Float32Array(splineCount * colStrideVec4 * 4);

  const macroW = 192;
  const macroH = 64;
  const macroZMax = topM * 1.75;
  const macroGrid = new Float32Array(macroW * macroH * 4);

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  let maxCrestM = 0;

  for (let si = 0; si < splineCount; si++) {
    const s = (si / (splineCount - 1)) * lenM;
    const [px, py, nx, ny] = placeOnPolyline(pts, cum, lenM, s);
    const crestM = crestAt(s);
    if (crestM > maxCrestM) maxCrestM = crestM;
    splinePosNorm[si * 4] = px;
    splinePosNorm[si * 4 + 1] = py;
    splinePosNorm[si * 4 + 2] = nx;
    splinePosNorm[si * 4 + 3] = ny;

    const colOff = si * colStrideVec4 * 4;
    let cAcc = 0;
    const tmpCum = new Float32Array(unitCount);
    for (let u = 0; u < unitCount; u++) {
      tmpCum[u] = cAcc;
      const unit = strata.units[u]!;
      const kMod = Math.exp(
        0.75 * prGradNoise(s / 170, u * 7.3, 0.5, seed + 50) +
        0.35 * prGradNoise(s / 45, u * 5.1, 0.5, seed + 51),
      );
      cAcc += unit.thick * kMod * Math.tan(1.5708 - unit.slope);
    }
    const deepAt = (z: number): number => {
      const y = z + dip * s;
      let lo = 0, hi = unitCount;
      while (lo < hi) {
        const m = (lo + hi) >>> 1;
        if (strata.units[m]!.z <= y) lo = m + 1;
        else hi = m;
      }
      const u = Math.max(1, lo) - 1;
      const unit = strata.units[u]!;
      const next = u + 1 < unitCount ? tmpCum[u + 1]! : tmpCum[u]! + unit.thick;
      return tmpCum[u]! + ((next - tmpCum[u]!) * (y - unit.z)) / unit.thick;
    };
    const d0 = deepAt(0);
    for (let u = 0; u < unitCount; u++) colCum[colOff + u] = tmpCum[u]! - d0;

    let dMin = Infinity;
    let dMax = -Infinity;
    for (let zi = 0; zi < macroH; zi++) {
      const z = (zi / (macroH - 1)) * macroZMax;
      const spurRib = kScale * (
        46 * spur * prFbm(s / (330 * kScale), z / (1100 * kScale), 0.5, 0.5, 0.05, seed + 60) +
        5 * prGradNoise(s / (31 * kScale), z / (190 * kScale), 0.5, seed + 61) -
        (12 + 64 * prSmooth(-0.4, 0.5, prGradNoise(s / (230 * kScale), 3.5, 0.5, seed + 83))) *
          (prCrest2(
            s / (105 * kScale) + 1.1 * prGradNoise(s / (310 * kScale), 0.5, 0.5, seed + 84) + 0.3 * prGradNoise(s / (60 * kScale), z / (60 * kScale), 0.5, seed + 82),
            z / (260 * kScale),
            seed + 80,
          ) - 0.3) -
        13 * (prCrest2(s / (36 * kScale), z / (75 * kScale), seed + 81) - 0.3)
      );
      let dCut = 0;
      let chute = 0;
      for (const q of cuts) {
        const r = (
          s - q.s
          - 34 * kScale * prGradNoise(z / (150 * kScale), q.s, 0.5, seed + 62)
          - 9 * kScale * prGradNoise(z / (38 * kScale), q.s, 0.5, seed + 73)
          - z * 0.55 * (prBit(q.sBits, 1) - 0.5)
        ) / (q.w * (0.55 + (0.9 * z) / topM));
        const ax = Math.abs(r);
        if (ax < 1.6) {
          const v = (1 - ax / 1.6) ** 1.4;
          dCut += q.a * v * (0.25 + (1.1 * z) / topM);
          chute = Math.max(chute, 1 - ax * 1.8);
        }
      }
      const dMacro = spurRib + dCut;
      const dTot = deepAt(z) - d0 + dMacro;
      if (z <= crestM + 40) {
        if (dTot < dMin) dMin = dTot;
        if (dTot > dMax) dMax = dTot;
      }
      const mo = (zi * macroW + si) * 4;
      macroGrid[mo] = dMacro;
      macroGrid[mo + 1] = chute;
      macroGrid[mo + 2] = dTot;
      macroGrid[mo + 3] = 0;
    }
    if (!Number.isFinite(dMin)) { dMin = -100; dMax = 400; }
    splineMeta[si * 4] = crestM;
    splineMeta[si * 4 + 1] = dMin - 18;
    splineMeta[si * 4 + 2] = dMax + 24;
    splineMeta[si * 4 + 3] = s;

    for (const dTest of [dMin - 40, 0, dMax + 600]) {
      const qx = px + nx * dTest;
      const qy = py + ny * dTest;
      if (qx < minX) minX = qx;
      if (qx > maxX) maxX = qx;
      if (qy < minY) minY = qy;
      if (qy > maxY) maxY = qy;
    }
  }

  return {
    spec,
    strata,
    pts,
    cum,
    lenM,
    cuts,
    parts,
    splineCount,
    splinePosNorm,
    splineMeta,
    colStrideVec4,
    colCum,
    macroW,
    macroH,
    macroZMax,
    maxCrestM,
    macroGrid,
    bbox: [minX - 60, maxX + 60, minY - 60, maxY + 60],
  };
}

export function nearWallSheet(w: BuiltWallSheet, x: number, y: number): [number, number] {
  let bestD2 = 1e30;
  let bestS = 0;
  let bestSign = 1;
  for (const part of w.parts) {
    const l = Math.hypot(x - part.cx, y - part.cy) - part.r;
    if (l > 0 && l * l > bestD2) continue;
    const stop = Math.min(part.from + 12, w.pts.length);
    for (let i = part.from; i < stop; i++) {
      const a = w.pts[i - 1]!;
      const b = w.pts[i]!;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const l2 = dx * dx + dy * dy;
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / Math.max(l2, 1e-8)));
      const qx = x - a[0] - dx * t;
      const qy = y - a[1] - dy * t;
      const d2 = qx * qx + qy * qy;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestS = w.cum[i - 1]! + t * Math.sqrt(l2);
        bestSign = -(qx * dy - qy * dx) >= 0 ? 1 : -1;
      }
    }
  }
  return [bestS, Math.sqrt(bestD2) * bestSign];
}

export function wallTalusHeightM(w: BuiltWallSheet, x: number, y: number, distOut: number): number {
  let h = w.spec.apron * (48 + 34 * prGradNoise(x / 170, y / 170, 0.5, w.spec.seed + 40)) - 0.70 * (distOut + 12);
  for (const c of w.cuts) {
    const e = 2.35 * c.cone;
    const dx = x - c.atX;
    const dy = y - c.atY;
    if (dx * dx + dy * dy < e * e * 1.4) {
      const l = Math.sqrt(dx * dx + dy * dy + 60);
      const r = l * (1 + 0.10 * prGradNoise((dx / l) * 2.5, (dy / l) * 2.5, c.s, w.spec.seed + 41));
      const g = Math.max(1 - r / e, 0);
      if (g > 0) h = smax(h, c.cone * g ** 1.65 - 40 * prSmooth(0.28, 0, g), 9);
    }
  }
  return h;
}

export interface PackedSceneDataOptions {
  readonly walls?: readonly BuiltWallSheet[];
  readonly airAltM?: number;
  readonly skyAltM?: number;
  readonly groundAltM?: number;
  readonly whiteBalance?: number;
  readonly filmGain?: number;
  readonly filmMode?: 'photo' | 'aces';
  readonly mieSeaRgb?: readonly [number, number, number];
  readonly mieAbsRgb?: readonly [number, number, number];
  readonly ozoneScale?: number;
  readonly groundAlbedo?: number;
}

export function packGroundSceneData(
  world: GroundWorldRecord,
  options: PackedSceneDataOptions = {},
): Float32Array<ArrayBuffer> {
  const walls = options.walls ?? [];
  const hasAir = world.light.airScaleM > 0 && !world.light.airlessHapke;
  let air: AirTables | undefined;
  if (hasAir) {
    const altM = options.airAltM ?? 0;
    const sun = world.light.sunDir;
    const sl = Math.hypot(sun[0], sun[1], sun[2]) || 1;
    const sunUnit: Vec3 = [sun[0] / sl, sun[1] / sl, sun[2] / sl];
    air = buildAirTables({
      radiusM: world.radiusM > 0 ? world.radiusM : 6.36e6,
      altM,
      skyAltM: options.skyAltM ?? altM,
      groundAltM: options.groundAltM ?? altM,
      sunDir: sunUnit,
      starFlux: [1, 1, 1],
      rayleighSea: world.light.rayleighPerM,
      airScaleM: world.light.airScaleM,
      hazeExtAtAlt: Math.max(world.light.hazeExtPerM, 1e-7),
      hazeScaleM: Math.max(world.light.hazeScaleM, 200),
      mieG: world.light.mieG,
      mieSeaRgb: options.mieSeaRgb,
      mieAbsRgb: options.mieAbsRgb,
      ozoneScale: options.ozoneScale,
      groundAlbedo: options.groundAlbedo,
    });
  }

  let totalVec4 = 9;
  const airTrOff = air ? totalVec4 : 0;
  if (air) totalVec4 += AIR_TR_W * AIR_TR_H;
  const airMsOff = air ? totalVec4 : 0;
  if (air) totalVec4 += AIR_MS_W * AIR_MS_H;
  const airSkyOff = air ? totalVec4 : 0;
  if (air) totalVec4 += AIR_SKY_W * AIR_SKY_H;

  const wallHeadsOff = totalVec4;
  totalVec4 += walls.length * 6;

  interface WallOffs {
    unitOff: number;
    bedOff: number;
    splineOff: number;
    colOff: number;
    macroOff: number;
  }
  const wallOffs: WallOffs[] = [];
  for (const w of walls) {
    const unitOff = totalVec4;
    totalVec4 += w.strata.units.length * 2;
    const bedOff = totalVec4;
    totalVec4 += w.strata.beds.length;
    const splineOff = totalVec4;
    totalVec4 += w.splineCount * 2;
    const colOff = totalVec4;
    totalVec4 += w.splineCount * w.colStrideVec4;
    const macroOff = totalVec4;
    totalVec4 += w.macroW * w.macroH;
    wallOffs.push({ unitOff, bedOff, splineOff, colOff, macroOff });
  }

  const out = new Float32Array(Math.max(totalVec4, 9) * 4);
  const put4 = (idx: number, x: number, y: number, z: number, w: number) => {
    const o = idx * 4;
    out[o] = x; out[o + 1] = y; out[o + 2] = z; out[o + 3] = w;
  };
  const filmModeFlag = options.filmMode === 'aces' ? 1 : 0;

  put4(0, u32AsFloat(airTrOff), u32AsFloat(airMsOff), u32AsFloat(airSkyOff), u32AsFloat(walls.length));
  put4(
    1,
    u32AsFloat(wallHeadsOff),
    u32AsFloat((AIR_TR_H << 16) | AIR_TR_W),
    u32AsFloat((AIR_MS_H << 16) | AIR_MS_W),
    u32AsFloat((AIR_SKY_H << 16) | AIR_SKY_W),
  );

  if (air) {
    put4(2, air.rayleighSea[0], air.rayleighSea[1], air.rayleighSea[2], air.airScaleM);
    put4(3, air.mieSea[0], air.mieSea[1], air.mieSea[2], air.hazeScaleM);
    put4(4, air.altM, air.mieAbsSea, air.mieG, air.radiusM);
    put4(5, air.evenSky[0], air.evenSky[1], air.evenSky[2], world.light.cirrus);
    put4(6, world.light.sunFlux[0], world.light.sunFlux[1], world.light.sunFlux[2], options.whiteBalance ?? 0.75);
    // source: photo-real/src/draw.rs (save): light on flat open ground for white balance
    const sunMu = Math.max(world.light.sunDir[2], 0.05);
    const ty = Math.min(Math.sqrt(air.altM / 8.0e4) * (AIR_TR_H - 1), AIR_TR_H - 1.001);
    const tx = Math.max(0, Math.min((Math.sqrt(sunMu) * 0.5 + 0.5) * (AIR_TR_W - 1), AIR_TR_W - 1.001));
    const ti = Math.floor(tx), tj = Math.floor(ty);
    const trO = (tj * AIR_TR_W + ti) * 4;
    const gr = world.light.sunFlux[0] * air.tr[trO]! * sunMu + air.evenSky[0] * world.light.sunFlux[0] * Math.PI;
    const gg = world.light.sunFlux[1] * air.tr[trO + 1]! * sunMu + air.evenSky[1] * world.light.sunFlux[1] * Math.PI;
    const gb = world.light.sunFlux[2] * air.tr[trO + 2]! * sunMu + air.evenSky[2] * world.light.sunFlux[2] * Math.PI;
    const gLum = Math.max(0.2126 * gr + 0.7152 * gg + 0.0722 * gb, 1e-6);
    put4(7, gr / gLum, gg / gLum, gb / gLum, options.filmGain ?? world.light.exposure);
    put4(8, filmModeFlag, air.mieAbsRgb[0], air.mieAbsRgb[1], air.mieAbsRgb[2]);

    out.set(air.tr, airTrOff * 4);
    out.set(air.ms, airMsOff * 4);
    out.set(air.sky, airSkyOff * 4);
  } else {
    put4(6, world.light.sunFlux[0], world.light.sunFlux[1], world.light.sunFlux[2], 0);
    put4(7, 1, 1, 1, options.filmGain ?? world.light.exposure);
    put4(8, filmModeFlag, 0, 0, 0);
  }

  for (let wi = 0; wi < walls.length; wi++) {
    const w = walls[wi]!;
    const o = wallOffs[wi]!;
    const ho = wallHeadsOff + wi * 6;
    put4(ho, w.bbox[0], w.bbox[1], w.bbox[2], w.bbox[3]);
    put4(ho + 1, w.lenM, w.spec.baseM, w.spec.topM, w.spec.dip);
    put4(ho + 2, w.spec.snowBias, w.maxCrestM, w.spec.lean, u32AsFloat(w.spec.seed));
    put4(ho + 3, u32AsFloat(o.unitOff), u32AsFloat(w.strata.units.length), u32AsFloat(o.bedOff), u32AsFloat(w.strata.beds.length));
    put4(ho + 4, u32AsFloat(o.splineOff), u32AsFloat(w.splineCount), u32AsFloat(o.colOff), u32AsFloat(w.colStrideVec4));
    put4(ho + 5, u32AsFloat(o.macroOff), u32AsFloat(w.macroW), u32AsFloat(w.macroH), w.macroZMax);

    for (let u = 0; u < w.strata.units.length; u++) {
      const un = w.strata.units[u]!;
      put4(o.unitOff + u * 2, un.z, un.thick, un.slope, un.bed);
      put4(o.unitOff + u * 2 + 1, un.hard, u32AsFloat(un.kind), 0, 0);
    }
    for (let b = 0; b < w.strata.beds.length; b++) {
      const bd = w.strata.beds[b]!;
      put4(o.bedOff + b, bd.z, bd.thick, u32AsFloat(bd.unit), u32AsFloat(bd.id));
    }
    for (let si = 0; si < w.splineCount; si++) {
      const so = (o.splineOff + si * 2) * 4;
      out[so] = w.splinePosNorm[si * 4]!;
      out[so + 1] = w.splinePosNorm[si * 4 + 1]!;
      out[so + 2] = w.splinePosNorm[si * 4 + 2]!;
      out[so + 3] = w.splinePosNorm[si * 4 + 3]!;
      out[so + 4] = w.splineMeta[si * 4]!;
      out[so + 5] = w.splineMeta[si * 4 + 1]!;
      out[so + 6] = w.splineMeta[si * 4 + 2]!;
      out[so + 7] = w.splineMeta[si * 4 + 3]!;
    }
    out.set(w.colCum, o.colOff * 4);
    out.set(w.macroGrid, o.macroOff * 4);
  }
  return out;
}
