import { clamp } from '../../../makers/shared/motion/det';
import type { MotionLevel } from '../../simulate/motion/reach';
import type { SurfaceHitGrid } from '../picture/contract';
import { SURFACE_HIT_FLOATS } from './pack';

export const MOTION_LEVEL_COLOURS: Readonly<Record<MotionLevel, readonly [number, number, number]>> = {
  full: [70, 232, 165],
  coarse: [255, 198, 72],
  mark: [120, 175, 255],
};

export interface MotionVectorSummary {
  readonly movingPixels: number;
  readonly maxSpeedPx: number;
  readonly meanSpeedPx: number;
  readonly p95SpeedPx: number;
}

export function summarizeMotionGrid(grid: SurfaceHitGrid): MotionVectorSummary {
  const speeds: number[] = [];
  const pixels = grid.width * grid.height;
  let sum = 0;
  let maxSpeedPx = 0;
  for (let i = 0; i < pixels; i++) {
    const o = SURFACE_HIT_FLOATS * i;
    const distM = grid.data[o]!;
    if (!(distM > 0 && distM < 1e37)) continue;
    const vx = grid.data[o + 1]!, vy = grid.data[o + 2]!;
    if (!Number.isFinite(vx) || !Number.isFinite(vy)) continue;
    const speed = Math.hypot(vx, vy);
    if (speed > 1e-4) {
      speeds.push(speed);
      sum += speed;
      if (speed > maxSpeedPx) maxSpeedPx = speed;
    }
  }
  speeds.sort((a, b) => a - b);
  return {
    movingPixels: speeds.length,
    maxSpeedPx,
    meanSpeedPx: speeds.length ? sum / speeds.length : 0,
    p95SpeedPx: speeds.length ? speeds[Math.floor(0.95 * (speeds.length - 1))]! : 0,
  };
}

// source: Middlebury optical flow HSV wheel encoding angle -> hue, speed / maxScalePx -> saturation/value.
export function renderMotionVectorImage(grid: SurfaceHitGrid, maxScalePx = 12): Uint8Array<ArrayBuffer> {
  const { width, height, data } = grid;
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const o = SURFACE_HIT_FLOATS * i;
    const distM = data[o]!;
    const p = 4 * i;
    if (!(distM > 0 && distM < 1e37)) {
      rgba[p] = 10; rgba[p + 1] = 12; rgba[p + 2] = 18; rgba[p + 3] = 255;
      continue;
    }
    const vx = data[o + 1]!, vy = data[o + 2]!;
    const speed = Math.hypot(vx, vy);
    const mag = clamp(speed / Math.max(0.1, maxScalePx), 0, 1);
    if (mag < 0.01) {
      rgba[p] = 26; rgba[p + 1] = 30; rgba[p + 2] = 38; rgba[p + 3] = 255;
      continue;
    }
    const hue = ((Math.atan2(vy, vx) / (2 * Math.PI)) + 1) % 1;
    const sector = hue * 6;
    const k = Math.floor(sector);
    const f = sector - k;
    const q = 1 - f;
    let r = 0, g = 0, b = 0;
    switch (k % 6) {
      case 0: r = 1; g = f; b = 0; break;
      case 1: r = q; g = 1; b = 0; break;
      case 2: r = 0; g = 1; b = f; break;
      case 3: r = 0; g = q; b = 1; break;
      case 4: r = f; g = 0; b = 1; break;
      default: r = 1; g = 0; b = q; break;
    }
    const val = 0.25 + 0.75 * mag;
    rgba[p] = Math.round(255 * r * val);
    rgba[p + 1] = Math.round(255 * g * val);
    rgba[p + 2] = Math.round(255 * b * val);
    rgba[p + 3] = 255;
  }
  return rgba;
}
