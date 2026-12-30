// source: legacy reef-life/develop.py and living-ground/develop.py underwater film development curve
import { linearToSrgbScalar, rec709Luma } from '../../../../../src/core/physics/light/srgb.twin';
import { Rand } from '../../../../../src/makers/life/flora/growth/kit';
import type { CpuImageMetrics } from '../../../../../src/makers/life/reef/picture';
import type { ReefRenderHints } from '../../../../../src/makers/life/reef/proof';

function boxBlur1d(
  src: Float32Array,
  dst: Float32Array,
  width: number,
  height: number,
  radius: number,
  horizontal: boolean,
): void {
  const win = 2 * radius + 1;
  const inv = 1 / win;
  if (horizontal) {
    for (let y = 0; y < height; y++) {
      const row = y * width;
      let acc = src[row]! * (radius + 1);
      for (let x = 1; x <= radius; x++) acc += src[row + Math.min(width - 1, x)]!;
      for (let x = 0; x < width; x++) {
        dst[row + x] = acc * inv;
        const addX = Math.min(width - 1, x + radius + 1);
        const subX = Math.max(0, x - radius);
        acc += src[row + addX]! - src[row + subX]!;
      }
    }
  } else {
    for (let x = 0; x < width; x++) {
      let acc = src[x]! * (radius + 1);
      for (let y = 1; y <= radius; y++) acc += src[Math.min(height - 1, y) * width + x]!;
      for (let y = 0; y < height; y++) {
        dst[y * width + x] = acc * inv;
        const addY = Math.min(height - 1, y + radius + 1);
        const subY = Math.max(0, y - radius);
        acc += src[addY * width + x]! - src[subY * width + x]!;
      }
    }
  }
}

function blur2d(src: Float32Array, width: number, height: number, radius: number): Float32Array {
  const tmp = new Float32Array(width * height);
  const res = new Float32Array(width * height);
  boxBlur1d(src, tmp, width, height, radius, true);
  boxBlur1d(tmp, res, width, height, radius, false);
  return res;
}

// source: living-ground/develop.py glare PSF (0.965 delta + 0.035 power-law halo)
function applyOpticalGlare(channel: Float32Array, width: number, height: number, share: number): void {
  if (share <= 0) return;
  const pixelCount = width * height;
  const tmp = new Float32Array(pixelCount);
  const r1 = Math.max(1, Math.round((width / 1600) * 3));
  const r2 = Math.max(3, Math.round((width / 1600) * 11));
  const r3 = Math.max(8, Math.round((width / 1600) * 34));

  const b1 = new Float32Array(pixelCount);
  boxBlur1d(channel, tmp, width, height, r1, true);
  boxBlur1d(tmp, b1, width, height, r1, false);

  const b2 = new Float32Array(pixelCount);
  boxBlur1d(b1, tmp, width, height, r2, true);
  boxBlur1d(tmp, b2, width, height, r2, false);

  const b3 = new Float32Array(pixelCount);
  boxBlur1d(b2, tmp, width, height, r3, true);
  boxBlur1d(tmp, b3, width, height, r3, false);

  const keep = 1 - share;
  const w1 = share * 0.56;
  const w2 = share * 0.29;
  const w3 = share * 0.15;
  for (let i = 0; i < pixelCount; i++) {
    channel[i] = channel[i]! * keep + b1[i]! * w1 + b2[i]! * w2 + b3[i]! * w3;
  }
}

// source: living-ground/develop.py edge-preserving guided-filter local shadow lift
function applyLocalShadowLift(
  linR: Float32Array,
  linG: Float32Array,
  linB: Float32Array,
  width: number,
  height: number,
  amount: number,
): void {
  if (amount <= 0) return;
  const pixelCount = width * height;
  const logLuma = new Float32Array(pixelCount);
  for (let i = 0; i < pixelCount; i++) {
    const y = rec709Luma([linR[i]!, linG[i]!, linB[i]!]);
    logLuma[i] = Math.log2(Math.max(1e-4, y));
  }

  const block = Math.max(1, Math.floor(width / 400));
  const sw = Math.max(4, Math.floor(width / block));
  const sh = Math.max(4, Math.floor(height / block));
  const small = new Float32Array(sw * sh);
  const smallSq = new Float32Array(sw * sh);
  const invBlockArea = 1 / (block * block);

  for (let sy = 0; sy < sh; sy++) {
    for (let sx = 0; sx < sw; sx++) {
      let sum = 0;
      for (let dy = 0; dy < block; dy++) {
        const row = (sy * block + dy) * width + sx * block;
        for (let dx = 0; dx < block; dx++) sum += logLuma[row + dx]!;
      }
      const mean = sum * invBlockArea;
      const idx = sy * sw + sx;
      small[idx] = mean;
      smallSq[idx] = mean * mean;
    }
  }

  const radius = Math.max(3, Math.floor(sw / 22));
  const meanBlur = blur2d(small, sw, sh, radius);
  const sqBlur = blur2d(smallSq, sw, sh, radius);
  const coefA = new Float32Array(sw * sh);
  const coefB = new Float32Array(sw * sh);
  for (let i = 0; i < sw * sh; i++) {
    const variance = Math.max(0, sqBlur[i]! - meanBlur[i]! * meanBlur[i]!);
    const a = variance / (variance + 0.9);
    coefA[i] = a;
    coefB[i] = meanBlur[i]! * (1 - a);
  }
  const guideA = blur2d(coefA, sw, sh, radius);
  const guideB = blur2d(coefB, sw, sh, radius);

  const midLog = Math.log2(0.16);
  const scaleX = sw / width;
  const scaleY = sh / height;
  for (let y = 0; y < height; y++) {
    const fy = Math.min(sh - 1.0001, Math.max(0, (y + 0.5) * scaleY - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(sh - 1, y0 + 1);
    const ty = fy - y0;
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const fx = Math.min(sw - 1.0001, Math.max(0, (x + 0.5) * scaleX - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(sw - 1, x0 + 1);
      const tx = fx - x0;
      const i00 = y0 * sw + x0;
      const i10 = y0 * sw + x1;
      const i01 = y1 * sw + x0;
      const i11 = y1 * sw + x1;
      const ga = (guideA[i00]! * (1 - tx) + guideA[i10]! * tx) * (1 - ty)
        + (guideA[i01]! * (1 - tx) + guideA[i11]! * tx) * ty;
      const gb = (guideB[i00]! * (1 - tx) + guideB[i10]! * tx) * (1 - ty)
        + (guideB[i01]! * (1 - tx) + guideB[i11]! * tx) * ty;
      const pix = row + x;
      const baseLog = ga * logLuma[pix]! + gb;
      const liftShadow = Math.min(5, Math.max(0, midLog - baseLog)) * amount;
      const pullHigh = Math.min(6, Math.max(0, baseLog - midLog - 1.5)) * amount * 0.5;
      const factor = Math.pow(2, liftShadow - pullHigh);
      linR[pix] = linR[pix]! * factor;
      linG[pix] = linG[pix]! * factor;
      linB[pix] = linB[pix]! * factor;
    }
  }
}

// source: living-ground/develop.py center-weighted 90th-percentile log-mean light meter
export function meterExposureStops(
  linR: Float32Array,
  linG: Float32Array,
  linB: Float32Array,
  width: number,
  height: number,
): number {
  const pixelCount = width * height;
  const logLuma = new Float32Array(pixelCount);
  const sampleStride = Math.max(1, Math.floor(pixelCount / 16384));
  const samples: number[] = [];
  for (let i = 0; i < pixelCount; i++) {
    const y = rec709Luma([linR[i]!, linG[i]!, linB[i]!]);
    const lv = Math.log2(Math.max(1e-5, y));
    logLuma[i] = lv;
    if (i % sampleStride === 0) samples.push(lv);
  }
  samples.sort((a, b) => a - b);
  const top90 = samples[Math.min(samples.length - 1, Math.floor(samples.length * 0.9))] ?? 0;

  let weightSum = 0;
  let logSum = 0;
  for (let y = 0; y < height; y++) {
    const dy = (y / height - 0.58) / 0.38;
    const wy = Math.exp(-(dy * dy));
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const dx = (x / width - 0.5) / 0.45;
      const lv = logLuma[row + x]!;
      const k = wy * Math.exp(-(dx * dx)) * (lv > top90 ? 0.35 : 1);
      logSum += lv * k;
      weightSum += k;
    }
  }
  return Math.log2(0.135) - logSum / Math.max(1e-9, weightSum);
}

// source: living-ground/draw/src/calm.rs depth- and luma-guided edge-preserving denoiser for Monte Carlo grain
function denoiseUnderwaterHdr(
  linR: Float32Array,
  linG: Float32Array,
  linB: Float32Array,
  depthsM: Float32Array,
  width: number,
  height: number,
): void {
  const pixelCount = width * height;
  const srcR = Float32Array.from(linR);
  const srcG = Float32Array.from(linG);
  const srcB = Float32Array.from(linB);
  const logY = new Float32Array(pixelCount);
  for (let i = 0; i < pixelCount; i++) {
    logY[i] = Math.log2(Math.max(1e-4, rec709Luma([srcR[i]!, srcG[i]!, srcB[i]!])));
  }
  const rad = 2;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const p = row + x;
      const dp = depthsM[p]!;
      const yp = logY[p]!;
      const rp = srcR[p]!;
      const gp = srcG[p]!;
      const bp = srcB[p]!;
      const skyP = dp > 1e5;
      let sumR = rp;
      let sumG = gp;
      let sumB = bp;
      let sumW = 1;
      for (let dy = -rad; dy <= rad; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        const nRow = ny * width;
        for (let dx = -rad; dx <= rad; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          if (nx < 0 || nx >= width) continue;
          const q = nRow + nx;
          const dq = depthsM[q]!;
          if (skyP !== (dq > 1e5)) continue;
          const depthRel = skyP ? 0 : Math.abs(dp - dq) / (0.04 * Math.min(dp, dq) + 0.025);
          if (depthRel > 3.5) continue;
          const dY = yp - logY[q]!;
          const rq = srcR[q]!;
          const gq = srcG[q]!;
          const bq = srcB[q]!;
          const chroma = Math.abs(rp - rq) + Math.abs(gp - gq) + Math.abs(bp - bq);
          const chromaScale = Math.max(0.08, rp + gp + bp + rq + gq + bq);
          const dC = chroma / chromaScale;
          const w = Math.exp(-0.22 * (dx * dx + dy * dy) - 0.85 * depthRel - 1.8 * dY * dY - 6.0 * dC * dC);
          sumR += rq * w;
          sumG += gq * w;
          sumB += bq * w;
          sumW += w;
        }
      }
      const invW = 1 / sumW;
      linR[p] = sumR * invW;
      linG[p] = sumG * invW;
      linB[p] = sumB * invW;
    }
  }
}

// source: legacy reef-life/develop.py underwater film development (white card, meter, glare, local lift, roll-off, sRGB)
export function developUnderwaterFilm(
  hdr: Float32Array,
  width: number,
  height: number,
  cardRgb: readonly [number, number, number],
  hints: ReefRenderHints,
  depthsM: Float32Array,
): { readonly rgba: Uint8ClampedArray; readonly metrics: CpuImageMetrics } {
  const pixelCount = width * height;
  const linR = new Float32Array(pixelCount);
  const linG = new Float32Array(pixelCount);
  const linB = new Float32Array(pixelCount);

  const cardLuma = Math.max(1e-9, rec709Luma([cardRgb[0], cardRgb[1], cardRgb[2]]));
  const cardMax = Math.max(cardRgb[0], cardRgb[1], cardRgb[2]);
  const white = cardMax > 1e-6 ? hints.whiteBalance : 0;
  const wbR = white > 0 ? Math.pow(Math.max(0.06, cardRgb[0] / cardLuma), -white) : 1;
  const wbG = white > 0 ? Math.pow(Math.max(0.06, cardRgb[1] / cardLuma), -white) : 1;
  const wbB = white > 0 ? Math.pow(Math.max(0.06, cardRgb[2] / cardLuma), -white) : 1;

  for (let i = 0; i < pixelCount; i++) {
    linR[i] = Math.max(0, hdr[4 * i]!) * wbR;
    linG[i] = Math.max(0, hdr[4 * i + 1]!) * wbG;
    linB[i] = Math.max(0, hdr[4 * i + 2]!) * wbB;
  }

  if (!hints.infrared800nm && width >= 64) {
    denoiseUnderwaterHdr(linR, linG, linB, depthsM, width, height);
  }

  const meterStops = 0.88 * meterExposureStops(linR, linG, linB, width, height);
  const gain = Math.pow(2, meterStops + hints.stops + 0.35);
  const satScale = 0.92 + 0.16 * hints.punch;

  for (let i = 0; i < pixelCount; i++) {
    linR[i] = Math.min(60, linR[i]! * gain);
    linG[i] = Math.min(60, linG[i]! * gain);
    linB[i] = Math.min(60, linB[i]! * gain);
  }

  const glareShare = hints.infrared800nm ? 0 : 0.035;
  applyOpticalGlare(linR, width, height, glareShare);
  applyOpticalGlare(linG, width, height, glareShare);
  applyOpticalGlare(linB, width, height, glareShare);

  if (hints.lift > 0) {
    applyLocalShadowLift(linR, linG, linB, width, height, hints.lift);
  }

  const rgba = new Uint8ClampedArray(pixelCount * 4);
  const ditherRng = new Rand(1);
  let hits = 0;
  let sumLuma = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let maxLuma = 0;
  let sumDepth = 0;

  const roll = (x: number): number => (x < 0.32 ? x : 0.32 + 0.68 * (1 - Math.exp(-(x - 0.32) / 0.68)));

  for (let i = 0; i < pixelCount; i++) {
    const d = depthsM[i]!;
    if (d < 1e8) {
      hits++;
      sumDepth += d;
    }
    let r = linR[i]!;
    let g = linG[i]!;
    let b = linB[i]!;
    const y0 = rec709Luma([r, g, b]);
    r = Math.max(0, y0 + (r - y0) * satScale);
    g = Math.max(0, y0 + (g - y0) * satScale);
    b = Math.max(0, y0 + (b - y0) * satScale);

    const qr = 1.05 * Math.pow(r, 1.12) * r / (r + 0.006);
    const qg = 1.05 * Math.pow(g, 1.12) * g / (g + 0.006);
    const qb = 1.05 * Math.pow(b, 1.12) * b / (b + 0.006);
    const top = Math.max(qr, qg, qb, 1e-9);
    const fTop = roll(top) / top;
    const vr = Math.min(1, Math.max(0, 0.45 * (qr * fTop) + 0.55 * roll(qr)));
    const vg = Math.min(1, Math.max(0, 0.45 * (qg * fTop) + 0.55 * roll(qg)));
    const vb = Math.min(1, Math.max(0, 0.45 * (qb * fTop) + 0.55 * roll(qb)));

    const luma = rec709Luma([vr, vg, vb]);
    sumLuma += luma;
    sumR += vr;
    sumG += vg;
    sumB += vb;
    if (luma > maxLuma) maxLuma = luma;

    rgba[4 * i] = Math.min(255, Math.max(0, Math.floor(255 * linearToSrgbScalar(vr) + ditherRng.u())));
    rgba[4 * i + 1] = Math.min(255, Math.max(0, Math.floor(255 * linearToSrgbScalar(vg) + ditherRng.u())));
    rgba[4 * i + 2] = Math.min(255, Math.max(0, Math.floor(255 * linearToSrgbScalar(vb) + ditherRng.u())));
    rgba[4 * i + 3] = 255;
  }

  const invN = 1 / pixelCount;
  const meanR = sumR * invN;
  const meanG = sumG * invN;
  const meanB = sumB * invN;
  return {
    rgba,
    metrics: {
      hitShare: hits * invN,
      meanLuma: sumLuma * invN,
      meanR,
      meanG,
      meanB,
      maxLuma,
      blueToRedRatio: meanB / Math.max(1e-5, meanR),
      greenToRedRatio: meanG / Math.max(1e-5, meanR),
      fluorescenceMeanLuma: hints.blueExcitation ? sumG * invN : 0,
      smokeOpacityMean: 0,
      meanDepthM: hits > 0 ? sumDepth / hits : 0,
      renderedTriangles: 0,
    },
  };
}
