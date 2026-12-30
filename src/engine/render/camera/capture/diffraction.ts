import { fftLine } from '../../../../core/math/fft';
import type { Pixels } from '../../../../core/units';
import { prescriptionFromLensDesign } from '../lens/prescription';
import { buildCameraStarburstKernel } from '../lens/starburst';
import { type AtmosphereConditions, type LightBand } from './input';
import type { LensDesignRecord, TelescopePupilRecord } from './records';

export interface DiffractionMetrics {
  readonly telescopeSpikeEnergy: number;
  readonly starburstEnergy: number;
  readonly effectiveSeeingArcsec: number;
}

export interface PupilOpticsOutput {
  readonly radiance: Float32Array;
  readonly spikeEnergy: number;
  readonly coronaEnergy: number;
  readonly effectiveSeeingArcsec: number;
}

export type PupilOpticsRunner = (
  radiance: Float32Array,
  width: Pixels,
  height: Pixels,
  bands: readonly LightBand[],
  pixelScaleArcsec: number,
  pupil: TelescopePupilRecord | undefined,
  atmosphere?: AtmosphereConditions,
  eyePupilDiameterM?: number,
) => PupilOpticsOutput;

function fft2dSquare(re: Float64Array, im: Float64Array, n: number, inverse: boolean): void {
  const sign: -1 | 1 = inverse ? 1 : -1;
  for (let y = 0; y < n; y++) fftLine(re, im, y * n, 1, n, sign);
  for (let x = 0; x < n; x++) fftLine(re, im, x, n, n, sign);
  if (inverse) {
    const inv = 1 / (n * n);
    for (let i = 0; i < n * n; i++) {
      re[i]! *= inv;
      im[i]! *= inv;
    }
  }
}

function convolveRgbPsf(
  radiance: Float32Array,
  width: Pixels,
  height: Pixels,
  bandCount: number,
  psfRgb: Float32Array,
  psfSize: number,
): { readonly out: Float32Array; readonly displacedEnergy: number } {
  let n = 1;
  while (n < Math.max(width, height) + psfSize) n <<= 1;
  const n2 = n * n;
  const half = (psfSize - 1) >> 1;
  const imgRe = new Float64Array(n2);
  const imgIm = new Float64Array(n2);
  const kerRe = new Float64Array(n2);
  const kerIm = new Float64Array(n2);
  const out = new Float32Array(radiance.length);
  let displacedEnergy = 0;

  for (let b = 0; b < bandCount; b++) {
    const ch = Math.min(b, 2);
    imgRe.fill(0);
    imgIm.fill(0);
    kerRe.fill(0);
    kerIm.fill(0);

    for (let y = 0; y < height; y++) {
      const dstRow = y * n;
      for (let x = 0; x < width; x++) {
        imgRe[dstRow + x] = radiance[(y * width + x) * bandCount + b]!;
      }
    }
    let centerWeight = 0;
    let totalWeight = 0;
    for (let y = 0; y < psfSize; y++) {
      const dy = y - half;
      const ky = ((dy % n) + n) % n;
      for (let x = 0; x < psfSize; x++) {
        const dx = x - half;
        const kx = ((dx % n) + n) % n;
        const v = psfRgb[(y * psfSize + x) * 3 + ch]!;
        kerRe[ky * n + kx] = v;
        totalWeight += v;
        if (dx === 0 && dy === 0) centerWeight = v;
      }
    }

    fft2dSquare(imgRe, imgIm, n, false);
    fft2dSquare(kerRe, kerIm, n, false);
    for (let i = 0; i < n2; i++) {
      const ar = imgRe[i]!;
      const ai = imgIm[i]!;
      const br = kerRe[i]!;
      const bi = kerIm[i]!;
      imgRe[i] = ar * br - ai * bi;
      imgIm[i] = ar * bi + ai * br;
    }
    fft2dSquare(imgRe, imgIm, n, true);

    const wingShare = Math.max(0, totalWeight - centerWeight);
    for (let y = 0; y < height; y++) {
      const srcRow = y * n;
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * bandCount + b;
        const v = Math.max(0, imgRe[srcRow + x]!);
        out[idx] = v;
        displacedEnergy += radiance[idx]! * wingShare;
      }
    }
  }
  return { out, displacedEnergy };
}

export function applyApertureStarburst(
  radiance: Float32Array,
  width: Pixels,
  height: Pixels,
  bands: readonly LightBand[],
  lens: LensDesignRecord,
  fNumber: number,
  pixelScaleArcsec = 120,
): { readonly radiance: Float32Array; readonly starburstEnergy: number } {
  const blades = lens.blades;
  const wideOpen = lens.fNumberRange[0];
  if (!blades || blades.count < 3 || fNumber <= wideOpen * 1.02) {
    return { radiance, starburstEnergy: 0 };
  }
  const prescription = prescriptionFromLensDesign(lens);
  const psfSize = Math.min(97, Math.max(33, (Math.max(width, height) | 1)));
  const kernel = buildCameraStarburstKernel(prescription, {
    fNumber,
    pixelScaleArcsec,
    bands,
    gridSize: 256,
    outputSize: psfSize,
  });
  const conv = convolveRgbPsf(radiance, width, height, bands.length, kernel.psf.rgb, kernel.psf.size);
  return { radiance: conv.out, starburstEnergy: conv.displacedEnergy };
}
