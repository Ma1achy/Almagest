import type { Vec3 } from '../../../core/physics/frames/coordinates';

export interface AnisotropicFootprint {
  readonly major: number;
  readonly minor: number;
  readonly anisotropy: number;
  readonly majorDir: readonly [number, number];
}

export interface MipLevel {
  readonly width: number;
  readonly height: number;
  readonly data: Float32Array;
}

export interface MipChain {
  readonly channels: number;
  readonly levels: readonly MipLevel[];
}

export interface SurfaceFootprintM {
  readonly majorM: number;
  readonly minorM: number;
  readonly anisotropy: number;
}

// source: WebGPU GPUSamplerDescriptor typical hardware maxAnisotropy limit
const DEFAULT_MAX_ANISOTROPY = 16;
const TWO_PI = 2 * Math.PI;

export function footprintFromJacobian(
  duDx: number,
  dvDx: number,
  duDy: number,
  dvDy: number,
  maxAnisotropy = DEFAULT_MAX_ANISOTROPY,
): AnisotropicFootprint {
  const a = duDx * duDx + duDy * duDy;
  const b = duDx * dvDx + duDy * dvDy;
  const c = dvDx * dvDx + dvDy * dvDy;
  const trace = a + c;
  const disc = Math.hypot(a - c, 2 * b);
  const major = Math.sqrt(Math.max(0, 0.5 * (trace + disc)));
  const rawMinor = Math.sqrt(Math.max(0, 0.5 * (trace - disc)));
  const clampAniso = Math.max(1, maxAnisotropy);
  const minor = major > 0 ? Math.max(rawMinor, major / clampAniso) : 0;
  const anisotropy = minor > 0 ? Math.min(clampAniso, major / minor) : 1;
  const angle = 0.5 * Math.atan2(2 * b, a - c);
  return { major, minor, anisotropy, majorDir: [Math.cos(angle), Math.sin(angle)] };
}

export function surfaceJacobian(
  pointM: Vec3,
  normal: Vec3,
  tangentU: Vec3,
  tangentV: Vec3,
  eyeM: Vec3,
  right: Vec3,
  down: Vec3,
  focalPx: number,
): readonly [number, number, number, number] {
  const vx = pointM[0] - eyeM[0];
  const vy = pointM[1] - eyeM[1];
  const vz = pointM[2] - eyeM[2];
  const distanceM = Math.max(1e-9, Math.hypot(vx, vy, vz));
  const rx = vx / distanceM, ry = vy / distanceM, rz = vz / distanceM;
  const ndotv = rx * normal[0] + ry * normal[1] + rz * normal[2];
  const denom = Math.abs(ndotv) < 1e-6 ? (ndotv < 0 ? -1e-6 : 1e-6) : ndotv;
  const scaleM = distanceM / Math.max(focalPx, 1e-9);
  const projectAxis = (axis: Vec3): Vec3 => {
    const k = (axis[0] * normal[0] + axis[1] * normal[1] + axis[2] * normal[2]) / denom;
    return [
      scaleM * (axis[0] - k * rx),
      scaleM * (axis[1] - k * ry),
      scaleM * (axis[2] - k * rz),
    ];
  };
  const dPx = projectAxis(right);
  const dPy = projectAxis(down);
  const dot3 = (u: Vec3, v: Vec3) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  return [dot3(dPx, tangentU), dot3(dPx, tangentV), dot3(dPy, tangentU), dot3(dPy, tangentV)];
}

export function surfaceFootprintM(
  distanceM: number,
  focalPx: number,
  cosIncidence: number,
  maxAnisotropy = DEFAULT_MAX_ANISOTROPY,
): SurfaceFootprintM {
  const minorM = Math.max(0, distanceM) / Math.max(focalPx, 1e-9);
  const clampAniso = Math.max(1, maxAnisotropy);
  const clampedCos = Math.max(1 / clampAniso, Math.min(1, Math.abs(cosIncidence)));
  const majorM = minorM / clampedCos;
  return { majorM, minorM, anisotropy: majorM > 0 && minorM > 0 ? majorM / minorM : 1 };
}

export function buildMipChain(width: number, height: number, channels: number, baseData: Float32Array): MipChain {
  const levels: MipLevel[] = [{ width, height, data: baseData.slice() }];
  let curW = width;
  let curH = height;
  let curData = levels[0]!.data;
  while (curW > 1 || curH > 1) {
    const nextW = Math.max(1, Math.floor(curW / 2));
    const nextH = Math.max(1, Math.floor(curH / 2));
    const nextData = new Float32Array(nextW * nextH * channels);
    for (let y = 0; y < nextH; y++) {
      const y0 = Math.floor(y * curH / nextH);
      const y1 = Math.floor((y + 1) * curH / nextH);
      for (let x = 0; x < nextW; x++) {
        const x0 = Math.floor(x * curW / nextW);
        const x1 = Math.floor((x + 1) * curW / nextW);
        const count = Math.max(1, (x1 - x0) * (y1 - y0));
        const dst = (y * nextW + x) * channels;
        for (let sy = y0; sy < y1; sy++) {
          for (let sx = x0; sx < x1; sx++) {
            const src = (sy * curW + sx) * channels;
            for (let c = 0; c < channels; c++) nextData[dst + c]! += curData[src + c]!;
          }
        }
        for (let c = 0; c < channels; c++) nextData[dst + c]! /= count;
      }
    }
    levels.push({ width: nextW, height: nextH, data: nextData });
    curW = nextW;
    curH = nextH;
    curData = nextData;
  }
  return { channels, levels };
}

function wrapCoord(v: number, size: number) {
  const m = v % size;
  return m < 0 ? m + size : m;
}

function sampleLevelBilinear(level: MipLevel, channels: number, u: number, v: number, out: Float32Array) {
  const fx = wrapCoord(u * level.width - 0.5, level.width);
  const fy = wrapCoord(v * level.height - 0.5, level.height);
  const x0 = Math.floor(fx) % level.width;
  const y0 = Math.floor(fy) % level.height;
  const x1 = (x0 + 1) % level.width;
  const y1 = (y0 + 1) % level.height;
  const tx = fx - Math.floor(fx);
  const ty = fy - Math.floor(fy);
  const w00 = (1 - tx) * (1 - ty);
  const w10 = tx * (1 - ty);
  const w01 = (1 - tx) * ty;
  const w11 = tx * ty;
  const i00 = (y0 * level.width + x0) * channels;
  const i10 = (y0 * level.width + x1) * channels;
  const i01 = (y1 * level.width + x0) * channels;
  const i11 = (y1 * level.width + x1) * channels;
  for (let c = 0; c < channels; c++) {
    out[c] = level.data[i00 + c]! * w00 + level.data[i10 + c]! * w10 + level.data[i01 + c]! * w01 + level.data[i11 + c]! * w11;
  }
}

export function sampleMipAnisotropic(
  chain: MipChain,
  u: number,
  v: number,
  footprintUv: AnisotropicFootprint,
  maxAnisotropy = DEFAULT_MAX_ANISOTROPY,
): Float32Array {
  const base = chain.levels[0]!;
  const channels = chain.channels;
  const out = new Float32Array(channels);
  const loBuf = new Float32Array(channels);
  const hiBuf = new Float32Array(channels);
  const majorTexels = Math.hypot(footprintUv.major * footprintUv.majorDir[0] * base.width, footprintUv.major * footprintUv.majorDir[1] * base.height);
  const minorTexels = Math.hypot(footprintUv.minor * -footprintUv.majorDir[1] * base.width, footprintUv.minor * footprintUv.majorDir[0] * base.height);
  const clampAniso = Math.max(1, maxAnisotropy);
  const ratio = minorTexels > 1e-9 ? Math.min(clampAniso, Math.max(1, majorTexels / minorTexels)) : 1;
  const taps = Math.max(1, Math.ceil(ratio));
  // source: Heckbert 1989 EWA anisotropic filtering selects mip level from the minor footprint axis
  const effectiveMinor = Math.max(1, majorTexels / taps, minorTexels);
  const lod = Math.max(0, Math.min(chain.levels.length - 1, Math.log2(effectiveMinor)));
  const l0 = Math.floor(lod);
  const l1 = Math.min(chain.levels.length - 1, l0 + 1);
  const frac = lod - l0;
  const stepDu = footprintUv.major * footprintUv.majorDir[0] / taps;
  const stepDv = footprintUv.major * footprintUv.majorDir[1] / taps;

  for (let t = 0; t < taps; t++) {
    const offset = t - 0.5 * (taps - 1);
    const tu = u + offset * stepDu;
    const tv = v + offset * stepDv;
    sampleLevelBilinear(chain.levels[l0]!, channels, tu, tv, loBuf);
    if (l1 === l0 || frac <= 1e-6) {
      for (let c = 0; c < channels; c++) out[c]! += loBuf[c]!;
    } else {
      sampleLevelBilinear(chain.levels[l1]!, channels, tu, tv, hiBuf);
      for (let c = 0; c < channels; c++) out[c]! += loBuf[c]! + (hiBuf[c]! - loBuf[c]!) * frac;
    }
  }
  for (let c = 0; c < channels; c++) out[c]! /= taps;
  return out;
}

export function reliefRoughness(baseRoughness: number, slopeVariance: number): number {
  const base = Math.max(0.001, Math.min(1, baseRoughness));
  // source: Dupuy et al. 2013 (LEADR) maps unresolved microfacet slope variance to GGX alpha^2 = alpha_base^2 + 2 * var
  const alphaSq = base * base + 2 * Math.max(0, slopeVariance);
  return Math.min(1, Math.sqrt(alphaSq));
}

export function bandResolvedShare(wavelengthM: number, footprintM: number): number {
  if (!(wavelengthM > 0)) return 0;
  if (!(footprintM > 0)) return 1;
  // source: Nyquist sampling limit resolves features down to 2 * footprintM, smoothly rolling off over one octave
  const ratio = wavelengthM / footprintM;
  const t = Math.max(0, Math.min(1, (ratio - 1.5) / 1.5));
  return t * t * (3 - 2 * t);
}

export function reliefRoughnessFromSpectrum(
  baseRoughness: number,
  bands: readonly { readonly wavelengthM: number; readonly amplitudeM: number }[],
  footprint: SurfaceFootprintM,
): { readonly roughnessU: number; readonly roughnessV: number; readonly resolvedAmplitudeScale: readonly number[] } {
  let varMajor = 0;
  let varMinor = 0;
  const scales: number[] = [];
  for (const { wavelengthM, amplitudeM } of bands) {
    const shareMajor = bandResolvedShare(wavelengthM, footprint.majorM);
    const shareMinor = bandResolvedShare(wavelengthM, footprint.minorM);
    // source: 1D RMS slope variance of a sinusoidal band A * sin(2*pi*x/lambda) is 0.5 * (2*pi*A/lambda)^2
    const slopeVar = 0.5 * (TWO_PI * amplitudeM / Math.max(wavelengthM, 1e-12)) ** 2;
    varMajor += slopeVar * (1 - shareMajor * shareMajor);
    varMinor += slopeVar * (1 - shareMinor * shareMinor);
    scales.push(Math.sqrt(shareMajor * shareMinor));
  }
  return {
    roughnessU: reliefRoughness(baseRoughness, varMajor),
    roughnessV: reliefRoughness(baseRoughness, varMinor),
    resolvedAmplitudeScale: scales,
  };
}

export function edgeCoverage(signedDistancePx: number): number {
  return Math.max(0, Math.min(1, 0.5 - signedDistancePx));
}

export function lineCoverage(widthPx: number, signedOffsetPx: number): number {
  const w = Math.max(0, widthPx);
  const d = Math.abs(signedOffsetPx);
  if (w >= 1) return Math.max(0, Math.min(1, 0.5 * (w + 1) - d));
  return w * Math.max(0, 1 - d);
}

export function markCoverage(radiusPx: number, distancePx: number): number {
  const r = Math.max(0, radiusPx);
  const d = Math.abs(distancePx);
  if (r >= 0.5) return Math.max(0, Math.min(1, r + 0.5 - d));
  const areaShare = Math.min(1, Math.PI * r * r);
  const kernel = Math.max(0, 1 - d);
  return areaShare * kernel;
}
