import { expect, it } from 'vitest';
import { fadeIn } from '../../src/photometric/gpu/telescope-fade';
import { PHYSICAL_CAMERA_PRESETS, SURVEY_PRESETS } from '../../src/photometric/generated/config';
import type { Kernel, OpticalGrid } from '../../src/photometric/observe/psf';
import { wingAt, wingsOf } from '../../src/photometric/observe/wings';

it('goes from Gaussians to the whole kernel in small even steps, with all the light in each', () => {
  const grid: OpticalGrid = { camera: PHYSICAL_CAMERA_PRESETS.alexa65, survey: SURVEY_PRESETS.alexa65_rgb, pixelScaleArcsec: 20 }, makers = fadeIn(new Map()), all: Kernel[][] = [];
  for (let s = makers.next(); ; s = makers.next()) { all.push(s.value(grid, 3023)); if (s.done) break; }
  expect(all).toHaveLength(8);
  const w = wingsOf(grid.camera, grid.survey.wavelengthsUm, 20), R = all.at(-1)![1]!.radius;
  expect(R).toBeGreaterThan(24);
  // As seen: the laws outside the kernel's square.
  const seen = (k: Kernel, x: number, y: number) => Math.max(Math.abs(x), Math.abs(y)) > k.radius ? wingAt(w, x, y, 1) : k.flux[(y + k.radius) * (2 * k.radius + 1) + x + k.radius]!;
  const apart = (a: Kernel, b: Kernel) => { let d = 0; for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) d += Math.abs(seen(a, x, y) - seen(b, x, y)); return d; };
  for (const ks of all) for (const k of ks) expect(k.flux.reduce((a, v) => a + v, 0)).toBeCloseTo(1, 9);
  const steps = all.slice(1).map((ks, i) => apart(all[i]![1]!, ks[1]!)), way = apart(all[0]![1]!, all[3]![1]!);
  // From the first mixture to the middle, then to the whole: no step takes more than its share.
  for (const s of steps.slice(0, 3)) expect(s).toBeLessThan(way / 3 * 1.05);
  for (const s of steps.slice(3)) expect(s).toBeLessThan(steps.slice(3).reduce((a, v) => a + v) / 4 * 1.05);
  console.log('light moved a step', steps.map(x => x.toExponential(1)).join(' '));
}, 60000);
