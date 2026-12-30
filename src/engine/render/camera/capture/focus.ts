import type { Metres, Millimetres, Pixels } from '../../../../core/units';
import { ARCSEC_PER_RADIAN, clampRange as clamp } from './input';
import type { FocusSettings, LensDesignRecord } from './records';

export interface FocusMetrics {
  readonly focusDistanceM: Metres;
  readonly fNumber: number;
  readonly hyperfocalDistanceM: Metres;
  readonly nearSharpM: Metres;
  readonly farSharpM: Metres;
  readonly breathingScale: number;
  readonly maxCocPx: Pixels;
}

export function signedCircleOfConfusionMm(
  depthM: Metres,
  focusDistanceM: Metres,
  focalLengthMm: Millimetres,
  fNumber: number,
): Millimetres {
  const focalM = focalLengthMm * 1e-3;
  if (!(focalM > 0 && fNumber > 0)) return 0;
  if (!Number.isFinite(focusDistanceM)) {
    if (!Number.isFinite(depthM)) return 0;
    return -(focalLengthMm * focalM) / (fNumber * Math.max(depthM, focalM * 1.01));
  }
  const focusSafeM = Math.max(focusDistanceM, focalM * 1.02);
  const denom = fNumber * (focusSafeM - focalM);
  if (!Number.isFinite(depthM)) {
    return (focalLengthMm * focalM) / denom;
  }
  const depthSafeM = Math.max(depthM, focalM * 1.01);
  return ((focalLengthMm * focalM) / denom) * ((depthSafeM - focusSafeM) / depthSafeM);
}

export function hyperfocalDistanceM(focalLengthMm: Millimetres, fNumber: number, cocLimitMm = 0.03): Metres {
  const focalM = focalLengthMm * 1e-3;
  return focalM + (focalM * focalLengthMm) / Math.max(1e-9, fNumber * cocLimitMm);
}

export function depthOfFieldRangeM(
  focusDistanceM: Metres,
  focalLengthMm: Millimetres,
  fNumber: number,
  cocLimitMm = 0.03,
): { readonly nearM: Metres; readonly farM: Metres; readonly hyperfocalM: Metres } {
  const focalM = focalLengthMm * 1e-3;
  const hyperfocalM = hyperfocalDistanceM(focalLengthMm, fNumber, cocLimitMm);
  if (!Number.isFinite(focusDistanceM)) {
    return { nearM: hyperfocalM, farM: Infinity, hyperfocalM };
  }
  const u = Math.max(focusDistanceM, focalM * 1.02);
  const nearM = (u * (hyperfocalM - focalM)) / Math.max(1e-9, hyperfocalM + u - 2 * focalM);
  const farM = u < hyperfocalM ? (u * (hyperfocalM - focalM)) / Math.max(1e-9, hyperfocalM - u) : Infinity;
  return { nearM, farM, hyperfocalM };
}

export function focusBreathingScale(focusDistanceM: Metres, focalLengthMm: Millimetres, breathing: number): number {
  if (!Number.isFinite(focusDistanceM) || !(breathing > 0)) return 1;
  const focalM = focalLengthMm * 1e-3;
  const distanceSafeM = Math.max(focusDistanceM, focalM * 1.5);
  return 1 + breathing * (focalM / (distanceSafeM - focalM));
}

export function sensorPitchMm(focalLengthMm: Millimetres, pixelScaleArcsec: number): Millimetres {
  return (focalLengthMm * pixelScaleArcsec) / ARCSEC_PER_RADIAN;
}

export function aperturePupilWeight(
  dxNorm: number,
  dyNorm: number,
  fieldX: number,
  fieldY: number,
  lens: LensDesignRecord,
  fNumber: number,
  obstructionRatio = 0,
): number {
  let x = dxNorm;
  let y = dyNorm;
  const fieldR2 = fieldX * fieldX + fieldY * fieldY;
  if (lens.swirl > 0 && fieldR2 > 1e-6) {
    const fieldR = Math.sqrt(fieldR2);
    const cosPhi = fieldX / fieldR;
    const sinPhi = fieldY / fieldR;
    const radial = x * cosPhi + y * sinPhi;
    const tangential = -x * sinPhi + y * cosPhi;
    const squeeze = 1 + lens.swirl * Math.min(1.5, fieldR2) * 0.85;
    const stretch = 1 / Math.sqrt(squeeze);
    x = radial * squeeze * cosPhi - tangential * stretch * sinPhi;
    y = radial * squeeze * sinPhi + tangential * stretch * cosPhi;
  }

  const r = Math.hypot(x, y);
  if (r > 1.05) return 0;
  if (obstructionRatio > 0 && r < obstructionRatio) return 0;

  let boundary = 1;
  const wideOpen = lens.fNumberRange[0];
  if (lens.blades && lens.blades.count >= 3 && fNumber > wideOpen * 1.02) {
    const count = Math.floor(lens.blades.count);
    const sector = (2 * Math.PI) / count;
    const angle = Math.atan2(y, x) - (lens.blades.turnDeg * Math.PI) / 180;
    const wrapped = (((angle % sector) + sector) % sector) - sector * 0.5;
    const polyRadius = Math.cos(sector * 0.5) / Math.max(0.2, Math.cos(wrapped));
    const stopRatio = clamp((fNumber / wideOpen - 1) / 0.6, 0, 1);
    const straightness = stopRatio * (1 - clamp(lens.blades.curvature, 0, 1));
    boundary = 1 + straightness * (polyRadius - 1);
  }
  if (r > boundary) return 0;

  if (lens.catEye && fieldR2 > 1e-6) {
    const stopScale = Math.max(1, fNumber / Math.max(0.5, wideOpen));
    const frontR = lens.catEye.frontRadiusRatio * stopScale;
    const rearR = lens.catEye.rearRadiusRatio * stopScale;
    const df = Math.hypot(dxNorm - lens.catEye.frontOffsetRatio * fieldX, dyNorm - lens.catEye.frontOffsetRatio * fieldY);
    const dr = Math.hypot(dxNorm - lens.catEye.rearOffsetRatio * fieldX, dyNorm - lens.catEye.rearOffsetRatio * fieldY);
    if (df > frontR || dr > rearR) return 0;
  }

  const edge = clamp((boundary - r) * 8, 0, 1);
  return edge;
}

function resampleBreathing(
  radiance: Float32Array,
  depthM: Float32Array,
  width: Pixels,
  height: Pixels,
  bandCount: number,
  scale: number,
): { radiance: Float32Array; depthM: Float32Array } {
  const outRad = new Float32Array(radiance.length);
  const outDepth = new Float32Array(depthM.length);
  const cx = (width - 1) * 0.5;
  const cy = (height - 1) * 0.5;
  const invScale = 1 / scale;
  for (let y = 0; y < height; y++) {
    const sy = clamp((y - cy) * invScale + cy, 0, height - 1);
    const y0 = Math.floor(sy);
    const y1 = Math.min(height - 1, y0 + 1);
    const fy = sy - y0;
    for (let x = 0; x < width; x++) {
      const sx = clamp((x - cx) * invScale + cx, 0, width - 1);
      const x0 = Math.floor(sx);
      const x1 = Math.min(width - 1, x0 + 1);
      const fx = sx - x0;
      const idx = y * width + x;
      const i00 = y0 * width + x0;
      const i10 = y0 * width + x1;
      const i01 = y1 * width + x0;
      const i11 = y1 * width + x1;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;
      for (let b = 0; b < bandCount; b++) {
        outRad[idx * bandCount + b] =
          radiance[i00 * bandCount + b]! * w00 +
          radiance[i10 * bandCount + b]! * w10 +
          radiance[i01 * bandCount + b]! * w01 +
          radiance[i11 * bandCount + b]! * w11;
      }
      const nearX = fx < 0.5 ? x0 : x1;
      const nearY = fy < 0.5 ? y0 : y1;
      outDepth[idx] = depthM[nearY * width + nearX]!;
    }
  }
  return { radiance: outRad, depthM: outDepth };
}

export interface FocusResult {
  readonly radiance: Float32Array;
  readonly depthM: Float32Array;
  readonly cocPx: Float32Array;
  readonly metrics: FocusMetrics;
}

export function applyFocusBlur(
  radianceInput: Float32Array,
  depthInput: Float32Array,
  width: Pixels,
  height: Pixels,
  bandCount: number,
  pixelScaleArcsec: number,
  lens: LensDesignRecord,
  focus: FocusSettings,
  defaultFNumber: number,
  obstructionRatio = 0,
): FocusResult {
  const fNumber = clamp(focus.fNumber ?? defaultFNumber, lens.fNumberRange[0], lens.fNumberRange[1]);
  const breathingScale = focus.enableBreathing === false
    ? 1
    : focusBreathingScale(focus.focusDistanceM, lens.focalLengthMm, lens.breathing);

  let radiance = radianceInput;
  let depthM = depthInput;
  if (Math.abs(breathingScale - 1) > 1e-4) {
    const resampled = resampleBreathing(radianceInput, depthInput, width, height, bandCount, breathingScale);
    radiance = resampled.radiance;
    depthM = resampled.depthM;
  }

  const pitchMm = sensorPitchMm(lens.focalLengthMm, pixelScaleArcsec);
  const pixelCount = width * height;
  const cocPx = new Float32Array(pixelCount);
  const maxRadius = focus.maxBokehRadiusPx ?? 16;
  let maxCocPx = 0;

  for (let i = 0; i < pixelCount; i++) {
    const cocMm = signedCircleOfConfusionMm(depthM[i]!, focus.focusDistanceM, lens.focalLengthMm, fNumber);
    const radiusPx = clamp(cocMm * 0.5 / Math.max(pitchMm, 1e-9), -maxRadius, maxRadius);
    cocPx[i] = radiusPx;
    const absRadius = Math.abs(radiusPx);
    if (absRadius > maxCocPx) maxCocPx = absRadius;
  }

  const dof = depthOfFieldRangeM(focus.focusDistanceM, lens.focalLengthMm, fNumber);
  const metrics: FocusMetrics = {
    focusDistanceM: focus.focusDistanceM,
    fNumber,
    hyperfocalDistanceM: dof.hyperfocalM,
    nearSharpM: dof.nearM,
    farSharpM: dof.farM,
    breathingScale,
    maxCocPx,
  };

  if (maxCocPx < 0.35) {
    return { radiance: radiance === radianceInput ? new Float32Array(radianceInput) : radiance, depthM, cocPx, metrics };
  }

  const bgAccum = new Float32Array(pixelCount * bandCount);
  const bgWeight = new Float32Array(pixelCount);
  const fgAccum = new Float32Array(pixelCount * bandCount);
  const fgAlpha = new Float32Array(pixelCount);

  const halfW = Math.max(1, width * 0.5);
  const halfH = Math.max(1, height * 0.5);
  const normR = Math.hypot(halfW, halfH);

  for (let sy = 0; sy < height; sy++) {
    const fieldY = (sy + 0.5 - halfH) / normR;
    for (let sx = 0; sx < width; sx++) {
      const idx = sy * width + sx;
      const signedR = cocPx[idx]!;
      const radius = Math.abs(signedR);
      const isForeground = signedR < -0.35;
      const base = idx * bandCount;

      if (radius < 0.35) {
        bgWeight[idx]! += 1;
        for (let b = 0; b < bandCount; b++) bgAccum[base + b]! += radiance[base + b]!;
        continue;
      }

      const fieldX = (sx + 0.5 - halfW) / normR;
      const reach = Math.ceil(radius);
      const side = 2 * reach + 1;
      const kernel = new Float32Array(side * side);
      let weightSum = 0;
      for (let dy = -reach; dy <= reach; dy++) {
        for (let dx = -reach; dx <= reach; dx++) {
          const w = aperturePupilWeight(dx / radius, dy / radius, fieldX, fieldY, lens, fNumber, obstructionRatio);
          if (w > 0) {
            kernel[(dy + reach) * side + (dx + reach)] = w;
            weightSum += w;
          }
        }
      }
      if (!(weightSum > 0)) {
        bgWeight[idx]! += 1;
        for (let b = 0; b < bandCount; b++) bgAccum[base + b]! += radiance[base + b]!;
        continue;
      }
      const invSum = 1 / weightSum;
      const srcDepth = depthM[idx]!;

      for (let dy = -reach; dy <= reach; dy++) {
        const ty = sy + dy;
        if (ty < 0 || ty >= height) continue;
        for (let dx = -reach; dx <= reach; dx++) {
          const tx = sx + dx;
          if (tx < 0 || tx >= width) continue;
          const w = kernel[(dy + reach) * side + (dx + reach)]! * invSum;
          if (w <= 0) continue;
          const dst = ty * width + tx;
          const dstBase = dst * bandCount;
          if (isForeground) {
            fgAlpha[dst]! += w;
            for (let b = 0; b < bandCount; b++) fgAccum[dstBase + b]! += radiance[base + b]! * w;
          } else {
            const dstDepth = depthM[dst]!;
            const dstSharp = Math.abs(cocPx[dst]!) < 0.6;
            if (dstSharp && dstDepth < srcDepth * 0.95) continue;
            bgWeight[dst]! += w;
            for (let b = 0; b < bandCount; b++) bgAccum[dstBase + b]! += radiance[base + b]! * w;
          }
        }
      }
    }
  }

  const output = new Float32Array(pixelCount * bandCount);
  for (let i = 0; i < pixelCount; i++) {
    const base = i * bandCount;
    const bw = bgWeight[i]!;
    const fa = clamp(fgAlpha[i]!, 0, 1);
    const invBg = bw > 1e-9 ? 1 / bw : 0;
    const bgFactor = 1 - fa;
    for (let b = 0; b < bandCount; b++) {
      const bgVal = bw > 1e-9 ? bgAccum[base + b]! * invBg : 0;
      output[base + b] = bgVal * bgFactor + fgAccum[base + b]!;
    }
  }

  return { radiance: output, depthM, cocPx, metrics };
}
