import type { Pixels, Seconds } from '../../../../core/units';
import type { MountRecord } from './records';

// source: Earth sidereal rotation rate 360.98564736629 deg / 86400 s = 15.0410686 arcsec/s
const SIDEREAL_ARCSEC_PER_S = 15.0410686;

export interface MotionResult {
  readonly radiance: Float32Array;
  readonly maxTrailPx: Pixels;
}

export function applyMotionBlur(
  radiance: Float32Array,
  motionPx: Float32Array,
  width: Pixels,
  height: Pixels,
  bandCount: number,
  exposureS: Seconds,
  pixelScaleArcsec: number,
  mount: MountRecord,
  windShakeArcsec = 0,
): MotionResult {
  const pixelCount = width * height;
  let globalDx = 0;
  let globalDy = 0;
  if (mount.kind === 'fixed') {
    const skyRateArcsecS = mount.skyRotationDegPerS !== undefined ? mount.skyRotationDegPerS * 3600 : 0;
    globalDx += (skyRateArcsecS * exposureS) / pixelScaleArcsec;
    if (mount.handHeldJitterArcsec && exposureS > 1 / 60) {
      const jitterPx = (mount.handHeldJitterArcsec * Math.min(1, exposureS * 4)) / pixelScaleArcsec;
      globalDx += jitterPx * 0.7071;
      globalDy += jitterPx * 0.7071;
    }
  } else if (mount.kind === 'tracked') {
    const driftArcsec = ((mount.driftArcsecPerMin ?? 0) / 60) * exposureS;
    const errorArcsec = Math.hypot(mount.errorArcsec ?? 0, windShakeArcsec);
    globalDx += (driftArcsec + errorArcsec) / pixelScaleArcsec;
  } else if (mount.errorArcsec) {
    globalDx += mount.errorArcsec / pixelScaleArcsec;
  }

  let maxTrailPx = 0;
  for (let i = 0; i < pixelCount; i++) {
    const dx = motionPx[i * 2]! * exposureS + globalDx;
    const dy = motionPx[i * 2 + 1]! * exposureS + globalDy;
    const len = Math.hypot(dx, dy);
    if (len > maxTrailPx) maxTrailPx = len;
  }

  if (maxTrailPx < 0.25) {
    return { radiance, maxTrailPx };
  }

  const out = new Float32Array(radiance.length);
  const maxStep = 24;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const dx = motionPx[idx * 2]! * exposureS + globalDx;
      const dy = motionPx[idx * 2 + 1]! * exposureS + globalDy;
      const dist = Math.hypot(dx, dy);
      const base = idx * bandCount;
      if (dist < 0.25) {
        for (let b = 0; b < bandCount; b++) out[base + b] = radiance[base + b]!;
        continue;
      }
      const samples = Math.min(maxStep, Math.max(3, Math.ceil(dist * 2) | 1));
      const invSamples = 1 / samples;
      for (let s = 0; s < samples; s++) {
        const t = (s + 0.5) * invSamples - 0.5;
        const sx = Math.min(width - 1, Math.max(0, x - dx * t));
        const sy = Math.min(height - 1, Math.max(0, y - dy * t));
        const x0 = Math.floor(sx);
        const y0 = Math.floor(sy);
        const x1 = Math.min(width - 1, x0 + 1);
        const y1 = Math.min(height - 1, y0 + 1);
        const fx = sx - x0;
        const fy = sy - y0;
        const i00 = (y0 * width + x0) * bandCount;
        const i10 = (y0 * width + x1) * bandCount;
        const i01 = (y1 * width + x0) * bandCount;
        const i11 = (y1 * width + x1) * bandCount;
        const w00 = (1 - fx) * (1 - fy) * invSamples;
        const w10 = fx * (1 - fy) * invSamples;
        const w01 = (1 - fx) * fy * invSamples;
        const w11 = fx * fy * invSamples;
        for (let b = 0; b < bandCount; b++) {
          out[base + b]! +=
            radiance[i00 + b]! * w00 +
            radiance[i10 + b]! * w10 +
            radiance[i01 + b]! * w01 +
            radiance[i11 + b]! * w11;
        }
      }
    }
  }

  return { radiance: out, maxTrailPx };
}

export { SIDEREAL_ARCSEC_PER_S };
