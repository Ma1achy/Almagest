import { fftLine } from '../../../../core/math/fourier/fft';

export interface GlareLobe {
  readonly widthFraction: number;
  readonly weight: number;
}

export interface GlareRecord {
  readonly share: number;
  readonly corePx: number;
  readonly slope: number;
  readonly gaussSigmaPx: number;
  readonly reachPx?: number;
  readonly padMode: 'zero' | 'edge';
  readonly lobes: readonly GlareLobe[];
}

// source: cloud/early-universe film.py (glare).
export const EARLY_GLARE_RECORD: GlareRecord = {
  share: 0.02,
  corePx: 1.2,
  slope: 2.2,
  gaussSigmaPx: 0.55,
  padMode: 'zero',
  lobes: [],
};

// source: cloud/cmb eye.py (glare).
export const EYE_GLARE_RECORD: GlareRecord = {
  share: 0.12,
  corePx: 1.2,
  slope: 0,
  gaussSigmaPx: 1.2,
  padMode: 'edge',
  lobes: [
    { widthFraction: 1 / 240, weight: 0.45 },
    { widthFraction: 1 / 60, weight: 0.35 },
    { widthFraction: 5 / 60, weight: 0.2 },
  ],
};

function nextPow2(n: number): number {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

function fft2d(re: Float64Array, im: Float64Array, w: number, h: number, sign: -1 | 1): void {
  for (let y = 0; y < h; y++) fftLine(re, im, y * w, 1, w, sign);
  for (let x = 0; x < w; x++) fftLine(re, im, x, w, h, sign);
  if (sign === 1) {
    const inv = 1 / (w * h);
    for (let i = 0; i < w * h; i++) {
      re[i]! *= inv;
      im[i]! *= inv;
    }
  }
}

export function applyGlareRgba(
  rgba: Float32Array,
  width: number,
  height: number,
  record: GlareRecord,
  shareOverride?: number,
): Float32Array<ArrayBuffer> {
  const share = shareOverride ?? record.share;
  if (!(share > 0) && !(record.gaussSigmaPx > 0)) return Float32Array.from(rgba);
  const pad = record.padMode === 'edge' ? Math.floor(height / 3) : 0;
  const srcH = height + 2 * pad;
  const srcW = width + 2 * pad;
  const fftW = record.padMode === 'edge' ? nextPow2(srcW) : nextPow2(2 * width);
  const fftH = record.padMode === 'edge' ? nextPow2(srcH) : nextPow2(2 * height);
  const size = fftW * fftH;

  const kRe = new Float64Array(size);
  const kIm = new Float64Array(size);
  if (record.lobes.length > 0) {
    const inv2Core2 = 0.5 / (record.corePx * record.corePx);
    let gaussSum = 0;
    for (let y = 0; y < fftH; y++) {
      const dy = Math.min(y, fftH - y);
      for (let x = 0; x < fftW; x++) {
        const dx = Math.min(x, fftW - x);
        const g = Math.exp(-(dx * dx + dy * dy) * inv2Core2);
        kRe[y * fftW + x] = g;
        gaussSum += g;
      }
    }
    const gScale = (1 - share) / gaussSum;
    for (let i = 0; i < size; i++) kRe[i]! *= gScale;
    for (const lobe of record.lobes) {
      const a = lobe.widthFraction * height;
      const invA2 = 1 / Math.max(1e-12, a * a);
      let lobeSum = 0;
      const tmp = new Float64Array(size);
      for (let y = 0; y < fftH; y++) {
        const dy = Math.min(y, fftH - y);
        for (let x = 0; x < fftW; x++) {
          const dx = Math.min(x, fftW - x);
          const v = (1 + (dx * dx + dy * dy) * invA2) ** -1.5;
          tmp[y * fftW + x] = v;
          lobeSum += v;
        }
      }
      const wScale = (share * lobe.weight) / lobeSum;
      for (let i = 0; i < size; i++) kRe[i]! += tmp[i]! * wScale;
    }
    fft2d(kRe, kIm, fftW, fftH, -1);
  } else {
    const reach = record.reachPx ?? width;
    const invCore2 = 1 / (record.corePx * record.corePx);
    const invReach2 = 1 / (reach * reach);
    const expPow = -0.5 * record.slope;
    let wingSum = 0;
    for (let y = 0; y < fftH; y++) {
      const dy = Math.min(y, fftH - y);
      for (let x = 0; x < fftW; x++) {
        const dx = Math.min(x, fftW - x);
        if (x === 0 && y === 0) continue;
        const r2 = dx * dx + dy * dy;
        const v = ((1 + r2 * invCore2) ** expPow) * Math.exp(-r2 * invReach2);
        kRe[y * fftW + x] = v;
        wingSum += v;
      }
    }
    const wScale = wingSum > 0 ? share / wingSum : 0;
    for (let i = 0; i < size; i++) kRe[i]! *= wScale;
    kRe[0] = 1 - share;
    fft2d(kRe, kIm, fftW, fftH, -1);
    if (record.gaussSigmaPx > 0) {
      const cRe = new Float64Array(size);
      const cIm = new Float64Array(size);
      const inv2Sig2 = 0.5 / (record.gaussSigmaPx * record.gaussSigmaPx);
      let cSum = 0;
      for (let y = 0; y < fftH; y++) {
        const dy = Math.min(y, fftH - y);
        for (let x = 0; x < fftW; x++) {
          const dx = Math.min(x, fftW - x);
          const v = Math.exp(-(dx * dx + dy * dy) * inv2Sig2);
          cRe[y * fftW + x] = v;
          cSum += v;
        }
      }
      const cInv = 1 / cSum;
      for (let i = 0; i < size; i++) cRe[i]! *= cInv;
      fft2d(cRe, cIm, fftW, fftH, -1);
      for (let i = 0; i < size; i++) {
        const kr = kRe[i]!, ki = kIm[i]!, cr = cRe[i]!, ci = cIm[i]!;
        kRe[i] = kr * cr - ki * ci;
        kIm[i] = kr * ci + ki * cr;
      }
    }
  }

  const out = new Float32Array(4 * width * height);
  for (let i = 0; i < width * height; i++) out[4 * i + 3] = rgba[4 * i + 3]!;
  const chRe = new Float64Array(size);
  const chIm = new Float64Array(size);
  for (let ch = 0; ch < 3; ch++) {
    chRe.fill(0);
    chIm.fill(0);
    if (record.padMode === 'edge') {
      for (let y = 0; y < fftH; y++) {
        const sy = Math.max(0, Math.min(height - 1, y - pad));
        for (let x = 0; x < fftW; x++) {
          const sx = Math.max(0, Math.min(width - 1, x - pad));
          chRe[y * fftW + x] = rgba[4 * (sy * width + sx) + ch]!;
        }
      }
    } else {
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          chRe[y * fftW + x] = rgba[4 * (y * width + x) + ch]!;
        }
      }
    }
    fft2d(chRe, chIm, fftW, fftH, -1);
    for (let i = 0; i < size; i++) {
      const ar = chRe[i]!, ai = chIm[i]!, br = kRe[i]!, bi = kIm[i]!;
      chRe[i] = ar * br - ai * bi;
      chIm[i] = ar * bi + ai * br;
    }
    fft2d(chRe, chIm, fftW, fftH, 1);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const v = chRe[(y + pad) * fftW + (x + pad)]!;
        out[4 * (y * width + x) + ch] = v > 0 ? v : 0;
      }
    }
  }
  return out;
}

export function blurBandSeparable(
  rgb3: Float32Array,
  width: number,
  height: number,
  sigmasPx: readonly [number, number, number],
): void {
  const tmp = new Float32Array(width * height);
  for (let b = 0; b < 3; b++) {
    const sigma = sigmasPx[b]!;
    if (!(sigma > 0.05)) continue;
    const radius = Math.max(1, Math.min(64, Math.ceil(4 * sigma)));
    const kernel = new Float64Array(2 * radius + 1);
    let sum = 0;
    for (let k = -radius; k <= radius; k++) {
      const w = Math.exp(-0.5 * (k / sigma) ** 2);
      kernel[k + radius] = w;
      sum += w;
    }
    for (let i = 0; i < kernel.length; i++) kernel[i]! /= sum;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let acc = 0;
        for (let k = -radius; k <= radius; k++) {
          const sx = Math.max(0, Math.min(width - 1, x + k));
          acc += kernel[k + radius]! * rgb3[3 * (y * width + sx) + b]!;
        }
        tmp[y * width + x] = acc;
      }
    }
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let acc = 0;
        for (let k = -radius; k <= radius; k++) {
          const sy = Math.max(0, Math.min(height - 1, y + k));
          acc += kernel[k + radius]! * tmp[sy * width + x]!;
        }
        rgb3[3 * (y * width + x) + b] = acc;
      }
    }
  }
}
