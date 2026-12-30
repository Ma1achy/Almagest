import { add, clamp, cross, dot, unit, type Vector3 } from '../../../core/math/vec';
import { fresnel } from '../../../core/physics/light/fresnel.twin';
import { snellBend } from './optics';
import {
  morelMolecularPhasePerSr,
  spectralWaterTurnPerMSr,
  SPECTRAL_BAND_COUNT,
  type Spectral8,
  type SpectralWaterMedium,
} from './spectral-water';

export const FIELD_LAYERS = 26;
export const FIELD_POLAR_BINS = 16;
export const FIELD_AZIMUTH_BINS = 24;
export const FIELD_DIR_COUNT = FIELD_POLAR_BINS * FIELD_AZIMUTH_BINS;

export interface UnderwaterFieldTop {
  readonly sunInWater: Vector3;
  readonly sunIrradiance8: Spectral8;
  readonly skyRadiance8: (dirAirUpZ: Vector3) => Spectral8;
  readonly iceLidRadiance8?: Spectral8;
}

export interface UnderwaterLightField {
  readonly iceCovered: boolean;
  readonly depthLayersM: Float32Array;
  readonly polarBins: number;
  readonly azimuthBins: number;
  readonly turned8: Float32Array;
  readonly along8: Float32Array;
  readonly cube8: Float32Array;
  readonly turnRgbPerMSr: Float32Array;
  readonly turnedRgb: Float32Array;
  readonly alongRgb: Float32Array;
  readonly cubeRgb: Float32Array;
  readonly rounds: number;
  readonly water: SpectralWaterMedium;
}

function directionAt(idx: number, polarBins: number, azimuthBins: number): Vector3 {
  const c = -1 + (2 * (Math.floor(idx / azimuthBins) + 0.5)) / polarBins;
  const az = (2 * Math.PI * ((idx % azimuthBins) + 0.5)) / azimuthBins;
  const s = Math.sqrt(Math.max(0, 1 - c * c));
  return [s * Math.cos(az), s * Math.sin(az), c];
}

// source: 26-layer x 384-direction x 8-band discrete-ordinates underwater radiative transfer; underwater/planet-ocean/src/dive/field.rs Field::new().
export function solveUnderwaterLightField(
  water: SpectralWaterMedium,
  top: UnderwaterFieldTop,
  maxDepthM: number,
  floorAlbedo8: Spectral8,
  options: { readonly maxRounds?: number; readonly polarBins?: number; readonly azimuthBins?: number } = {},
): UnderwaterLightField {
  const layers = FIELD_LAYERS;
  const ups = options.polarBins ?? FIELD_POLAR_BINS;
  const turns = options.azimuthBins ?? FIELD_AZIMUTH_BINS;
  const dirCount = ups * turns;
  const bands = SPECTRAL_BAND_COUNT;
  const maxRounds = options.maxRounds ?? 60;

  const z = new Float32Array(layers);
  for (let k = 0; k < layers; k++) z[k] = maxDepthM * Math.pow(k / (layers - 1), 1.7);

  const dirs: Vector3[] = Array.from({ length: dirCount }, (_, o) => directionAt(o, ups, turns));
  const omega = (4 * Math.PI) / dirCount;
  const sunZ = Math.max(0.05, top.sunInWater[2]);

  const beam = new Float32Array(layers * bands);
  for (let k = 0; k < layers; k++) {
    const path = z[k]! / sunZ;
    for (let i = 0; i < bands; i++) {
      beam[k * bands + i] = Math.exp(-Math.min(60, water.wideExtinctionPerM[i]! * path));
    }
  }

  const pm = new Float32Array(dirCount * dirCount);
  const pd = new Float32Array(dirCount * dirCount);
  const keepWide = 1 - water.phase.forwardCutShare;
  const quadOffsets: readonly [number, number][] = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
  for (let a = 0; a < dirCount; a++) {
    const da = dirs[a]!;
    let sumM = 0;
    let sumD = 0;
    const row = a * dirCount;
    for (let b = 0; b < dirCount; b++) {
      const db = dirs[b]!;
      const c = dot(da, db);
      const vm = morelMolecularPhasePerSr(c) * omega;
      pm[row + b] = vm;
      sumM += vm;
      const eAxis = cross([0, 0, 1], unit([db[0], db[1], 1e-6]));
      const nAxis = cross(db, eAxis);
      let sDust = 0;
      for (const [qi, qj] of quadOffsets) {
        const pert = unit(add(add(db, eAxis, 0.065 * qi), nAxis, 0.065 * qj));
        sDust += 0.25 * water.phase.particulatePerSr(dot(da, pert));
      }
      const vd = sDust * omega;
      pd[row + b] = vd;
      sumD += vd;
    }
    const invM = sumM > 0 ? 1 / sumM : 0;
    const scaleD = sumD > 0 ? keepWide / sumD : 0;
    for (let b = 0; b < dirCount; b++) {
      pm[row + b]! *= invM;
      pd[row + b]! *= scaleD;
    }
  }

  const fromSun: Vector3 = [-top.sunInWater[0], -top.sunInWater[1], -top.sunInWater[2]];
  let tm = 0;
  let td = 0;
  for (let o = 0; o < dirCount; o++) {
    const c = dot(dirs[o]!, fromSun);
    tm += omega * morelMolecularPhasePerSr(c);
    td += omega * water.phase.particulatePerSr(c);
  }
  const normM = tm > 0 ? 1 / tm : 0;
  const normD = td > 0 ? keepWide / td : 0;

  const first = new Float32Array(layers * dirCount * bands);
  for (let o = 0; o < dirCount; o++) {
    const c = dot(dirs[o]!, fromSun);
    const mVal = morelMolecularPhasePerSr(c) * normM;
    const pVal = water.phase.particulatePerSr(c) * normD;
    for (let k = 0; k < layers; k++) {
      const dst = (k * dirCount + o) * bands;
      const bOff = k * bands;
      for (let i = 0; i < bands; i++) {
        first[dst + i] = (water.molecularPerM[i]! * mVal + water.particulatePerM[i]! * pVal) * top.sunIrradiance8[i]! * beam[bOff + i]!;
      }
    }
  }

  const skyIn = new Float32Array(dirCount * bands);
  const backRefl = new Float32Array(dirCount);
  const nWater = water.refractiveIndex;
  for (let o = 0; o < dirCount; o++) {
    const d = dirs[o]!;
    backRefl[o] = top.iceLidRadiance8 ? 0.6 : fresnel(Math.abs(d[2]), 1 / nWater);
    if (d[2] >= 0) continue;
    const dst = o * bands;
    if (top.iceLidRadiance8) {
      for (let i = 0; i < bands; i++) skyIn[dst + i] = top.iceLidRadiance8[i]!;
      continue;
    }
    const upDir: Vector3 = [-d[0], -d[1], -d[2]];
    const bend = snellBend(upDir, [0, 0, -1], nWater);
    if (!bend.totalInternalReflection) {
      const rAir: Vector3 = [bend.direction[0], bend.direction[1], Math.max(0.02, bend.direction[2])];
      const skyRad = top.skyRadiance8(rAir);
      const factor = (1 - fresnel(upDir[2], 1 / nWater)) * nWater * nWater;
      for (let i = 0; i < bands; i++) skyIn[dst + i] = skyRad[i]! * factor;
    }
  }

  const flipOf = new Int32Array(dirCount);
  for (let o = 0; o < dirCount; o++) {
    flipOf[o] = (ups - 1 - Math.floor(o / turns)) * turns + (o % turns);
  }

  const rad = new Float32Array(layers * dirCount * bands);
  const oldRad = new Float32Array(layers * dirCount * bands);
  const src = new Float32Array(first);
  const invWide = new Float32Array(bands);
  for (let i = 0; i < bands; i++) invWide[i] = 1 / Math.max(1e-9, water.wideExtinctionPerM[i]!);
  const bottomSun = new Float32Array(bands);
  for (let i = 0; i < bands; i++) bottomSun[i] = top.sunIrradiance8[i]! * beam[(layers - 1) * bands + i]! * top.sunInWater[2];

  let rounds = 0;
  const floorE = new Float32Array(bands);
  const transStep = new Float32Array(bands);
  const invPi = 1 / Math.PI;

  for (let r = 0; r < maxRounds; r++) {
    rounds = r + 1;
    oldRad.set(rad);

    floorE.set(bottomSun);
    const botBase = (layers - 1) * dirCount * bands;
    for (let q = 0; q < dirCount; q++) {
      const mz = dirs[q]![2];
      if (mz < 0) {
        const w = -mz * omega;
        const qOff = botBase + q * bands;
        for (let i = 0; i < bands; i++) floorE[i]! += oldRad[qOff + i]! * w;
      }
    }

    for (let o = 0; o < dirCount; o++) {
      const mu = dirs[o]![2];
      const absMu = Math.abs(mu);
      if (mu < 0) {
        const dst0 = o * bands;
        const skyOff = o * bands;
        const flOff = flipOf[o]! * bands;
        const bk = backRefl[o]!;
        for (let i = 0; i < bands; i++) rad[dst0 + i] = skyIn[skyOff + i]! + oldRad[flOff + i]! * bk;
        for (let k = 1; k < layers; k++) {
          const sPath = (z[k]! - z[k - 1]!) / absMu;
          for (let i = 0; i < bands; i++) transStep[i] = Math.exp(-Math.min(60, water.wideExtinctionPerM[i]! * sPath));
          const prevOff = ((k - 1) * dirCount + o) * bands;
          const curOff = (k * dirCount + o) * bands;
          for (let i = 0; i < bands; i++) {
            const t = transStep[i]!;
            rad[curOff + i] = rad[prevOff + i]! * t + 0.5 * (src[prevOff + i]! + src[curOff + i]!) * (1 - t) * invWide[i]!;
          }
        }
      } else {
        const dstBot = ((layers - 1) * dirCount + o) * bands;
        for (let i = 0; i < bands; i++) rad[dstBot + i] = floorE[i]! * floorAlbedo8[i]! * invPi;
        for (let k = layers - 2; k >= 0; k--) {
          const sPath = (z[k + 1]! - z[k]!) / absMu;
          for (let i = 0; i < bands; i++) transStep[i] = Math.exp(-Math.min(60, water.wideExtinctionPerM[i]! * sPath));
          const nextOff = ((k + 1) * dirCount + o) * bands;
          const curOff = (k * dirCount + o) * bands;
          for (let i = 0; i < bands; i++) {
            const t = transStep[i]!;
            rad[curOff + i] = rad[nextOff + i]! * t + 0.5 * (src[nextOff + i]! + src[curOff + i]!) * (1 - t) * invWide[i]!;
          }
        }
      }
    }

    const molB = water.molecularPerM;
    const partB = water.particulatePerM;
    for (let k = 0; k < layers; k++) {
      const layerOff = k * dirCount * bands;
      for (let a = 0; a < dirCount; a++) {
        const row = a * dirCount;
        const dst = layerOff + a * bands;
        let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0, s5 = 0, s6 = 0, s7 = 0;
        for (let b = 0; b < dirCount; b++) {
          const rM = pm[row + b]!;
          const rD = pd[row + b]!;
          const vOff = layerOff + b * bands;
          s0 += rad[vOff]! * (rM * molB[0]! + rD * partB[0]!);
          s1 += rad[vOff + 1]! * (rM * molB[1]! + rD * partB[1]!);
          s2 += rad[vOff + 2]! * (rM * molB[2]! + rD * partB[2]!);
          s3 += rad[vOff + 3]! * (rM * molB[3]! + rD * partB[3]!);
          s4 += rad[vOff + 4]! * (rM * molB[4]! + rD * partB[4]!);
          s5 += rad[vOff + 5]! * (rM * molB[5]! + rD * partB[5]!);
          s6 += rad[vOff + 6]! * (rM * molB[6]! + rD * partB[6]!);
          s7 += rad[vOff + 7]! * (rM * molB[7]! + rD * partB[7]!);
        }
        src[dst] = first[dst]! + s0;
        src[dst + 1] = first[dst + 1]! + s1;
        src[dst + 2] = first[dst + 2]! + s2;
        src[dst + 3] = first[dst + 3]! + s3;
        src[dst + 4] = first[dst + 4]! + s4;
        src[dst + 5] = first[dst + 5]! + s5;
        src[dst + 6] = first[dst + 6]! + s6;
        src[dst + 7] = first[dst + 7]! + s7;
      }
    }

    let maxDiff = 0;
    let maxVal = 1e-20;
    for (let idx = 0; idx < rad.length; idx++) {
      const a = rad[idx]!;
      const diff = Math.abs(a - oldRad[idx]!);
      if (diff > maxDiff) maxDiff = diff;
      if (a > maxVal) maxVal = a;
    }
    if (maxDiff < 2e-4 * maxVal) break;
  }

  const turned8 = new Float32Array(src.length);
  for (let i = 0; i < src.length; i++) turned8[i] = Math.max(0, src[i]! - first[i]!);

  const cube8 = new Float32Array(layers * 6 * bands);
  for (let k = 0; k < layers; k++) {
    const lOff = k * dirCount * bands;
    const cBase = k * 6 * bands;
    for (let o = 0; o < dirCount; o++) {
      const d = dirs[o]!;
      const oOff = lOff + o * bands;
      for (let f = 0; f < 6; f++) {
        const sign = (f & 1) === 0 ? 1 : -1;
        const proj = -d[f >> 1]! * sign;
        if (proj > 0) {
          const w = proj * omega;
          const fOff = cBase + f * bands;
          for (let i = 0; i < bands; i++) cube8[fOff + i]! += rad[oOff + i]! * w;
        }
      }
    }
  }

  const turnedRgb = new Float32Array(layers * dirCount * 3);
  const alongRgb = new Float32Array(layers * dirCount * 3);
  const cubeRgb = new Float32Array(layers * 6 * 3);
  const slice8 = new Float32Array(bands);
  for (let idx = 0; idx < layers * dirCount; idx++) {
    const off8 = idx * bands;
    for (let i = 0; i < bands; i++) slice8[i] = turned8[off8 + i]!;
    const tRgb = water.bands.toLinearRgb(slice8);
    turnedRgb[3 * idx] = tRgb[0]!;
    turnedRgb[3 * idx + 1] = tRgb[1]!;
    turnedRgb[3 * idx + 2] = tRgb[2]!;

    for (let i = 0; i < bands; i++) slice8[i] = rad[off8 + i]!;
    const aRgb = water.bands.toLinearRgb(slice8);
    alongRgb[3 * idx] = aRgb[0]!;
    alongRgb[3 * idx + 1] = aRgb[1]!;
    alongRgb[3 * idx + 2] = aRgb[2]!;
  }
  for (let idx = 0; idx < layers * 6; idx++) {
    const off8 = idx * bands;
    for (let i = 0; i < bands; i++) slice8[i] = cube8[off8 + i]!;
    const cRgb = water.bands.toLinearRgb(slice8);
    cubeRgb[3 * idx] = cRgb[0]!;
    cubeRgb[3 * idx + 1] = cRgb[1]!;
    cubeRgb[3 * idx + 2] = cRgb[2]!;
  }

  const angles = water.phase.table.length;
  const turnRgbPerMSr = new Float32Array(3 * angles);
  for (let i = 0; i < angles; i++) {
    const turn = spectralWaterTurnPerMSr(water, Math.cos(Math.PI * i / (angles - 1)));
    turnRgbPerMSr.set(water.bands.toLinearRgb(turn), 3 * i);
  }
  return {
    iceCovered: top.iceLidRadiance8 !== undefined,
    turnRgbPerMSr,
    depthLayersM: z,
    polarBins: ups,
    azimuthBins: turns,
    turned8,
    along8: rad,
    cube8,
    turnedRgb,
    alongRgb,
    cubeRgb,
    rounds,
    water,
  };
}

function layerSlot(z: Float32Array, depthM: number): readonly [number, number] {
  let lo = 0;
  let hi = z.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (z[mid]! <= depthM) lo = mid;
    else hi = mid;
  }
  const span = Math.max(1e-6, z[lo + 1]! - z[lo]!);
  return [lo, clamp((depthM - z[lo]!) / span, 0, 1)];
}

export function sampleFieldCube8(field: UnderwaterLightField, depthM: number, normalUpZ: Vector3): Spectral8 {
  const [k, f] = layerSlot(field.depthLayersM, depthM);
  const out = new Float32Array(SPECTRAL_BAND_COUNT);
  const stride = 6 * SPECTRAL_BAND_COUNT;
  for (let a = 0; a < 3; a++) {
    const q = 2 * a + (normalUpZ[a]! < 0 ? 1 : 0);
    const w = normalUpZ[a]! * normalUpZ[a]!;
    const o0 = k * stride + q * SPECTRAL_BAND_COUNT;
    const o1 = (k + 1) * stride + q * SPECTRAL_BAND_COUNT;
    for (let i = 0; i < SPECTRAL_BAND_COUNT; i++) {
      out[i]! += w * (field.cube8[o0 + i]! + (field.cube8[o1 + i]! - field.cube8[o0 + i]!) * f);
    }
  }
  return out;
}
