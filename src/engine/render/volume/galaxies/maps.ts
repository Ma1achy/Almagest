import { smoothstep01 } from '../../../../core/math/smooth';
import { evalSpiralKinematics, spiralArmAngleAtR, type GalaxyStructureContext } from '../../../../makers/cosmos/galaxy/subsystems/galaxy-field';
import { CLOUD_ROWS, type GasMaps } from '../../../../makers/cosmos/galaxy/physics/dust/gas/grid/maps';
import { lightByAge, shapeOf } from '../../../../makers/cosmos/galaxy/physics/stellar/ages';
import { armDepth } from '../../../../makers/cosmos/galaxy/subsystems/stars/stellar-pattern';
import { starLayers } from '../../../../makers/cosmos/galaxy/physics/stellar/layers';
import { youngGroups } from '../../../../makers/cosmos/galaxy/physics/stars/young';
import { SCENE_RD } from '../../../../core/physics/dynamics/units';

export interface MipChain {
  readonly data: Float32Array;
  readonly mipCount: number;
}

export function buildMipChain2D(level0: Float32Array, width: number, height: number): MipChain {
  let totalVec4s = 0;
  let mipW = width;
  let mipH = height;
  let mipCount = 0;
  while (true) {
    totalVec4s += mipW * mipH;
    mipCount++;
    if (mipW === 1 && mipH === 1) break;
    mipW = Math.max(1, mipW >> 1);
    mipH = Math.max(1, mipH >> 1);
  }
  const data = new Float32Array(totalVec4s * 4);
  data.set(level0, 0);
  let srcOffset = 0;
  let srcW = width;
  let srcH = height;
  let dstOffset = width * height;
  for (let level = 1; level < mipCount; level++) {
    const dstW = Math.max(1, srcW >> 1);
    const dstH = Math.max(1, srcH >> 1);
    for (let y = 0; y < dstH; y++) {
      const sy0 = Math.min(srcH - 1, y * 2);
      const sy1 = Math.min(srcH - 1, sy0 + 1);
      for (let x = 0; x < dstW; x++) {
        const sx0 = Math.min(srcW - 1, x * 2);
        const sx1 = Math.min(srcW - 1, sx0 + 1);
        const i00 = (srcOffset + sy0 * srcW + sx0) * 4;
        const i10 = (srcOffset + sy0 * srcW + sx1) * 4;
        const i01 = (srcOffset + sy1 * srcW + sx0) * 4;
        const i11 = (srcOffset + sy1 * srcW + sx1) * 4;
        const dst = (dstOffset + y * dstW + x) * 4;
        for (let c = 0; c < 4; c++) {
          data[dst + c] = 0.25 * (data[i00 + c]! + data[i10 + c]! + data[i01 + c]! + data[i11 + c]!);
        }
      }
    }
    srcOffset = dstOffset;
    srcW = dstW;
    srcH = dstH;
    dstOffset += dstW * dstH;
  }
  return { data, mipCount };
}

// source: good-march stellar-field.wgsl lattice and patterns eq. 5 and 6.
function stellarLattice(qx: number, qy: number, qz: number): number {
  const bx = Math.floor(qx);
  const by = Math.floor(qy);
  const bz = Math.floor(qz);
  const fx = qx - bx;
  const fy = qy - by;
  const fz = qz - bz;
  const wx = fx * fx * (3 - 2 * fx);
  const wy = fy * fy * (3 - 2 * fy);
  const wz = fz * fz * (3 - 2 * fz);
  const base = (bx + Math.imul(317, by) + Math.imul(65537, bz)) >>> 0;
  const hash = (val: number) => {
    let h = val >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
    return h * 2.32830644e-10 - 0.5;
  };
  const v000 = hash(base);
  const v100 = hash(base + 1);
  const v010 = hash(base + 317);
  const v110 = hash(base + 318);
  const v001 = hash(base + 65537);
  const v101 = hash(base + 65538);
  const v011 = hash(base + 65854);
  const v111 = hash(base + 65855);
  const z00 = v000 + wz * (v001 - v000);
  const z10 = v100 + wz * (v101 - v100);
  const z01 = v010 + wz * (v011 - v010);
  const z11 = v110 + wz * (v111 - v110);
  const x0 = z00 + wx * (z10 - z00);
  const x1 = z01 + wx * (z11 - z01);
  return x0 + wy * (x1 - x0);
}

const OLD_NORM = [0.16566, 0.16458, 0.16016, 0.15561, 0.14963, 0.14116, 0.13064, 0.11854, 0.10645, 0.09656, 0.09] as const;
const YOUNG_NORM = [3.007, 2.975, 2.856, 2.603, 2.283, 1.961, 1.675, 1.443, 1.269, 1.148, 1.071, 1.028, 1.008] as const;

function depositBlob(
  map: Float32Array,
  size: number,
  half: number,
  channel: number,
  x: number,
  y: number,
  sigma: number,
  flux: number,
) {
  if (!(flux > 0)) return;
  const texel = (2 * half) / size;
  const px = (x + half) / texel;
  const py = (y + half) / texel;
  const sigPx = Math.max(0.55, sigma / texel);
  const reach = Math.min(24, Math.ceil(3.0 * sigPx));
  const ix0 = Math.max(0, Math.floor(px - reach));
  const ix1 = Math.min(size - 1, Math.ceil(px + reach));
  const iy0 = Math.max(0, Math.floor(py - reach));
  const iy1 = Math.min(size - 1, Math.ceil(py + reach));
  if (ix1 < ix0 || iy1 < iy0) return;
  const inv2s2 = 0.5 / (sigPx * sigPx);
  let weightSum = 0;
  for (let iy = iy0; iy <= iy1; iy++) {
    const dy = iy + 0.5 - py;
    for (let ix = ix0; ix <= ix1; ix++) {
      const dx = ix + 0.5 - px;
      const q = (dx * dx + dy * dy) * inv2s2;
      if (q < 8) weightSum += Math.exp(-q);
    }
  }
  if (!(weightSum > 0)) return;
  const scale = flux / (weightSum * texel * texel);
  for (let iy = iy0; iy <= iy1; iy++) {
    const dy = iy + 0.5 - py;
    for (let ix = ix0; ix <= ix1; ix++) {
      const dx = ix + 0.5 - px;
      const q = (dx * dx + dy * dy) * inv2s2;
      if (q < 8) map[(iy * size + ix) * 4 + channel]! += scale * Math.exp(-q);
    }
  }
}

const INNER_DISC = 0.55;

function wholeSurfaces(map: Float32Array, area: number): Float32Array {
  for (let c = 0; c < 4; c++) {
    let sum = 0;
    for (let i = c; i < map.length; i += 4) sum += map[i]!;
    for (let i = c; i < map.length; i += 4) map[i] = sum > 0 ? map[i]! / (sum * area) : map[i - c]!;
  }
  return map;
}

export function buildStarSurfaceMap(
  ctx: GalaxyStructureContext,
  size: number,
  half: number,
  acceptedStyle: boolean,
  withYoungGroups: boolean,
): Float32Array {
  const map = new Float32Array(size * size * 4);
  const p = ctx.params;
  const nArms = Math.min(8, Math.max(0, p.arms));
  const mArms = Math.max(nArms, 1);
  const width = Math.max(p.armWidth, 0.06);
  const aw = 1.6 / width;
  const armMeanAccepted = (mArms * (1 - Math.pow(1 - 1 / mArms, aw + 1))) / (aw + 1);
  const armStart = 0.12 + ctx.wBar * (p.barLen - 0.12);
  const seedShift = p.seed % 1024;
  const voxel = (2 * half) / size;
  const dIdx = Math.min(9.999, Math.max(0, voxel * 10));
  const yIdx = Math.min(11.999, Math.max(0, voxel * 100 - 3));
  const oldNorm = OLD_NORM[Math.floor(dIdx)]! + (dIdx % 1) * (OLD_NORM[Math.floor(dIdx) + 1]! - OLD_NORM[Math.floor(dIdx)]!);
  const youngNorm = YOUNG_NORM[Math.floor(yIdx)]! + (yIdx % 1) * (YOUNG_NORM[Math.floor(yIdx) + 1]! - YOUNG_NORM[Math.floor(yIdx)]!);
  const invWeight = 0.38 * (1 - smoothstep01(0.25, 1, voxel));
  const youngWeight = 1 - smoothstep01(0.04, 0.15, voxel);

  const ages = lightByAge(ctx);
  const oldRadial = shapeOf(ages, 3);
  const midRadial = shapeOf(ages, 2);
  const oldDepth = p.scaffoldOnly ? 0 : armDepth(p.armStrength, ctx.wFlocc);
  const invTwoPiRd2 = 1 / (2 * Math.PI * SCENE_RD * SCENE_RD);

  // source: precomputed 256 radial arm phases matching stellar-pattern.ts.
  const phases = new Float32Array(256 * 8);
  const midDepths = new Float32Array(256);
  const armCountCeil = Math.ceil(nArms);
  for (let ir = 0; ir < 256; ir++) {
    const r = ir / 64;
    for (let a = 0; a < armCountCeil; a++) phases[ir * 8 + a] = spiralArmAngleAtR(ctx, a, r);
    const kin = evalSpiralKinematics(ctx, Math.max(0.01, r));
    midDepths[ir] = Math.min(0.95, oldDepth * (1.2 + 0.5 * Math.min(2, kin.kappa / Math.max(kin.omega, 1e-4))));
  }

  const texel = (2 * half) / size;
  for (let iy = 0; iy < size; iy++) {
    const y = (iy + 0.5) * texel - half;
    for (let ix = 0; ix < size; ix++) {
      const x = (ix + 0.5) * texel - half;
      const r = Math.hypot(x, y);
      // source: ESTIMATE, the disc of stars ends softly between six and eight scale lengths, before its map does.
      const ends = 1 - smoothstep01(0.72, 0.98, r / half);
      if (!(ends > 0)) continue;
      const u = Math.min(254.999, r * 64);
      const ir = Math.floor(u);
      const fr = u - ir;
      const angle = Math.atan2(y, x);
      let ridgeAcc = 0;
      let ridgeVm = 0;
      let twirl = 0;
      for (let a = 0; a < armCountCeil; a++) {
        const t0 = phases[ir * 8 + a]!;
        const t1 = phases[(ir + 1) * 8 + a]!;
        const t = t0 + fr * (t1 - t0);
        if (a === 0) twirl = t;
        const delta = Math.abs((((t - angle) * 0.15915494 + 0.5) % 1 + 1) % 1 - 0.5);
        const fade = smoothstep01(a, a + 1, nArms);
        ridgeAcc = Math.max(ridgeAcc, Math.pow(Math.max(0, 1 - 2 * delta), aw) * fade);
        const vmX = Math.min(delta * mArms, 0.5);
        ridgeVm = Math.max(ridgeVm, Math.exp(1.5 * (Math.cos(6.283185 * vmX) - 1)) * fade);
      }
      const env = smoothstep01(0.7 * armStart, armStart + 0.22, r);
      const armFactor = acceptedStyle
        ? 1 + (ridgeAcc / armMeanAccepted - 1) * Math.min(1, nArms) * (p.scaffoldOnly ? 0 : p.armStrength) * env * 0.9
        : 1 + (ridgeVm / 0.367425 - 1) * Math.min(1, nArms) * oldDepth * env;

      const rotA = 0.48 * twirl;
      const ca = Math.cos(rotA);
      const sa = Math.sin(rotA);
      const qx = ca * x - sa * y + seedShift;
      const qy = sa * x + ca * y + seedShift;
      let discNoise = 0;
      let youngNoise = 0;
      for (let k = 1; k <= 7; k++) {
        const fd = k / 1.15;
        const fs = (20 + 3 * k) / 4;
        const wd = 1 - smoothstep01(0.25, 1, voxel * fd);
        const ws = 1 - smoothstep01(0.25, 1, voxel * fs);
        if (wd > 0) discNoise += (wd * stellarLattice(qx * fd + k * 13, qy * fd + k * 13, seedShift * fd + k * 13)) / k;
        if (ws > 0) youngNoise += (ws * stellarLattice(qx * fs - k * 23, qy * fs - k * 23, seedShift * fs - k * 23)) / k;
      }
      const invPat = 1 + (oldNorm / Math.sqrt(0.0081 + discNoise * discNoise) - 1) * invWeight;
      const youngPat = 1 + (Math.pow(Math.max(0, 1 + youngNoise), 8) / youngNorm - 1) * youngWeight;

      const expR = Math.exp(-r / SCENE_RD) * ends;
      const oldSurf = acceptedStyle
        ? expR * armFactor * invPat * invTwoPiRd2
        : expR * (oldRadial[ir]! + fr * (oldRadial[ir + 1]! - oldRadial[ir]!)) * armFactor * (0.72 + 0.28 * invPat);
      const midDepth = midDepths[ir]! + fr * (midDepths[ir + 1]! - midDepths[ir]!);
      const midArm = 1 + (ridgeVm / 0.367425 - 1) * Math.min(1, nArms) * midDepth * env;
      const midSurf = acceptedStyle
        ? oldSurf
        : expR * (midRadial[ir]! + fr * (midRadial[ir + 1]! - midRadial[ir]!)) * midArm * invPat;

      const dst = (iy * size + ix) * 4;
      if (acceptedStyle) {
        // source: good-march stellar-spectra.wgsl inner and outer halves of the thin and the young disc.
        const inner = Math.exp(-r / INNER_DISC), young = oldSurf * youngPat;
        map[dst] = oldSurf * (1 - inner);
        map[dst + 1] = oldSurf * inner;
        map[dst + 2] = young * (1 - inner);
        map[dst + 3] = young * inner;
      } else {
        map[dst] = oldSurf;
        map[dst + 1] = midSurf;
      }
    }
  }

  if (withYoungGroups && ctx.gas) {
    const yg = ctx.young && ctx.youngStars ? { rows: ctx.young, stars: ctx.youngStars } : youngGroups(ctx);
    if (yg) {
      for (let i = 0; i < yg.rows.length; i += 5) {
        const x = yg.rows[i]!;
        const y = yg.rows[i + 1]!;
        const sigma = yg.rows[i + 2]!;
        const knotFlux = yg.rows[i + 3]!;
        const skirtFlux = yg.rows[i + 4]!;
        if (skirtFlux > 0) depositBlob(map, size, half, 2, x, y, Math.max(sigma, 0.008), skirtFlux);
        if (knotFlux > 0) depositBlob(map, size, half, 3, x, y, Math.max(sigma, 0.004), knotFlux);
      }
    }
  }

  return wholeSurfaces(map, texel * texel);
}

export function buildLayerMap(ctx: GalaxyStructureContext, size: number, half: number): Float32Array {
  const step = (2 * half) / size;
  return starLayers(ctx, size * size, i => [((i % size) + 0.5) * step - half, (Math.floor(i / size) + 0.5) * step - half]);
}

export const CLOUD_FLOATS = 16;
const CLOUD_REACH = Math.sqrt(30);

export interface GalaxyClouds {
  readonly rows: Float32Array;
  readonly halves: Float32Array;
}

// source: good-march vt-prims, each cloud is a mass, a centre and three axes with their widths. Its screen ends at 30 variances.
export function cloudRows(gasMaps: GasMaps): GalaxyClouds {
  const rows: number[] = [], halves: number[] = [];
  for (let o = 0; o + 4 * CLOUD_ROWS <= gasMaps.clouds.length; o += 4 * CLOUD_ROWS) {
    const cloud = gasMaps.clouds.subarray(o, o + CLOUD_FLOATS);
    if (!(cloud[3]! > 0)) continue;
    const widths = [7, 11, 15].map(i => Math.max(cloud[i]!, 1e-5));
    rows.push(...cloud.subarray(0, 7), widths[0]!, ...cloud.subarray(8, 11), widths[1]!, ...cloud.subarray(12, 15), widths[2]!);
    for (let axis = 0; axis < 3; axis++) {
      halves.push(CLOUD_REACH * Math.hypot(...widths.map((width, k) => width * cloud[4 + 4 * k + axis]!)));
    }
  }
  return { rows: Float32Array.from(rows), halves: Float32Array.from(halves) };
}
