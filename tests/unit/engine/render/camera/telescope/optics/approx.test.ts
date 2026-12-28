import { describe, expect, it } from 'vitest';
import { bandKernel } from '../../../../../../../src/engine/render/camera/telescope/optics/psf';
import { kernelBlocks } from '../../../../../../../src/engine/render/camera/telescope/optics/blocks';
import type { Kernel } from '../../../../../../../src/engine/render/camera/telescope/optics/response';
import { PHYSICAL_CAMERA_PRESETS } from '../../../../../../../src/engine/run/config/physical-cameras.gen';

const sum = (a: ArrayLike<number>) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]!;
  return s;
};

function gaussian(radius: number, sigma: number): Kernel {
  const n = 2 * radius + 1;
  const flux = new Float64Array(n * n);
  for (let y = -radius; y <= radius; y++)
    for (let x = -radius; x <= radius; x++)
      flux[(y + radius) * n + x + radius] = Math.exp(-(x * x + y * y) / (2 * sigma * sigma));
  const total = sum(flux);
  return { radius, flux: flux.map((v) => v / total) };
}

describe('approximate live telescope plans', () => {
  it('keeps the outer ring in a single short-step transfer', () => {
    const k = gaussian(5, 3);
    const blocks = [...kernelBlocks(k, 12, 12, 16, true)];
    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.otf[0]).toBeCloseTo(1, 6);
    expect(() => [...kernelBlocks(k, 12, 12, 8, true)]).toThrow(/exceeds/);
  });
});

it('sends as much light past every distance when only the middle of a wide kernel has fine cells for the seeing', () => {
  const past = (px: number, m: number[]) => { const k = bandKernel(PHYSICAL_CAMERA_PRESETS.alexa65, 0.55, px, 3023, 0.45, false, 0.63), n = 2 * k.radius + 1;
    return m.map(m => k.flux.reduce((a, v, i) => a + (Math.max(Math.abs(i % n - k.radius), Math.abs(Math.floor(i / n) - k.radius)) > m ? v : 0), 0)); };
  const at = [1, 3, 5, 7, 8, 10, 14], fine = past(10, at.map(m => 3 * m + 1));
  past(30, at).forEach((x, i) => expect(Math.abs(fine[i]! / x - 1), `past ${at[i]} pixels of 30"`).toBeLessThan(0.02));
}, 60000);
