import { each } from '../../../core/math/geometry/components';
import type { LightScene, SurfaceHitGrid } from './contract';
import type { Bounds } from './target';

export interface Layer {
  readonly emitterId?: number;
  readonly bounds: Bounds;
  readonly wide: number;
  readonly high: number;
  readonly radianceWm2Sr: Float32Array;
  readonly transmission: Float32Array;
  readonly depthM: number;
}

const WORDS = 16, DEPTH = 0, ID = 3, SENT = 4, SHED = 8, PASSED = 12;

export function hitsOf(scene: LightScene): SurfaceHitGrid {
  const { width, height } = scene.view;
  const had = scene.surfaceHits;
  if (had && had.width === width && had.height === height) return had;
  const grid = { width, height, data: new Float32Array(WORDS * width * height) };
  if (had) for (let y = 0; y < Math.min(height, had.height); y++) {
    grid.data.set(had.data.subarray(WORDS * y * had.width, WORDS * (y * had.width + Math.min(width, had.width))), WORDS * y * width);
  }
  return grid;
}

export function layOver(scene: LightScene, layer: Layer): void {
  const { bounds, wide, high, radianceWm2Sr, transmission, depthM, emitterId = 0 } = layer;
  if (!(wide > 0 && high > 0 && bounds.right > bounds.left && bounds.bottom > bounds.top && depthM > 0)) return;
  const grid = hitsOf(scene), words = new Uint32Array(grid.data.buffer);
  const across = wide / (bounds.right - bounds.left), down = high / (bounds.bottom - bounds.top);
  const top = Math.max(0, Math.floor(bounds.top)), bottom = Math.min(grid.height, Math.ceil(bounds.bottom));
  const left = Math.max(0, Math.floor(bounds.left)), right = Math.min(grid.width, Math.ceil(bounds.right));
  for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) {
    const u = (x + .5 - bounds.left) * across - .5, v = (y + .5 - bounds.top) * down - .5;
    const i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j;
    const at = [[i, j, (1 - f) * (1 - g)], [i + 1, j, f * (1 - g)], [i, j + 1, (1 - f) * g], [i + 1, j + 1, f * g]] as const;
    const light = [0, 0, 0];
    let through = 0;
    for (const [a, b, share] of at) {
      const k = Math.min(high - 1, Math.max(0, b)) * wide + Math.min(wide - 1, Math.max(0, a));
      through += share * transmission[k]!;
      for (let c = 0; c < 3; c++) light[c]! += share * radianceWm2Sr[3 * k + c]!;
    }
    if (!(through < 1 || light[0]! > 0 || light[1]! > 0 || light[2]! > 0)) continue;
    const base = WORDS * (y * grid.width + x), data = grid.data, held = data[base + DEPTH]!;
    if (!(held > 0)) {
      data.set([depthM, NaN, NaN], base);
      words[base + ID] = emitterId;
      data.set(light, base + SENT);
      data.fill(0, base + SHED, base + SHED + 3);
      data.set([through, through, through], base + PASSED);
      continue;
    }
    // source: Rybicki & Lightman §1.4, two slabs in order add the far light dimmed by the near one.
    const front = depthM <= held;
    const shown = each(c => data[base + PASSED + c]!);
    for (let c = 0; c < 3; c++) {
      const sent = data[base + SENT + c]!, shed = data[base + SHED + c]!;
      data[base + SENT + c] = front ? light[c]! + through * sent : sent + shown[c]! * light[c]!;
      data[base + SHED + c] = front ? through * shed : shed;
      data[base + PASSED + c] = through * shown[c]!;
    }
    if (front) {
      data[base + DEPTH] = depthM;
      words[base + ID] = emitterId;
    }
  }
  scene.surfaceHits = grid;
}
