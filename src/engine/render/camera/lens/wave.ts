// credit: diffraction method modeled after Engiscope (Gray Crawford, 2026)
import { fftLine } from '../../../../core/math/fourier/fft';
import { observer, xyzToRgb } from '../../../../core/physics/light/cie';
import { planckUm } from '../../../../core/physics/light/planck';
import type { Millimetres, Radians } from '../../../../core/units';
import type { LightBand } from '../capture/input';

function transform2d(re: Float64Array, im: Float64Array, size: number, inverse: boolean): void {
  const sign: -1 | 1 = inverse ? 1 : -1;
  for (let row = 0; row < size; row++) {
    fftLine(re, im, row * size, 1, size, sign);
  }
  for (let col = 0; col < size; col++) {
    fftLine(re, im, col, size, size, sign);
  }
  if (inverse) {
    const scale = 1 / (size * size);
    for (let i = 0; i < size * size; i++) {
      re[i]! *= scale;
      im[i]! *= scale;
    }
  }
}

export interface SpectralWeightSample {
  readonly wavelengthNm: number;
  readonly rgbWeight: readonly [number, number, number];
}

export interface WavePupilField {
  readonly gridSize: number;
  readonly windowMm: Millimetres;
  readonly amplitude: Float32Array;
  readonly idealAmplitude?: Float32Array;
  readonly opdUm: Float32Array;
  readonly chromaticDefocusDioptres?: (wavelengthNm: number) => number;
  readonly foregroundAmplitude?: Float32Array;
  readonly foregroundDistanceMm?: Millimetres;
  readonly nearSourceVergenceMm?: Millimetres;
  readonly extraAmplitudeAtWavelength?: (wavelengthNm: number) => Float32Array | null;
}

export interface WavePsfOptions {
  readonly wavelengths?: readonly SpectralWeightSample[];
  readonly outputSize: number;
  readonly outputAngularStepRad: Radians;
  readonly rotate180?: boolean;
  readonly circularTaper?: boolean;
  readonly extendAsymptoticWings?: boolean;
  readonly referenceWavelengthNm?: number;
}

export interface WavePsfResult {
  readonly size: number;
  readonly angularStepRad: Radians;
  readonly rgb: Float32Array;
  readonly transmittedFraction: number;
  readonly strehlAtRef: number;
  readonly idealPeakAtRef: number;
  readonly sumRgb: readonly [number, number, number];
}

function normalizeSpectralSamples(
  samples: readonly { readonly wavelengthNm: number; readonly rgb: readonly [number, number, number] }[],
  sum: readonly [number, number, number],
): readonly SpectralWeightSample[] {
  const inv0 = 1 / Math.max(1e-30, sum[0]);
  const inv1 = 1 / Math.max(1e-30, sum[1]);
  const inv2 = 1 / Math.max(1e-30, sum[2]);
  return samples.map(s => ({
    wavelengthNm: s.wavelengthNm,
    rgbWeight: [s.rgb[0] * inv0, s.rgb[1] * inv1, s.rgb[2] * inv2],
  }));
}

export function cieEyeSpectralWeights(count = 14, minNm = 400, maxNm = 700, whiteKelvin = 5772): readonly SpectralWeightSample[] {
  const samples: { wavelengthNm: number; rgb: [number, number, number] }[] = [];
  const sum: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < count; i++) {
    const nm = count === 1 ? 550 : minNm + ((maxNm - minNm) * i) / (count - 1);
    const xyz = observer(nm);
    const rawRgb = xyzToRgb(xyz);
    const lum = Math.max(0, xyz[1]);
    const r = Math.max(0, rawRgb[0] + 0.08 * lum);
    const g = Math.max(0, rawRgb[1] + 0.08 * lum);
    const b = Math.max(0, rawRgb[2] + 0.08 * lum);
    const planck = planckUm(nm * 1e-3, whiteKelvin);
    const wR = r * planck;
    const wG = g * planck;
    const wB = b * planck;
    sum[0] += wR;
    sum[1] += wG;
    sum[2] += wB;
    samples.push({ wavelengthNm: nm, rgb: [wR, wG, wB] });
  }
  return normalizeSpectralSamples(samples, sum);
}

export function cameraBandSpectralWeights(
  bands: readonly LightBand[],
  count = 14,
  minNm = 400,
  maxNm = 700,
): readonly SpectralWeightSample[] {
  const centers = [
    (bands[0]?.wavelengthUm ?? 0.625) * 1000,
    (bands[Math.min(1, bands.length - 1)]?.wavelengthUm ?? 0.545) * 1000,
    (bands[Math.min(2, bands.length - 1)]?.wavelengthUm ?? 0.46) * 1000,
  ];
  const sigmas = [
    Math.max(18, centers[0]! * (bands[0]?.fractionalBandwidth ?? 0.2) * 0.42),
    Math.max(18, centers[1]! * (bands[Math.min(1, bands.length - 1)]?.fractionalBandwidth ?? 0.2) * 0.42),
    Math.max(18, centers[2]! * (bands[Math.min(2, bands.length - 1)]?.fractionalBandwidth ?? 0.2) * 0.42),
  ];
  const samples: { wavelengthNm: number; rgb: [number, number, number] }[] = [];
  const sum: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < count; i++) {
    const nm = count === 1 ? 550 : minNm + ((maxNm - minNm) * i) / (count - 1);
    const w0 = Math.exp(-0.5 * ((nm - centers[0]!) / sigmas[0]!) ** 2);
    const w1 = Math.exp(-0.5 * ((nm - centers[1]!) / sigmas[1]!) ** 2);
    const w2 = Math.exp(-0.5 * ((nm - centers[2]!) / sigmas[2]!) ** 2);
    sum[0] += w0;
    sum[1] += w1;
    sum[2] += w2;
    samples.push({ wavelengthNm: nm, rgb: [w0, w1, w2] });
  }
  return normalizeSpectralSamples(samples, sum);
}

// source: Goodman, Introduction to Fourier Optics, Fresnel angular-spectrum transfer exp(-i pi lambda z (fx^2 + fy^2))
export function fresnelPropagate2d(
  inRe: Float64Array,
  inIm: Float64Array,
  gridSize: number,
  windowMm: Millimetres,
  wavelengthNm: number,
  distanceMm: Millimetres,
): { readonly re: Float64Array; readonly im: Float64Array } {
  const n2 = gridSize * gridSize;
  const re = new Float64Array(inRe);
  const im = new Float64Array(inIm);
  transform2d(re, im, gridSize, false);
  const lamMm = wavelengthNm * 1e-6;
  const invL = 1 / windowMm;
  const coeff = -Math.PI * lamMm * distanceMm;
  const half = gridSize >> 1;
  for (let fy = 0; fy < gridSize; fy++) {
    const ky = (fy <= half ? fy : fy - gridSize) * invL;
    const row = fy * gridSize;
    for (let fx = 0; fx < gridSize; fx++) {
      const kx = (fx <= half ? fx : fx - gridSize) * invL;
      const phase = coeff * (kx * kx + ky * ky);
      const c = Math.cos(phase);
      const s = Math.sin(phase);
      const idx = row + fx;
      const a = re[idx]!;
      const b = im[idx]!;
      re[idx] = a * c - b * s;
      im[idx] = a * s + b * c;
    }
  }
  transform2d(re, im, gridSize, true);
  if (re.length !== n2) return { re, im };
  return { re, im };
}

function circularEaseOut(distance: number, radius: number): number {
  if (distance >= radius) return 0;
  const inner = 0.62 * radius;
  if (distance <= inner) return 1;
  const c = 0.5 + 0.5 * Math.cos((Math.PI * (distance - inner)) / (radius - inner));
  return c * c;
}

function sampleMonoPsf(
  mono: Float64Array,
  n: number,
  dxOut: number,
  dyOut: number,
  scale: number,
): number {
  const half = n * 0.5;
  if (scale <= 1.15) {
    const fx = half + dxOut * scale;
    const fy = half + dyOut * scale;
    if (fx < 0 || fx >= n - 1 || fy < 0 || fy >= n - 1) return 0;
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const tx = fx - ix;
    const ty = fy - iy;
    const i00 = iy * n + ix;
    const top = mono[i00]! * (1 - tx) + mono[i00 + 1]! * tx;
    const bot = mono[i00 + n]! * (1 - tx) + mono[i00 + n + 1]! * tx;
    return (top * (1 - ty) + bot * ty) * scale * scale;
  }

  const xMin = half + (dxOut - 0.5) * scale;
  const xMax = half + (dxOut + 0.5) * scale;
  const yMin = half + (dyOut - 0.5) * scale;
  const yMax = half + (dyOut + 0.5) * scale;
  if (xMax <= 0 || xMin >= n || yMax <= 0 || yMin >= n) return 0;
  const ix0 = Math.max(0, Math.floor(xMin));
  const ix1 = Math.min(n - 1, Math.floor(xMax));
  const iy0 = Math.max(0, Math.floor(yMin));
  const iy1 = Math.min(n - 1, Math.floor(yMax));
  let sum = 0;
  for (let iy = iy0; iy <= iy1; iy++) {
    const wy = Math.min(yMax, iy + 1) - Math.max(yMin, iy);
    if (!(wy > 0)) continue;
    const row = iy * n;
    for (let ix = ix0; ix <= ix1; ix++) {
      const wx = Math.min(xMax, ix + 1) - Math.max(xMin, ix);
      if (!(wx > 0)) continue;
      sum += mono[row + ix]! * wx * wy;
    }
  }
  return sum;
}

function measureOuterAzimuthalProfile(mono: Float64Array, n: number, bins = 720): { readonly profile: Float64Array; readonly rMeas: number } {
  const half = n * 0.5;
  const rLo = 0.36 * half;
  const rHi = 0.60 * half;
  const rMeas = 0.48 * half;
  const sum = new Float64Array(bins);
  const weight = new Float64Array(bins);
  const loInt = Math.max(0, Math.floor(half - rHi - 1));
  const hiInt = Math.min(n - 1, Math.ceil(half + rHi + 1));
  for (let y = loInt; y <= hiInt; y++) {
    const dy = y - half;
    const row = y * n;
    for (let x = loInt; x <= hiInt; x++) {
      const dx = x - half;
      const r2 = dx * dx + dy * dy;
      const r = Math.sqrt(r2);
      if (r < rLo || r > rHi) continue;
      const ang = Math.atan2(dy, dx);
      const bin = (((ang / (2 * Math.PI)) * bins) % bins + bins) % bins;
      const b0 = Math.floor(bin);
      const f = bin - b0;
      const b1 = (b0 + 1) % bins;
      // source: smoothstepped 1-texel pupil edge attenuates high-frequency Fraunhofer tail by sinc^2(0.5*r/half)
      const q = (0.5 * Math.PI * r) / half;
      const sinc = q > 1e-4 ? Math.sin(q) / q : 1;
      const edgeComp = 1 / Math.max(0.35, sinc * sinc);
      const val = mono[row + x]! * r2 * r * edgeComp;
      sum[b0]! += val * (1 - f);
      weight[b0]! += 1 - f;
      sum[b1]! += val * f;
      weight[b1]! += f;
    }
  }
  const profile = new Float64Array(bins);
  for (let i = 0; i < bins; i++) {
    profile[i] = weight[i]! > 0 ? sum[i]! / weight[i]! : 0;
  }
  return { profile, rMeas };
}

export function computeWavePsf(field: WavePupilField, options: WavePsfOptions): WavePsfResult {
  const n = field.gridSize;
  const n2 = n * n;
  const half = n >> 1;
  const duMm = field.windowMm / n;
  const samples = options.wavelengths ?? cieEyeSpectralWeights(14);
  const outSize = options.outputSize;
  const outHalf = (outSize - 1) * 0.5;
  const outRgb = new Float32Array(outSize * outSize * 3);
  const refNm = options.referenceWavelengthNm ?? 550;

  let idealArea = 0;
  let idealAmpSum = 0;
  let passedArea = 0;
  const idealAmp = field.idealAmplitude ?? field.amplitude;
  for (let i = 0; i < n2; i++) {
    const ai = idealAmp[i]!;
    const aa = field.amplitude[i]!;
    idealArea += ai * ai;
    idealAmpSum += ai;
    passedArea += aa * aa;
  }
  if (!(idealArea > 0)) {
    return {
      size: outSize,
      angularStepRad: options.outputAngularStepRad,
      rgb: outRgb,
      transmittedFraction: 0,
      strehlAtRef: 0,
      idealPeakAtRef: 0,
      sumRgb: [0, 0, 0],
    };
  }

  const transmittedFraction = passedArea / idealArea;
  const invNorm = 1 / (n2 * idealArea);
  const idealPeakAtRef = (idealAmpSum * idealAmpSum) * invNorm;

  const hasChromaticOpd = Boolean(field.chromaticDefocusDioptres);
  const hasForeground = Boolean(field.foregroundAmplitude && (field.foregroundDistanceMm ?? 0) > 0);
  const hasNearVergence = Boolean(field.nearSourceVergenceMm && Math.abs(field.nearSourceVergenceMm) > 1e-6);
  const hasExtraAmp = Boolean(field.extraAmplitudeAtWavelength);

  let opdMax = 0;
  for (let i = 0; i < n2; i++) {
    const a = Math.abs(field.opdUm[i]!);
    if (a > opdMax) opdMax = a;
  }
  const achromaticZeroPhase = !hasChromaticOpd && !hasForeground && !hasNearVergence && !hasExtraAmp && opdMax < 1e-9;

  const re = new Float64Array(n2);
  const im = new Float64Array(n2);
  const fgRe = hasForeground ? new Float64Array(n2) : null;
  const fgIm = hasForeground ? new Float64Array(n2) : null;
  const mono = new Float64Array(n2);

  let cachedMono: Float64Array | null = null;
  let cachedProfile: Float64Array | null = null;
  let strehlAtRef = 1;
  let bestRefDiff = Infinity;

  const computeMono = (wavelengthNm: number) => {
    const lamUm = wavelengthNm * 1e-3;
    const phaseFactor = (2 * Math.PI) / lamUm;
    const defocusD = field.chromaticDefocusDioptres ? field.chromaticDefocusDioptres(wavelengthNm) : 0;
    const extraAmp = field.extraAmplitudeAtWavelength ? field.extraAmplitudeAtWavelength(wavelengthNm) : null;

    let frontRe: Float64Array | null = null;
    let frontIm: Float64Array | null = null;
    if (hasForeground && fgRe && fgIm && field.foregroundAmplitude && field.foregroundDistanceMm) {
      for (let i = 0; i < n2; i++) {
        fgRe[i] = field.foregroundAmplitude[i]!;
        fgIm[i] = 0;
      }
      const prop = fresnelPropagate2d(fgRe, fgIm, n, field.windowMm, wavelengthNm, field.foregroundDistanceMm);
      frontRe = prop.re;
      frontIm = prop.im;
    }

    for (let y = 0; y < n; y++) {
      const yMm = (y - half + 0.5) * duMm;
      const row = y * n;
      for (let x = 0; x < n; x++) {
        const idx = row + x;
        const amp = field.amplitude[idx]! * (extraAmp ? extraAmp[idx]! : 1);
        if (amp <= 0) {
          re[idx] = 0;
          im[idx] = 0;
          continue;
        }
        const xMm = (x - half + 0.5) * duMm;
        const r2Mm = xMm * xMm + yMm * yMm;
        const wUm = field.opdUm[idx]! + 0.5 * defocusD * r2Mm;
        const phase = phaseFactor * wUm;
        const sign = ((x + y) & 1) === 0 ? 1 : -1;
        const c = Math.cos(phase) * sign * amp;
        const s = Math.sin(phase) * sign * amp;
        if (frontRe && frontIm) {
          const fr = frontRe[idx]!;
          const fi = frontIm[idx]!;
          re[idx] = c * fr - s * fi;
          im[idx] = c * fi + s * fr;
        } else {
          re[idx] = c;
          im[idx] = s;
        }
      }
    }

    if (hasNearVergence && field.nearSourceVergenceMm) {
      const prop = fresnelPropagate2d(re, im, n, field.windowMm, wavelengthNm, field.nearSourceVergenceMm);
      for (let i = 0; i < n2; i++) {
        re[i] = prop.re[i]!;
        im[i] = prop.im[i]!;
      }
    }

    transform2d(re, im, n, false);
    let peak = 0;
    for (let i = 0; i < n2; i++) {
      const p = (re[i]! * re[i]! + im[i]! * im[i]!) * invNorm;
      mono[i] = p;
      if (p > peak) peak = p;
    }
    return peak;
  };

  for (let wi = 0; wi < samples.length; wi++) {
    const sample = samples[wi]!;
    const wavelengthNm = sample.wavelengthNm;
    const [wR, wG, wB] = sample.rgbWeight;
    if (wR + wG + wB <= 0) continue;

    let peak: number;
    let activeMono: Float64Array;
    let activeProfile: Float64Array | null = null;
    if (achromaticZeroPhase) {
      if (!cachedMono) {
        peak = computeMono(wavelengthNm);
        cachedMono = new Float64Array(mono);
        if (options.extendAsymptoticWings) {
          cachedProfile = measureOuterAzimuthalProfile(cachedMono, n).profile;
        }
      } else {
        peak = cachedMono[half * n + half]!;
      }
      activeMono = cachedMono;
      activeProfile = cachedProfile;
    } else {
      peak = computeMono(wavelengthNm);
      activeMono = mono;
      if (options.extendAsymptoticWings) {
        activeProfile = measureOuterAzimuthalProfile(activeMono, n).profile;
      }
    }

    const refDiff = Math.abs(wavelengthNm - refNm);
    if (refDiff < bestRefDiff) {
      bestRefDiff = refDiff;
      strehlAtRef = idealPeakAtRef > 0 ? peak / idealPeakAtRef : 0;
    }

    const dThetaLam = (wavelengthNm * 1e-6) / field.windowMm;
    const scale = options.outputAngularStepRad / dThetaLam;
    const fftBlendLo = 0.42 * half;
    const fftBlendHi = 0.62 * half;
    const bins = activeProfile ? activeProfile.length : 0;
    const rotSign = options.rotate180 ? -1 : 1;

    for (let oy = 0; oy < outSize; oy++) {
      const dyOut = (oy - outHalf) * rotSign;
      const row = oy * outSize;
      for (let ox = 0; ox < outSize; ox++) {
        const dxOut = (ox - outHalf) * rotSign;
        const rFft = Math.hypot(dxOut, dyOut) * scale;
        let val = 0;
        if (rFft < fftBlendHi) {
          val = sampleMonoPsf(activeMono, n, dxOut, dyOut, scale);
        }
        if (activeProfile && rFft > fftBlendLo) {
          const ang = Math.atan2(dyOut, dxOut);
          const binF = (((ang / (2 * Math.PI)) * bins) % bins + bins) % bins;
          const b0 = Math.floor(binF);
          const f = binF - b0;
          const b1 = (b0 + 1) % bins;
          // source: Fraunhofer angular-wedge intensity falls as 1/r^3 -> pixel flux scales as 1/(rPx^3 * scale) proportional to lambda*N/pitch
          const rFftSafe = Math.max(1e-3, rFft);
          const asym = (activeProfile[b0]! * (1 - f) + activeProfile[b1]! * f) / (rFftSafe * rFftSafe * rFftSafe);
          const asymScaled = asym * scale * scale;
          if (rFft >= fftBlendHi) {
            val = asymScaled;
          } else {
            const t = (rFft - fftBlendLo) / (fftBlendHi - fftBlendLo);
            const blend = t * t * (3 - 2 * t);
            val = val * (1 - blend) + asymScaled * blend;
          }
        }
        if (val <= 0) continue;
        const dst = (row + ox) * 3;
        outRgb[dst]! += val * wR;
        outRgb[dst + 1]! += val * wG;
        outRgb[dst + 2]! += val * wB;
      }
    }
  }

  const maxOutR = outHalf;
  if (options.circularTaper !== false) {
    for (let oy = 0; oy < outSize; oy++) {
      const dy = oy - outHalf;
      const row = oy * outSize;
      for (let ox = 0; ox < outSize; ox++) {
        const dx = ox - outHalf;
        const w = circularEaseOut(Math.hypot(dx, dy), maxOutR);
        const dst = (row + ox) * 3;
        outRgb[dst]! *= w;
        outRgb[dst + 1]! *= w;
        outRgb[dst + 2]! *= w;
      }
    }
  }

  const sum: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < outSize * outSize; i++) {
    sum[0] += outRgb[i * 3]!;
    sum[1] += outRgb[i * 3 + 1]!;
    sum[2] += outRgb[i * 3 + 2]!;
  }
  for (let c = 0; c < 3; c++) {
    if (sum[c]! > 1e-18) {
      const norm = transmittedFraction / sum[c]!;
      for (let i = 0; i < outSize * outSize; i++) {
        outRgb[i * 3 + c] = outRgb[i * 3 + c]! * norm;
      }
      sum[c] = transmittedFraction;
    }
  }

  return {
    size: outSize,
    angularStepRad: options.outputAngularStepRad,
    rgb: outRgb,
    transmittedFraction,
    strehlAtRef,
    idealPeakAtRef,
    sumRgb: sum,
  };
}

export function convolvePsfWithDisc(
  psfRgb: Float32Array,
  size: number,
  discRadiusPx: number,
): Float32Array {
  if (!(discRadiusPx > 0.35)) return new Float32Array(psfRgb);
  let fftN = 1;
  while (fftN < size + Math.ceil(discRadiusPx * 2) + 4) fftN <<= 1;
  const n2 = fftN * fftN;
  const half = (size - 1) * 0.5;
  const discRe = new Float64Array(n2);
  const discIm = new Float64Array(n2);
  const rMax = Math.ceil(discRadiusPx + 1);
  let discSum = 0;
  for (let dy = -rMax; dy <= rMax; dy++) {
    for (let dx = -rMax; dx <= rMax; dx++) {
      const dist = Math.hypot(dx, dy);
      const t = Math.max(0, Math.min(1, 0.5 + discRadiusPx - dist));
      const w = t * t * (3 - 2 * t);
      if (!(w > 0)) continue;
      // source: Eddington limb darkening I(mu) = 0.4 + 0.6 * mu for solar disc
      const mu = Math.sqrt(Math.max(0, 1 - Math.min(1, (dist / Math.max(0.5, discRadiusPx)) ** 2)));
      const limb = w * (0.4 + 0.6 * mu);
      const kx = ((dx % fftN) + fftN) % fftN;
      const ky = ((dy % fftN) + fftN) % fftN;
      discRe[ky * fftN + kx] = limb;
      discSum += limb;
    }
  }
  if (discSum > 0) for (let i = 0; i < n2; i++) discRe[i]! /= discSum;
  transform2d(discRe, discIm, fftN, false);

  const out = new Float32Array(psfRgb.length);
  const bufRe = new Float64Array(n2);
  const bufIm = new Float64Array(n2);
  for (let c = 0; c < 3; c++) {
    bufRe.fill(0);
    bufIm.fill(0);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        bufRe[y * fftN + x] = psfRgb[(y * size + x) * 3 + c]!;
      }
    }
    transform2d(bufRe, bufIm, fftN, false);
    for (let i = 0; i < n2; i++) {
      const ar = bufRe[i]!;
      const ai = bufIm[i]!;
      const br = discRe[i]!;
      const bi = discIm[i]!;
      bufRe[i] = ar * br - ai * bi;
      bufIm[i] = ar * bi + ai * br;
    }
    transform2d(bufRe, bufIm, fftN, true);
    let chSum = 0;
    for (let y = 0; y < size; y++) {
      const dy = y - half;
      for (let x = 0; x < size; x++) {
        const dx = x - half;
        const v = Math.max(0, bufRe[y * fftN + x]!) * circularEaseOut(Math.hypot(dx, dy), half);
        out[(y * size + x) * 3 + c] = v;
        chSum += v;
      }
    }
    let srcSum = 0;
    for (let i = 0; i < size * size; i++) srcSum += psfRgb[i * 3 + c]!;
    if (chSum > 1e-18 && srcSum > 1e-18) {
      const norm = srcSum / chSum;
      for (let i = 0; i < size * size; i++) out[i * 3 + c] = out[i * 3 + c]! * norm;
    }
  }
  return out;
}
