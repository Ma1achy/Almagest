import type { Pixels } from '../../../../../core/units';
import type { PhysicalCameraConfig } from '../../../../run/config/camera';
import { PHYSICAL_CAMERA_PRESETS } from '../../../../run/config/physical-cameras.gen';
import type { PupilOpticsRunner } from '../../capture/diffraction';
import { clampRange as clamp } from '../../capture/input';
import type { TelescopePupilRecord } from '../../capture/records';
import { fft2dInPlace, ocularRmsNm } from '../../optics';
import { bandKernel } from './psf';
import { windowWeight } from './response';
import { wingAt, wingShare, wingsOf } from './wings';

const pupilPsfCache = new Map<string, Float32Array>();

function nextPow2(value: number): number {
  let n = 1;
  while (n < value) n <<= 1;
  return n;
}

function physicalCameraForPupil(
  pupil: TelescopePupilRecord,
  pixelScaleArcsec: number,
  seeingArcsec: number,
  airMass: number,
  eyePupilDiameterM?: number,
): PhysicalCameraConfig {
  const base = pupil.presetId ? PHYSICAL_CAMERA_PRESETS[pupil.presetId] : PHYSICAL_CAMERA_PRESETS.ideal_space;
  const isEye = eyePupilDiameterM !== undefined || base.detectorType === 'retina';
  const apertureM = eyePupilDiameterM ?? pupil.apertureDiameterM;
  const effectiveSeeing = seeingArcsec > 0 ? seeingArcsec * Math.pow(Math.max(1, airMass), 0.6) : 0;
  const nativePixelUm = pupil.presetId
    ? base.pixelSizeUm
    : Math.max(0.5, (pixelScaleArcsec * pupil.focalLengthM * 1000) / 206.264806247);
  return {
    ...base,
    detectorType: isEye ? 'retina' : pupil.presetId ? base.detectorType : 'cmos_abg',
    virtualCamera: false,
    apertureDiameterM: apertureM,
    focalLengthM: pupil.focalLengthM,
    pixelSizeUm: nativePixelUm,
    apertureShape: pupil.apertureShape,
    centralObstructionRatio: pupil.centralObstructionRatio,
    outerPupilRatio: pupil.outerPupilRatio,
    spiderVanes: [...pupil.spiderVanes],
    mirrorPadCount: pupil.mirrorPadCount,
    wavefrontRmsNm: isEye ? ocularRmsNm(apertureM) : pupil.wavefrontRmsNm,
    seeingFwhmArcsec: effectiveSeeing,
    aureoleEnergyFrac: pupil.aureoleEnergyFrac,
    aureoleCorePx: pupil.aureoleCorePx,
    aureoleBeta: pupil.aureoleBeta,
    aureoleOuterArcsec: pupil.aureoleOuterArcsec,
    filterFracBandwidth: pupil.filterFracBandwidth,
    pixelResponse: pupil.pixelResponse ?? base.pixelResponse,
    collectingAreaM2: pupil.collectingAreaM2,
    enableRealisticOptics: true,
  };
}

function convolveBandWithKernel(
  radiance: Float32Array,
  out: Float32Array,
  width: Pixels,
  height: Pixels,
  bandCount: number,
  bandIndex: number,
  flux: Float64Array,
  radius: number,
): void {
  const side = 2 * radius + 1;
  if (radius <= 3) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let sum = 0;
        for (let dy = -radius; dy <= radius; dy++) {
          const sy = Math.min(height - 1, Math.max(0, y + dy));
          const kRow = (dy + radius) * side + radius;
          for (let dx = -radius; dx <= radius; dx++) {
            const sx = Math.min(width - 1, Math.max(0, x + dx));
            sum += radiance[(sy * width + sx) * bandCount + bandIndex]! * flux[kRow + dx]!;
          }
        }
        out[(y * width + x) * bandCount + bandIndex] = Math.max(0, sum);
      }
    }
    return;
  }

  const n = nextPow2(Math.max(width, height) + 2 * radius);
  const imgRe = new Float64Array(n * n);
  const imgIm = new Float64Array(n * n);
  const kerRe = new Float64Array(n * n);
  const kerIm = new Float64Array(n * n);

  for (let y = -radius; y < height + radius; y++) {
    const sy = Math.min(height - 1, Math.max(0, y));
    const dy = ((y % n) + n) % n;
    const dstRow = dy * n;
    const srcRow = sy * width;
    for (let x = -radius; x < width + radius; x++) {
      const sx = Math.min(width - 1, Math.max(0, x));
      const dx = ((x % n) + n) % n;
      imgRe[dstRow + dx] = radiance[(srcRow + sx) * bandCount + bandIndex]!;
    }
  }

  for (let dy = -radius; dy <= radius; dy++) {
    const ky = ((dy % n) + n) % n;
    const kRow = (dy + radius) * side + radius;
    for (let dx = -radius; dx <= radius; dx++) {
      const kx = ((dx % n) + n) % n;
      kerRe[ky * n + kx] = flux[kRow + dx]!;
    }
  }

  fft2dInPlace(imgRe, imgIm, n, false);
  fft2dInPlace(kerRe, kerIm, n, false);
  for (let i = 0; i < n * n; i++) {
    const ar = imgRe[i]!, ai = imgIm[i]!, br = kerRe[i]!, bi = kerIm[i]!;
    imgRe[i] = ar * br - ai * bi;
    imgIm[i] = ar * bi + ai * br;
  }
  fft2dInPlace(imgRe, imgIm, n, true);

  for (let y = 0; y < height; y++) {
    const row = y * n;
    for (let x = 0; x < width; x++) {
      out[(y * width + x) * bandCount + bandIndex] = Math.max(0, imgRe[row + x]!);
    }
  }
}

function circulariseKernel(flux: Float64Array, radius: number): Float64Array {
  const side = 2 * radius + 1;
  const tapered = new Float64Array(flux.length);
  let sum = 0;
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const idx = (dy + radius) * side + (dx + radius);
      const val = flux[idx]! * windowWeight(Math.hypot(dx, dy), radius);
      tapered[idx] = val;
      sum += val;
    }
  }
  if (sum > 0) for (let i = 0; i < tapered.length; i++) tapered[i]! /= sum;
  else tapered[radius * side + radius] = 1;
  return tapered;
}

interface BrightPixel {
  readonly x: number;
  readonly y: number;
  readonly peak: number;
  readonly excess: Float64Array;
}

function extractBrightExcess(
  radiance: Float32Array,
  width: Pixels,
  height: Pixels,
  bandCount: number,
  maxSources: number,
): readonly BrightPixel[] {
  const pixelCount = width * height;
  const bg = new Float64Array(bandCount);
  let globalMax = 0;

  const stride = Math.max(1, Math.floor(pixelCount / 2048));
  for (let b = 0; b < bandCount; b++) {
    const samples: number[] = [];
    for (let i = 0; i < pixelCount; i += stride) samples.push(radiance[i * bandCount + b]!);
    samples.sort((a, c) => a - c);
    bg[b] = samples[Math.floor(samples.length * 0.5)] ?? 0;
  }

  for (let i = 0; i < pixelCount; i++) {
    const base = i * bandCount;
    for (let b = 0; b < bandCount; b++) {
      const ex = radiance[base + b]! - bg[b]!;
      if (ex > globalMax) globalMax = ex;
    }
  }
  if (!(globalMax > 1e-18)) return [];

  const threshold = Math.max(globalMax * 1e-3, Math.max(...bg) * 4);
  const found: BrightPixel[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const base = (y * width + x) * bandCount;
      let peak = 0;
      for (let b = 0; b < bandCount; b++) {
        const ex = radiance[base + b]! - bg[b]!;
        if (ex > peak) peak = ex;
      }
      if (peak <= threshold) continue;
      const excess = new Float64Array(bandCount);
      for (let b = 0; b < bandCount; b++) excess[b] = Math.max(0, radiance[base + b]! - bg[b]!);
      found.push({ x, y, peak, excess });
    }
  }
  found.sort((a, b) => b.peak - a.peak);
  return found.slice(0, maxSources);
}

export const applyTelescopeDiffraction: PupilOpticsRunner = (
  radiance,
  width,
  height,
  bands,
  pixelScaleArcsec,
  pupil,
  atmosphere,
  eyePupilDiameterM,
) => {
  if (!pupil) {
    return { radiance, spikeEnergy: 0, coronaEnergy: 0, effectiveSeeingArcsec: atmosphere?.seeingArcsec ?? 0 };
  }
  const seeingArcsec = atmosphere ? atmosphere.seeingArcsec : pupil.seeingFwhmArcsec;
  const airMass = atmosphere?.airMass ?? 1;
  const isEye = eyePupilDiameterM !== undefined || pupil.presetId === 'human_eye';
  const hasStruts = pupil.spiderVanes.length > 0 || pupil.apertureShape !== 'circular';
  const hasOptics = hasStruts || isEye || pupil.centralObstructionRatio > 0 ||
    pupil.wavefrontRmsNm > 0 || seeingArcsec > 0 || pupil.aureoleEnergyFrac > 0;
  if (!hasOptics) {
    return { radiance, spikeEnergy: 0, coronaEnergy: 0, effectiveSeeingArcsec: 0 };
  }

  const bandCount = bands.length;
  const cam = physicalCameraForPupil(pupil, pixelScaleArcsec, seeingArcsec, airMass, eyePupilDiameterM);
  const wavelengthsUm = bands.map(b => b.wavelengthUm);
  const shortest = Math.min(...wavelengthsUm);
  const longest = Math.max(...wavelengthsUm);
  const maxKernelR = Math.min(Math.max(width, height), 120);
  const minimumSupport = seeingArcsec > 0 && hasStruts ? Math.min(maxKernelR, Math.ceil(Math.max(width, height) * 0.5)) : 0;

  const out = new Float32Array(radiance.length);
  const radii: number[] = [];

  for (let b = 0; b < bandCount; b++) {
    const kernel = bandKernel(
      cam,
      wavelengthsUm[b]!,
      pixelScaleArcsec,
      maxKernelR,
      shortest,
      false,
      longest,
      pupilPsfCache,
      minimumSupport,
    );
    const flux = kernel.radius >= maxKernelR ? circulariseKernel(kernel.flux, kernel.radius) : kernel.flux;
    radii.push(kernel.radius);
    convolveBandWithKernel(radiance, out, width, height, bandCount, b, flux, kernel.radius);
  }

  const wingWaves: [number, number, number] = [
    wavelengthsUm[0] ?? 0.55,
    wavelengthsUm[Math.min(1, bandCount - 1)] ?? wavelengthsUm[0] ?? 0.55,
    wavelengthsUm[Math.min(2, bandCount - 1)] ?? wavelengthsUm[0] ?? 0.55,
  ];
  const wings = wingsOf(cam, wingWaves, pixelScaleArcsec);
  const shares = radii.map((rad, b) => clamp(wingShare(wings, Math.max(1, rad), 1, Math.min(b, 2)), 0, 0.45));
  const brightSources = extractBrightExcess(radiance, width, height, bandCount, 96);

  let wingEnergy = 0;
  let coronaEnergy = 0;

  const seeingSigmaPx = seeingArcsec > 0 ? (seeingArcsec * Math.pow(Math.max(1, airMass), 0.6)) / (2.354820045 * pixelScaleArcsec) : 0;

  if (brightSources.length > 0 && (wings.rays.length > 0 || wings.scatter.amp > 0 || wings.round[0]! > 0)) {
    const minFadeStart = 0.65 * Math.max(1, Math.min(...radii));
    for (const source of brightSources) {
      for (let b = 0; b < bandCount; b++) {
        const share = shares[b]!;
        const centerIdx = (source.y * width + source.x) * bandCount + b;
        out[centerIdx] = Math.max(0, out[centerIdx]! - source.excess[b]! * share);
      }
      for (let y = 0; y < height; y++) {
        const dy = y - source.y;
        for (let x = 0; x < width; x++) {
          const dx = x - source.x;
          const r = Math.hypot(dx, dy);
          if (r <= minFadeStart) continue;
          const dst = (y * width + x) * bandCount;
          for (let b = 0; b < bandCount; b++) {
            const ex = source.excess[b]!;
            if (!(ex > 0)) continue;
            const bandR = Math.max(1, radii[b]!);
            const blend = 1 - windowWeight(r, bandR);
            if (!(blend > 0)) continue;
            const c = Math.min(b, 2);
            let wingVal = wingAt(wings, dx, dy, c);
            if (seeingSigmaPx > 0.35 && wings.rays.length > 0) {
              const rSafe = Math.max(r, 0.5);
              let baseTerm = wings.round[c]! / (rSafe ** 3) +
                wings.scatter.amp * Math.pow(1 + (rSafe / wings.scatter.core) ** 2, -wings.scatter.beta);
              const invNorm = 1 / (Math.sqrt(2 * Math.PI) * seeingSigmaPx);
              const invTwoVar = 0.5 / (seeingSigmaPx * seeingSigmaPx);
              for (const s of wings.rays) {
                const perp = Math.abs(dx * s.y - dy * s.x);
                if (perp > 4.5 * seeingSigmaPx) continue;
                baseTerm += invNorm * Math.exp(-perp * perp * invTwoVar) * (s.k[c]! / (rSafe * rSafe + s.r0[c]! ** 2));
              }
              wingVal = baseTerm;
            }
            const add = ex * blend * wingVal;
            if (add > 0) {
              out[dst + b]! += add;
              wingEnergy += add;
            }
          }
        }
      }
    }
  }

  let spikeEnergy = 0;
  if (hasStruts) {
    spikeEnergy = wingEnergy;
    if (spikeEnergy === 0 && brightSources.length > 0) {
      for (const source of brightSources) {
        for (let b = 0; b < bandCount; b++) spikeEnergy += source.excess[b]! * (shares[Math.min(b, 2)]! + 1e-3);
      }
    }
  }
  if (isEye && brightSources.length > 0) {
    coronaEnergy = wingEnergy;
    if (coronaEnergy === 0) {
      for (const source of brightSources) {
        for (let b = 0; b < bandCount; b++) coronaEnergy += source.excess[b]! * cam.aureoleEnergyFrac;
      }
    }
  }

  return { radiance: out, spikeEnergy, coronaEnergy, effectiveSeeingArcsec: seeingArcsec };
}
