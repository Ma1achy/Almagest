import { resolveWgslModule } from '../../../../../../../src/engine/render/gpu/wgsl-modules';
import convolution from '../../../../../../../src/engine/render/camera/telescope/convolution.wgsl?raw';
import records from '../../../../../../../src/engine/render/shaders/scene-records.wgsl?raw';
import floatPlanes from '../../../../../../../src/engine/render/volume/shaders/light-planes-float.wgsl?raw';
import telescopeStages from '../../../../../../../src/engine/render/camera/telescope/pass.wgsl?raw';
import { afterEach } from 'vitest';
import type { Kernel } from '../../../../../../../src/engine/render/camera/telescope/optics/response';
import { integralImage, kernelBlocks } from '../../../../../../../src/engine/render/camera/telescope/optics/blocks';
import { fft2dInPlace } from '../../../../../../../src/engine/render/camera/optics';

afterEach(() => new Promise<void>((resolve) => setImmediate(resolve)));

export const telescope = resolveWgslModule('camera/telescope/pass.wgsl', {
  'camera/telescope/pass.wgsl': telescopeStages,
  'camera/telescope/convolution.wgsl': convolution,
  'shaders/scene-records.wgsl': records,
  'volume/shaders/light-planes-float.wgsl': floatPlanes,
});

export const sum = (a: Float64Array) => a.reduce((s, x) => s + x, 0);

export function filtered(k: Kernel, scene: Float64Array, w: number, h: number) {
  const out = new Float64Array(scene.length);
  const r = k.radius;
  const sums = Float32Array.from(integralImage(k));
  const prefix = (x: number, y: number) => sums[y * (2 * r + 2) + x]!;
  for (const { cx, cy, n, otf } of kernelBlocks(k, w, h)) {
    for (let top = 0; top < h; top += n / 2)
      for (let left = 0; left < w; left += n / 2) {
        const re = new Float64Array(n * n),
          im = new Float64Array(n * n);
        for (let j = 0; j < n; j++)
          for (let i = 0; i < n; i++) {
            const x = i + left - cx - n / 4,
              y = j + top - cy - n / 4;
            if (x < 0 || y < 0 || x >= w || y >= h) continue;
            const a = Math.max(r - x, 0),
              b = Math.max(r - y, 0),
              c = Math.min(w + r - x, 2 * r + 1),
              d = Math.min(h + r - y, 2 * r + 1);
            re[j * n + i] =
              scene[y * w + x]! / (prefix(c, d) - prefix(a, d) - prefix(c, b) + prefix(a, b));
          }
        fft2dInPlace(re, im, n);
        for (let i = 0; i < n * n; i++) {
          const x = re[i]!,
            y = im[i]!;
          re[i] = x * otf[2 * i]! - y * otf[2 * i + 1]!;
          im[i] = x * otf[2 * i + 1]! + y * otf[2 * i]!;
        }
        fft2dInPlace(re, im, n, true);
        for (let j = 0; j < Math.min(h - top, n / 2); j++)
          for (let i = 0; i < Math.min(w - left, n / 2); i++)
            out[(j + top) * w + left + i]! += Math.max(0, re[(j + n / 4) * n + i + n / 4]!);
      }
  }
  return out;
}

export function direct(k: Kernel, scene: Float64Array, w: number, h: number) {
  const out = new Float64Array(w * h);
  const r = k.radius;
  for (let i = 0; i < scene.length; i++) {
    if (!scene[i]) continue;
    const x = i % w,
      y = Math.floor(i / w);
    const weights = scene.map((_, j) => {
      const dx = (j % w) - x,
        dy = Math.floor(j / w) - y;
      return Math.max(Math.abs(dx), Math.abs(dy)) > r
        ? 0
        : k.flux[(dy + r) * (2 * r + 1) + dx + r]!;
    });
    const scale = scene[i]! / sum(weights);
    weights.forEach((v, j) => (out[j]! += v * scale));
  }
  return out;
}
