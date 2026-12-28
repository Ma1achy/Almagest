import { describe, it, expect } from 'vitest';
import { pixelResponse, integratePixels } from '../../../../../../src/engine/render/camera/telescope/optics/response';
import { PHYSICAL_CAMERA_PRESETS } from '../../../../../../src/engine/run/config/physical-cameras.gen';
import { TELESCOPE_PRESETS } from '../../../../../../src/engine/render/camera/telescope/pass';
import { telescopeKernels, bandKernel } from '../../../../../../src/engine/render/camera/telescope/optics/psf';
import { sum, filtered, direct } from './optics/image';
import { computeCameraPixelScaleArcsec } from '../../../../../../src/engine/render/camera/optics';
import { measurePsfFwhmArcsec } from '../../../../../../src/engine/render/camera/telescope/optics/profile';

describe('global telescope', () => {
  it('conserves WFC charge across the handbook wavelengths and between filters', () => {
    for (const [um, centre, side, corner] of [
      [0.4, 0.4, 0.11, 0.04],
      [0.55, 0.48, 0.1, 0.03],
      [0.675, 0.56, 0.085, 0.025],
      [0.8, 0.64, 0.07, 0.02],
    ] as const) {
      const response = pixelResponse(PHYSICAL_CAMERA_PRESETS.hst_acs.pixelResponse!, um);
      expect(response.centre).toBeCloseTo(centre, 12);
      expect(response.side).toBeCloseTo(side, 12);
      expect(response.corner).toBeCloseTo(corner, 12);
      expect(response.centre + 4 * (response.side + response.corner)).toBeCloseTo(1, 12);
    }
  });

  it('matches detector_psf_reference.py on shifted fine cells', () => {
    const { flux } = integratePixels(
      Float32Array.from({ length: 25 }, (_, i) => i),
      1 / 1.8,
      0.3 / 1.8,
      -0.4 / 1.8,
    );
    expect(Array.from(flux, (x) => Math.round(x * 100) / 100)).toEqual([
      0, 0.06, 0.6, 1.26, 0.08, 0, 7.04, 14.4, 20.34, 1.22, 0, 29.14, 45, 50.94, 2.92, 0, 30.26, 45,
      48.96, 2.78, 0, 0, 0, 0, 0,
    ]);
  });

  for (const [name, preset] of Object.entries(TELESCOPE_PRESETS)) {
    it(name + ' conserves all three bands, including the edge and fractional points', () => {
      const w = 19,
        h = 13;
      const kernels = telescopeKernels(preset);
      expect(new Set(kernels.map((k) => k.radius)).size).toBe(1);
      if (name === 'hst') {
        const sed = [2.07916, 1, 0.51629];
        for (const phase of [0, 0.5]) {
          const [red, green, blue] = kernels.map(({ flux }, i) => {
            const c = flux.length >> 1;
            const response = flux[c]! * (1 - phase) + flux[c + 1]! * phase;
            return sed[i]! * preset.survey.displayWeightsRgb[i]! * response;
          });
          expect(red!).toBeGreaterThan(green!);
          expect(green!).toBeGreaterThan(blue!);
        }
      }
      for (const [band, k] of kernels.entries()) {
        const edge = k.radius;
        const at = (x: number, y: number) => k.flux[(edge + y) * (2 * edge + 1) + edge + x]!;
        let sameDisc = true;
        for (let y = -edge; y <= edge; y++)
          for (let x = -edge; x <= edge; x++)
            if (at(x, y) > 0 !== x * x + y * y < edge * edge) sameDisc = false;
        expect(sameDisc).toBe(true);
        for (let x = Math.ceil(0.85 * edge); x <= edge; x++)
          expect(at(x, 0)).toBeLessThan(at(x - 1, 0));
        expect(at(edge - 1, 0)).toBeLessThan(at(edge - 5, 0) * 0.06);

        expect(k.flux.every((x) => x >= 0)).toBe(true);
        expect(sum(k.flux)).toBeCloseTo(1, 10);
        for (const phase of [0, 0.23, 0.5, 0.99]) {
          const input = Float64Array.from({ length: w * h }, (_, i) => 0.002 * (1 + (i % 7)));
          input[0] = 7;
          for (let j = 0; j < 2; j++)
            for (let i = 0; i < 2; i++)
              input[(6 + j) * w + 9 + i]! +=
                (100 + band) * (i ? phase : 1 - phase) * (j ? 1 - phase : phase);
          const actual = filtered(k, input, w, h);
          const oracle = direct(k, input, w, h);
          expect(actual.every((x) => x >= 0)).toBe(true);
          expect(Math.abs(sum(actual) / sum(input) - 1)).toBeLessThan(1e-4);
          expect(sum(actual.map((x, i) => Math.abs(x - oracle[i]!))) / sum(input)).toBeLessThan(
            1e-5,
          );
        }
        if (name !== 'sdss') {
          const r = k.radius;
          const unit =
            (0.206264806247 * preset.survey.wavelengthsUm[band]!) /
            (preset.camera.apertureDiameterM * computeCameraPixelScaleArcsec(preset.camera));
          const rings = new Float64Array(6),
            counts = new Uint32Array(6);
          for (let y = -r; y <= r; y++)
            for (let x = -r; x <= r; x++) {
              const j = Math.floor(Math.hypot(x, y) / Math.max(2, unit * 3));
              if (j < 6) {
                rings[j]! += k.flux[(y + r) * (2 * r + 1) + x + r]!;
                counts[j]!++;
              }
            }
          for (let i = 1; i < 6; i++)
            expect(rings[i]! / counts[i]!).toBeLessThan(rings[i - 1]! / counts[i - 1]!);
        }
        if (name === 'sdss') {
          const r = k.radius;
          const row = k.flux.subarray(r * (2 * r + 1) + r);
          for (let i = 1; i < 40; i++) expect(row[i]!).toBeLessThanOrEqual(row[i - 1]! + 1e-9);
        }
      }
    });
    if (name !== 'sdss')
      it(name + ' follows lambda/D on a finely sampled sky grid', () => {
        const camera = preset.camera;
        const step = computeCameraPixelScaleArcsec(camera) / 4;
        const widths = [1, 1.5].map((lam) => {
          const k = bandKernel(camera, lam, step);
          const n = 2 * k.radius + 2;
          const field = new Float32Array(n * n);
          for (let i = 0; i < n - 1; i++)
            field.set(k.flux.subarray(i * (n - 1), (i + 1) * (n - 1)), (i + 1) * n + 1);
          return measurePsfFwhmArcsec(field, n, step);
        });
        expect(Math.abs(widths[1]! / widths[0]! - 1.5)).toBeLessThan(0.2);
      });
  }

  it('keeps far wings across a tile boundary without circular wrap', () => {
    const k = bandKernel(TELESCOPE_PRESETS.hst.camera, 0.55);
    const input = new Float64Array(271 * 5);
    input[2 * 271 + 128] = 1;
    input[0] = 3;
    const actual = filtered(k, input, 271, 5),
      oracle = direct(k, input, 271, 5);
    expect(sum(actual.map((x, i) => Math.abs(x - oracle[i]!)))).toBeLessThan(1e-5);
  });
});
