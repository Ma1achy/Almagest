import { grey, MAX_PIXELS, targets, type Target } from '../../print/see';
import type { Picture } from '../png';
import { tileSize } from '../read/mark';

export const ALPHA_BLOCK_PX = 64;
const BLUE: readonly [number, number, number] = [64, 156, 255];
const GREEN: readonly [number, number, number] = [64, 214, 128];
const AMBER: readonly [number, number, number] = [255, 168, 38];

export interface MarksOverlay {
  readonly picture: Picture;
  readonly tilePeriodPx: number;
  readonly alphaBlocks: number;
  readonly targetsFound: number;
}

function blendPixel(data: Uint8ClampedArray, width: number, height: number, x: number, y: number, colour: readonly [number, number, number], alpha: number): void {
  if (x < 0 || y < 0 || x >= width || y >= height) return;
  const idx = (y * width + x) * 4;
  data[idx] = Math.round(data[idx]! * (1 - alpha) + colour[0] * alpha);
  data[idx + 1] = Math.round(data[idx + 1]! * (1 - alpha) + colour[1] * alpha);
  data[idx + 2] = Math.round(data[idx + 2]! * (1 - alpha) + colour[2] * alpha);
  data[idx + 3] = 255;
}

function markTarget(data: Uint8ClampedArray, width: number, height: number, target: Target): void {
  const cx = Math.round(target.x), cy = Math.round(target.y), radius = Math.max(4, Math.round(target.m * 3.5));
  for (let d = -radius; d <= radius; d++) {
    blendPixel(data, width, height, cx + d, cy, AMBER, 0.9);
    blendPixel(data, width, height, cx, cy + d, AMBER, 0.9);
    blendPixel(data, width, height, cx + d, cy - radius, AMBER, 0.75);
    blendPixel(data, width, height, cx + d, cy + radius, AMBER, 0.75);
    blendPixel(data, width, height, cx - radius, cy + d, AMBER, 0.75);
    blendPixel(data, width, height, cx + radius, cy + d, AMBER, 0.75);
  }
}

export function drawMarksOverlay(picture: Picture): MarksOverlay {
  const { width, height } = picture;
  const out = new Uint8ClampedArray(picture.data);
  const period = tileSize(width, height);
  if (period >= 8) {
    for (let x = Math.round(period); x < width; x += Math.round(period)) {
      for (let y = 0; y < height; y++) blendPixel(out, width, height, x, y, BLUE, 0.55);
    }
    for (let y = Math.round(period); y < height; y += Math.round(period)) {
      for (let x = 0; x < width; x++) blendPixel(out, width, height, x, y, BLUE, 0.55);
    }
  }

  const blocksX = Math.floor(width / ALPHA_BLOCK_PX);
  const blocksY = Math.floor(height / ALPHA_BLOCK_PX);
  for (let by = 0; by < blocksY; by++) {
    for (let bx = 0; bx < blocksX; bx++) {
      const x0 = bx * ALPHA_BLOCK_PX, y0 = by * ALPHA_BLOCK_PX;
      for (let k = 0; k < 8; k++) {
        blendPixel(out, width, height, x0 + k, y0, GREEN, 0.7);
        blendPixel(out, width, height, x0, y0 + k, GREEN, 0.7);
      }
    }
  }

  let foundTargets: Target[] = [];
  if (width * height <= MAX_PIXELS) {
    const lum = grey(picture.data, width, height);
    if (lum.ok) foundTargets = [...targets(lum.value, 1, 12), ...targets(lum.value, 0, 12)];
  }
  for (const target of foundTargets) markTarget(out, width, height, target);

  return {
    picture: { width, height, data: out },
    tilePeriodPx: period,
    alphaBlocks: blocksX * blocksY,
    targetsFound: foundTargets.length,
  };
}
