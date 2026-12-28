import { DEFAULT_HUNTER_LETHAL_N2_BAR } from '../spread/host';
import { ASTROPHAGE_CELL, PHYSICS, cellShadowM2, coatMassKg, storeCapacityJ } from '../constants';
import type { ArcFlow } from '../spread/infection';
import { survive } from '../rules';
import type { Vec3 } from '../growth/surface-noise';

// source: cloud/star-life quarry.cpp / quarry.py: Venus-like 4.4-day super-rotating upper cloud deck, meridional drift and Hapke scattering.
export const WIND = {
  spin: 1 / 4.4,
  shear: 0.35,
  pole: 0.11,
  days: 9,
  spot: 0.24,
  blur: 0.085,
  seed: 4,
} as const;

export const AGES = 72;
const QUARRY_CELL_SHADOW_M2 = cellShadowM2(ASTROPHAGE_CELL);
const VENUS_RADIUS_M = 6.052e6;

export const CLEAN: Vec3 = [0.035, 0.060, 0.125];
export const STIRRED = 4;
export const VEIL_HAZE = 0.035;
export const LAND: Vec3 = [-0.60, -0.76, 0.02];
export const SUN: Vec3 = [-0.72, -0.60, 0.16];

const crossVec = (left: Vec3, right: Vec3): Vec3 => [
  left[1] * right[2] - left[2] * right[1],
  left[2] * right[0] - left[0] * right[2],
  left[0] * right[1] - left[1] * right[0],
];

function unitVec(vec: ArrayLike<number>): Vec3 {
  const len = Math.max(Math.hypot(vec[0]!, vec[1]!, vec[2]!), 1e-12);
  return [vec[0]! / len, vec[1]! / len, vec[2]! / len];
}

const TILE_SIDE = 128;
const tileStore: { cached: readonly [Float32Array, Float32Array] | null } = { cached: null };

export function noiseTiles(): readonly [Float32Array, Float32Array] {
  if (tileStore.cached) return tileStore.cached;
  const imul = Math.imul;
  const hashGrid = (gx: number, gy: number, gz: number, seed: number): number => {
    let h = imul(gx, 0x8da6b343) ^ imul(gy, 0xd8163841) ^ imul(gz, 0xcb1ab31f) ^ imul(seed, 0x9e3779b1);
    h ^= h >>> 15;
    h = imul(h, 0x2c1b3c6d);
    h ^= h >>> 12;
    h = imul(h, 0x297a2d39);
    return (h ^ (h >>> 15)) >>> 0;
  };
  const quintic = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
  const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
  const periodicNoise = (seed: number, period: number) => {
    const grads = new Float32Array(3 * period ** 3);
    for (let k = 0; k < period; k++) {
      for (let j = 0; j < period; j++) {
        for (let i = 0; i < period; i++) {
          const h = hashGrid(i, j, k, seed);
          grads.set(
            [(h & 1023) * 2 / 1023 - 1, ((h >>> 10) & 1023) * 2 / 1023 - 1, ((h >>> 20) & 1023) * 2 / 1023 - 1],
            3 * ((k * period + j) * period + i),
          );
        }
      }
    }
    const scale = period / TILE_SIDE;
    const mask = period - 1;
    const dotCorner = (i: number, j: number, l: number, x: number, y: number, z: number): number => {
      const idx = 3 * (((l & mask) * period + (j & mask)) * period + (i & mask));
      return grads[idx]! * x + grads[idx + 1]! * y + grads[idx + 2]! * z;
    };
    return (px: number, py: number, pz: number): number => {
      const sx = px * scale;
      const sy = py * scale;
      const sz = pz * scale;
      const ix = Math.floor(sx);
      const iy = Math.floor(sy);
      const iz = Math.floor(sz);
      const fx = sx - ix;
      const fy = sy - iy;
      const fz = sz - iz;
      const ux = quintic(fx);
      const uy = quintic(fy);
      const zPlane = (dz: number): number =>
        mix(
          mix(dotCorner(ix, iy, iz + dz, fx, fy, fz - dz), dotCorner(ix + 1, iy, iz + dz, fx - 1, fy, fz - dz), ux),
          mix(dotCorner(ix, iy + 1, iz + dz, fx, fy - 1, fz - dz), dotCorner(ix + 1, iy + 1, iz + dz, fx - 1, fy - 1, fz - dz), ux),
          uy,
        );
      return 5.2 * mix(zPlane(0), zPlane(1), quintic(fz));
    };
  };
  const oct1 = periodicNoise(1, 16);
  const oct2 = periodicNoise(2, 16);
  const oct3 = periodicNoise(3, 32);
  const oct4 = periodicNoise(4, 64);
  const singleTile = new Float32Array(TILE_SIDE ** 3);
  const fbmTile = new Float32Array(TILE_SIDE ** 3);
  const fbmNorm = Math.sqrt(1 + 0.36 + 0.1296);
  let slot = 0;
  for (let k = 0; k < TILE_SIDE; k++) {
    for (let j = 0; j < TILE_SIDE; j++) {
      for (let i = 0; i < TILE_SIDE; i++, slot++) {
        singleTile[slot] = oct1(i, j, k);
        fbmTile[slot] = (oct2(i, j, k) + 0.6 * oct3(i, j, k) + 0.36 * oct4(i, j, k)) / fbmNorm;
      }
    }
  }
  tileStore.cached = [singleTile, fbmTile];
  return tileStore.cached;
}

export function tilesAsHalves(): { readonly tile: Uint16Array<ArrayBuffer> } {
  const [singleTile, fbmTile] = noiseTiles();
  const tile = new Uint16Array(2 * TILE_SIDE ** 3);
  const floatBuf = new Float32Array(1);
  const wordBuf = new Uint32Array(floatBuf.buffer);
  const toHalf = (value: number): number => {
    floatBuf[0] = value;
    const word = wordBuf[0]!;
    const exponent = ((word >>> 23) & 255) - 112;
    return ((word >>> 16) & 0x8000) | (exponent <= 0 ? 0 : Math.min(0x7bff, (exponent << 10) + (((word & 0x7fffff) + 0x1000) >>> 13)));
  };
  for (let i = 0; i < singleTile.length; i++) {
    tile[2 * i] = toHalf(singleTile[i]!);
    tile[2 * i + 1] = toHalf(fbmTile[i]!);
  }
  return { tile };
}

function readTile(tile: Float32Array, posX: number, posY: number, posZ: number, seed: number): number {
  let mixed = Math.imul(seed, 0x9e3779b1) >>> 0;
  mixed ^= mixed >>> 15;
  const x = posX * 8 + (mixed & 127);
  const y = posY * 8 + ((mixed >>> 7) & 127);
  const z = posZ * 8 + ((mixed >>> 14) & 127);
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const x0 = ix & 127;
  const x1 = (ix + 1) & 127;
  const y0 = (iy & 127) << 7;
  const y1 = ((iy + 1) & 127) << 7;
  const z0 = (iz & 127) << 14;
  const z1 = ((iz + 1) & 127) << 14;
  const interpX = (rowOffset: number): number => {
    const start = tile[rowOffset + x0]!;
    return start + (tile[rowOffset + x1]! - start) * fx;
  };
  const c00 = interpX(z0 + y0);
  const c01 = interpX(z0 + y1);
  const c10 = interpX(z1 + y0);
  const c11 = interpX(z1 + y1);
  const zLo = c00 + (c01 - c00) * fy;
  const zHi = c10 + (c11 - c10) * fy;
  return zLo + (zHi - zLo) * fz;
}

const readTileVec = (tile: Float32Array, x: number, y: number, z: number, seed: number): Vec3 => [
  readTile(tile, x, y, z, seed),
  readTile(tile, x + 31.7, y + 5.1, z, seed + 7),
  readTile(tile, x, y + 47.3, z + 11.9, seed + 13),
];

export function crowdAt(point: Vec3, landingSpot: Vec3, clockDays: number, wind: typeof WIND = WIND): number {
  const [tileA, tileB] = noiseTiles();
  const dir = unitVec(point);
  const landDir = unitVec(landingSpot);
  const fineNoise = readTileVec(tileA, dir[0] * 19, dir[1] * 19, dir[2] * 19, wind.seed + 3);
  const clamp = (val: number, low: number, high: number): number => Math.min(high, Math.max(low, val));
  let sum = 0;
  for (let step = 0; step < AGES; step++) {
    const ageDays = (step + 0.5) / AGES * wind.days;
    const spread = wind.blur * Math.sqrt(ageDays);
    const drift1 = readTileVec(tileA, dir[0] * 1.9, dir[1] * 1.9, dir[2] * 1.9 + ageDays * 0.13, wind.seed + 1);
    const drift2 = readTileVec(tileA, dir[0] * 6, dir[1] * 6 + ageDays * 0.3, dir[2] * 6, wind.seed + 2);
    const traced = unitVec([
      dir[0] + drift1[0] * spread * 0.55 + drift2[0] * spread * 0.16 + fineNoise[0] * spread * 0.045,
      dir[1] + drift1[1] * spread * 0.55 + drift2[1] * spread * 0.16 + fineNoise[1] * spread * 0.045,
      dir[2] + drift1[2] * spread * 0.55 + drift2[2] * spread * 0.16 + fineNoise[2] * spread * 0.045,
    ]);
    const lat = Math.asin(clamp(traced[2], -1, 1));
    const sourceLat = 2 * Math.atan(Math.tan(clamp(lat, -1.5, 1.5) * 0.5) * Math.exp(-wind.pole * ageDays));
    const sourceLon = Math.atan2(traced[1], traced[0]) - wind.spin * (1 + wind.shear * Math.sin(1.4 * lat) ** 2) * 2 * Math.PI * ageDays;
    const backDir: Vec3 = [Math.cos(sourceLat) * Math.cos(sourceLon), Math.cos(sourceLat) * Math.sin(sourceLon), Math.sin(sourceLat)];
    const angleFromSpot = Math.acos(clamp(backDir[0] * landDir[0] + backDir[1] * landDir[1] + backDir[2] * landDir[2], -1, 1));
    if (angleFromSpot > 3.2 * wind.spot) continue;
    const jacobian = (Math.cos(lat) / Math.max(Math.cos(sourceLat), 0.05)) ** 2;
    const arrivalBurst =
      Math.exp(1.5 * readTile(tileB, backDir[0] * 6 + (clockDays - ageDays) * 1.7, backDir[1] * 6, backDir[2] * 15, wind.seed + 9)) *
      (0.10 + 2.2 * Math.max(0, 0.25 + 0.6 * readTile(tileA, (clockDays - ageDays) * 2.3, 0.3, 0.7, wind.seed + 12)) ** 2);
    const shearTear = Math.exp(
      0.6 * readTile(tileB, dir[0] * 14 + backDir[0] * 9, dir[1] * 14 + backDir[1] * 9, dir[2] * 2.5 * 14 + backDir[2] * 9, wind.seed + 15),
    );
    sum += Math.exp(-0.5 * (angleFromSpot / wind.spot) ** 2) * arrivalBurst * shearTear / Math.max(jacobian, 0.15);
  }
  return sum / AGES;
}

export const crowdDepth = (arc: Pick<ArcFlow, 'out'>, radiusM = VENUS_RADIUS_M): number =>
  arc.out * WIND.days * PHYSICS.dayS * QUARRY_CELL_SHADOW_M2 / (4 * Math.PI * radiusM ** 2);

// source: Hapke 1981 multiple-scattering reflectance H(mu) = (1 + 2 mu) / (1 + 2 mu sqrt(1 - w)) for deep cloud deck mixed with black absorbers.
export function cloudLight(viewCosine: number, sunCosine: number, absorberTau: number): Vec3 {
  const channel = (g0: number): number => {
    const singleScatterAlbedo = (1 - g0 * g0) / (1 + (1 - g0 * g0) * absorberTau / STIRRED);
    const gamma = Math.sqrt(Math.max(1 - singleScatterAlbedo, 0));
    const mu = Math.max(viewCosine, 0.02);
    const mu0 = Math.max(sunCosine, 0);
    const chandrasekharH = (x: number): number => (1 + 2 * x) / (1 + 2 * x * gamma);
    const veilOpacity = 1 - Math.exp(-VEIL_HAZE / mu);
    return 4 * (singleScatterAlbedo / 4 * mu0 / (mu0 + mu) * chandrasekharH(mu) * chandrasekharH(mu0) * (1 - veilOpacity * 0.8) + veilOpacity * 0.13 * Math.sqrt(mu0));
  };
  return [channel(CLEAN[0]), channel(CLEAN[1]), channel(CLEAN[2])];
}

export const cloudK = (sinLatitude: number): number => 235 - 12 * Math.abs(sinLatitude) ** 4;

export const MAP = 256;
export const KEEPS = 0.1;

export function wayOf(face: number, uCoord: number, vCoord: number): Vec3 {
  const sign = face & 1 ? -1 : 1;
  const tanU = Math.tan(uCoord * Math.PI / 4);
  const tanV = Math.tan(vCoord * Math.PI / 4);
  return unitVec(face < 2 ? [sign, tanU, tanV] : face < 4 ? [tanU, sign, tanV] : [tanU, tanV, sign]);
}

export function crowdFace({ key, face, n = MAP }: { readonly key: number; readonly face: number; readonly n?: number }): {
  readonly map: Float32Array<ArrayBuffer>;
} {
  const map = new Float32Array(n * n);
  const clockDays = key * KEEPS;
  const quadratureCount = 4000;
  let sphereMean = 0;
  for (let i = 0; i < quadratureCount; i++) {
    const z = 1 - 2 * (i + 0.5) / quadratureCount;
    const az = Math.PI * (1 + Math.sqrt(5)) * (i + 0.5);
    const ring = Math.sqrt(1 - z * z);
    sphereMean += crowdAt([ring * Math.cos(az), ring * Math.sin(az), z], LAND, clockDays) / quadratureCount;
  }
  for (let row = 0, slot = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      map[slot++] = crowdAt(wayOf(face, col * 2 / (n - 1) - 1, row * 2 / (n - 1) - 1), LAND, clockDays) / sphereMean;
    }
  }
  return { map };
}

export function axesFor(toStar: Vec3): [Vec3, Vec3, Vec3] {
  const basisOf = (dir: Vec3): [Vec3, Vec3, Vec3] => {
    const forward = unitVec(dir);
    const north = unitVec([-forward[2] * forward[0], -forward[2] * forward[1], 1 - forward[2] * forward[2]]);
    return [forward, crossVec(north, forward), north];
  };
  const studyBasis = basisOf(SUN);
  const targetBasis = basisOf(toStar);
  const rowOf = (row: 0 | 1 | 2): Vec3 => [
    studyBasis.reduce((sum, vec, m) => sum + vec[row] * targetBasis[m]![0], 0),
    studyBasis.reduce((sum, vec, m) => sum + vec[row] * targetBasis[m]![1], 0),
    studyBasis.reduce((sum, vec, m) => sum + vec[row] * targetBasis[m]![2], 0),
  ];
  return [rowOf(0), rowOf(1), rowOf(2)];
}

export function cleanAt(wavelengthUm: number): number {
  const knotsUm = [0.465, 0.55, 0.61] as const;
  const cleanVals = [CLEAN[2], CLEAN[1], CLEAN[0]] as const;
  if (wavelengthUm <= knotsUm[0]) return Math.min(0.3, cleanVals[0] * Math.exp((knotsUm[0] - wavelengthUm) * 8.6));
  for (let i = 1; i < 3; i++) {
    if (wavelengthUm <= knotsUm[i]!) {
      const frac = (wavelengthUm - knotsUm[i - 1]!) / (knotsUm[i]! - knotsUm[i - 1]!);
      return cleanVals[i - 1]! * (cleanVals[i]! / cleanVals[i - 1]!) ** frac;
    }
  }
  return CLEAN[0];
}

// source: owner's brief part 3 nursery chemistry: CO2 (44 g/mol) -> C_onion (12 g/mol) + O2 (32 g/mol), enthalpy ~393.5 kJ/mol C (~32.8 MJ/kg C) drawn from parent cell's 1.5 MJ neutrino store to clothe the naked daughter core.
const CO2_CRACKING_JOULES_PER_KG_CARBON = 3.279e7;
const OXYGEN_OVER_CARBON_MASS_RATIO = 32 / 12;

export interface NurseryCloudState {
  readonly residentGravidCells: number;
  readonly daughterShellsCompletedPerS: number;
  readonly carbonQuarriedKgPerS: number;
  readonly spentOxygenReleasedKgPerS: number;
  readonly crackingPowerW: number;
  readonly energyShareOfParentStore: number;
  readonly hunterSurvivalShare: number;
  readonly hunterActiveInCloud: boolean;
}

export function nurseryCloudBalance(options: {
  readonly arrivalsPerS: number;
  readonly worldRadiusM: number;
  readonly deckNitrogenBar: number;
  readonly hunterVisited: boolean;
  readonly lethalNitrogenBar?: number;
}): NurseryCloudState {
  const shellKg = coatMassKg(ASTROPHAGE_CELL);
  const residentGravidCells = options.arrivalsPerS * WIND.days * PHYSICS.dayS;
  const hunterSurvivalShare = survive(options.deckNitrogenBar, options.lethalNitrogenBar ?? DEFAULT_HUNTER_LETHAL_N2_BAR);
  const hunterActiveInCloud = options.hunterVisited && hunterSurvivalShare > 0.5;
  const survivalThroughNursery = hunterActiveInCloud ? 0.505 : 1;
  const daughterShellsCompletedPerS = options.arrivalsPerS * survivalThroughNursery;
  const carbonQuarriedKgPerS = daughterShellsCompletedPerS * shellKg;
  const spentOxygenReleasedKgPerS = carbonQuarriedKgPerS * OXYGEN_OVER_CARBON_MASS_RATIO;
  const crackingPowerW = carbonQuarriedKgPerS * CO2_CRACKING_JOULES_PER_KG_CARBON;
  const energyShareOfParentStore = (shellKg * CO2_CRACKING_JOULES_PER_KG_CARBON) / storeCapacityJ(ASTROPHAGE_CELL);
  return {
    residentGravidCells,
    daughterShellsCompletedPerS,
    carbonQuarriedKgPerS,
    spentOxygenReleasedKgPerS,
    crackingPowerW,
    energyShareOfParentStore,
    hunterSurvivalShare,
    hunterActiveInCloud,
  };
}
