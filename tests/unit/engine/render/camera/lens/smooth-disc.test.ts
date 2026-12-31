import { expect, it } from 'vitest';
import { DEFAULT_VISIBLE_BANDS } from '../../../../../../src/engine/render/camera/capture/input';
import { LENS_PRESCRIPTIONS } from '../../../../../../src/engine/render/camera/lens/tables';
import { runDefocusNative } from '../wgsl-chain-run';

it('spreads a star that is one pixel wide into an even disc, not into the dots of its rays', () => {
  const width = 160, height = 100, stride = 160, plane = new Float32Array(4 * width * height), aux = new Float32Array(plane.length);
  plane.set([1, 1, 1, 0], 4 * (50 * width + 80));
  // source: the page at 960 by 600 and fifty degrees, a sixth of its width
  const settings = { width, height, stride, focusDistanceM: 12, fNumber: 1.8, pixelScaleArcsec: 53, nearestDepthM: 1e9, bands: DEFAULT_VISIBLE_BANDS };
  aux.forEach((_, i) => { if (i % 4 === 0) aux[i] = i % 12 ? 1e18 : 4e21; });
  const { image } = runDefocusNative(plane, aux, { lens: LENS_PRESCRIPTIONS['petzval-85']!, settings, sources: [] }, 3);
  const green = Array.from({ length: width * height }, (_, i) => image[4 * i + 1]!), sum = green.reduce((a, b) => a + b, 0);
  const inside: number[] = [], lit = green.flatMap((g, i) => g > 1e-7 ? [[i % width - 80, Math.floor(i / width) - 50, g] as const] : []);
  const radius = Math.sqrt(lit.reduce((r, [x, y, g]) => r + g * (x * x + y * y), 0) / sum) * Math.SQRT2;
  for (const [x, y] of [[0, 0]] as const) for (let dy = -40; dy <= 40; dy++) for (let dx = -40; dx <= 40; dx++) if (Math.hypot(dx, dy) < .6 * radius) inside.push(green[(50 + y + dy) * width + 80 + x + dx]!);
  const mean = inside.reduce((a, b) => a + b, 0) / inside.length, spread = Math.sqrt(inside.reduce((a, b) => a + (b - mean) ** 2, 0) / inside.length);
  expect(radius).toBeGreaterThan(4);
  expect(sum).toBeGreaterThan(.8);
  expect(sum).toBeLessThan(1.2);
  expect(spread / mean).toBeLessThan(.5);
}, 120_000);
