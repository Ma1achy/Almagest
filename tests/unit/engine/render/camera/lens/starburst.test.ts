import { describe, expect, it } from 'vitest';
import { buildCameraStarburstKernel } from '../../../../../../src/engine/render/camera/lens/starburst';
import { LENS_PRESCRIPTIONS } from '../../../../../../src/engine/render/camera/lens/tables';
import { cieEyeSpectralWeights, computeWavePsf, convolvePsfWithDisc } from '../../../../../../src/engine/render/camera/lens/wave';

function azimuthalProfile(psfRgb: Float32Array, size: number, rMin: number, rMax: number, bins = 180): Float64Array {
  const half = (size - 1) * 0.5;
  const sum = new Float64Array(bins);
  const count = new Float64Array(bins);
  for (let y = 0; y < size; y++) {
    const dy = y - half;
    for (let x = 0; x < size; x++) {
      const dx = x - half;
      const r = Math.hypot(dx, dy);
      if (r < rMin || r > rMax) continue;
      const bin = Math.floor((((Math.atan2(dy, dx) / (2 * Math.PI)) * bins) % bins + bins) % bins);
      const i = (y * size + x) * 3;
      sum[bin]! += (psfRgb[i]! + psfRgb[i + 1]! + psfRgb[i + 2]!) / 3;
      count[bin]! += 1;
    }
  }
  for (let i = 0; i < bins; i++) sum[i] = count[i]! > 0 ? sum[i]! / count[i]! : 0;
  return sum;
}

function countSpikePeaks(prof: Float64Array, ratioThreshold = 2.2): number {
  const bins = prof.length;
  let mean = 0;
  for (let i = 0; i < bins; i++) mean += prof[i]!;
  mean /= bins;
  let peaks = 0;
  for (let i = 0; i < bins; i++) {
    const prev = prof[(i + bins - 1) % bins]!;
    const curr = prof[i]!;
    const next = prof[(i + 1) % bins]!;
    if (curr > prev && curr >= next && curr > mean * ratioThreshold) peaks++;
  }
  return peaks;
}

describe('Pass 1: polychromatic wave diffraction machine and aperture starbursts', () => {
  it('matches ideal Airy first dark ring 1.22 lambda/D, Marechal Strehl and white-light energy balance', () => {
    const n = 256;
    const dMm = 4.0;
    const windowMm = 16.0;
    const du = windowMm / n;
    const amp = new Float32Array(n * n);
    const opdZero = new Float32Array(n * n);
    const opdSmall = new Float32Array(n * n);
    const rmsUm = 0.04;
    for (let y = 0; y < n; y++) {
      const yMm = (y - n / 2 + 0.5) * du;
      for (let x = 0; x < n; x++) {
        const xMm = (x - n / 2 + 0.5) * du;
        const r = Math.hypot(xMm, yMm);
        const t = Math.max(0, Math.min(1, 0.5 + (dMm * 0.5 - r) / du));
        amp[y * n + x] = t * t * (3 - 2 * t);
        const rn = r / (dMm * 0.5);
        opdSmall[y * n + x] = rmsUm * Math.sqrt(3) * (2 * rn * rn - 1);
      }
    }

    const lamNm = 550;
    const dTheta = (lamNm * 1e-6) / windowMm;
    const ideal = computeWavePsf(
      { gridSize: n, windowMm, amplitude: amp, opdUm: opdZero },
      { wavelengths: [{ wavelengthNm: lamNm, rgbWeight: [1, 1, 1] }], outputSize: 129, outputAngularStepRad: dTheta, circularTaper: false },
    );
    const center = 64;
    let firstMinR = 0;
    let firstMinV = Infinity;
    for (let dx = 2; dx <= 7; dx++) {
      const v = ideal.rgb[(center * 129 + center + dx) * 3]!;
      if (v < firstMinV) {
        firstMinV = v;
        firstMinR = dx;
      }
    }
    // source: Airy first dark ring at theta = 1.22 * lambda / D -> 1.22 * (L / D) = 4.88 texels
    const expectedBin = (1.22 * (lamNm * 1e-6)) / dMm / dTheta;
    expect(Math.abs(firstMinR - expectedBin)).toBeLessThan(0.5);
    expect(ideal.sumRgb[0]).toBeCloseTo(1, 3);
    expect(ideal.strehlAtRef).toBeCloseTo(1, 2);

    // source: Marechal approximation Strehl ~ exp(-(2*pi*sigma/lambda)^2) for small RMS phase error
    const aberr = computeWavePsf(
      { gridSize: n, windowMm, amplitude: amp, opdUm: opdSmall },
      { wavelengths: [{ wavelengthNm: lamNm, rgbWeight: [1, 1, 1] }], outputSize: 129, outputAngularStepRad: dTheta, circularTaper: false },
    );
    const marechal = Math.exp(-Math.pow((2 * Math.PI * rmsUm) / 0.55, 2));
    expect(Math.abs(aberr.strehlAtRef - marechal)).toBeLessThan(0.03);

    const white = computeWavePsf(
      { gridSize: n, windowMm, amplitude: amp, opdUm: opdZero },
      { wavelengths: cieEyeSpectralWeights(14), outputSize: 129, outputAngularStepRad: (400e-6) / windowMm, circularTaper: true },
    );
    expect(white.sumRgb[0]).toBeCloseTo(white.sumRgb[1], 3);
    expect(white.sumRgb[1]).toBeCloseTo(white.sumRgb[2], 3);
    expect(white.sumRgb[0]).toBeCloseTo(1, 3);
  });

  it('produces n spikes for even blades, 2n for odd, round at f/1.8, wider fans for curved blades and split spikes for blade errors', () => {
    const base = LENS_PRESCRIPTIONS['double-gauss-50']!;
    const make = (bladeCount: number, bladeRadiusRatio: number, bladeErrorFrac: number, id: string) => ({
      ...base,
      id,
      iris: { bladeCount, bladeRadiusRatio, turnDeg: 0, bladeErrorFrac, seed: 42, dustCount: 0, scratchCount: 0 },
    });

    for (const [blades, expectedSpikes] of [[5, 10], [6, 6], [7, 14], [8, 8]] as const) {
      const k = buildCameraStarburstKernel(make(blades, Infinity, 0, `sb-${blades}`), {
        fNumber: 16,
        pixelScaleArcsec: 150,
        gridSize: 256,
        outputSize: 129,
      });
      const prof = azimuthalProfile(k.psf.rgb, 129, 14, 38);
      expect(countSpikePeaks(prof), `${blades} blades`).toBe(expectedSpikes);
    }

    const wideOpen = buildCameraStarburstKernel(make(5, Infinity, 0, 'sb-open'), {
      fNumber: 1.8,
      pixelScaleArcsec: 150,
      gridSize: 256,
      outputSize: 129,
    });
    expect(countSpikePeaks(azimuthalProfile(wideOpen.psf.rgb, 129, 14, 38))).toBe(0);

    const straight = buildCameraStarburstKernel(make(6, Infinity, 0, 'sb-str'), {
      fNumber: 8,
      pixelScaleArcsec: 120,
      gridSize: 256,
      outputSize: 129,
    });
    const curved = buildCameraStarburstKernel(make(6, 1.35, 0, 'sb-crv'), {
      fNumber: 8,
      pixelScaleArcsec: 120,
      gridSize: 256,
      outputSize: 129,
    });
    const straightProf = azimuthalProfile(straight.psf.rgb, 129, 14, 38);
    const curvedProf = azimuthalProfile(curved.psf.rgb, 129, 14, 38);
    const maxOf = (a: Float64Array) => a.reduce((m, v) => Math.max(m, v), 0);
    const meanOf = (a: Float64Array) => a.reduce((s, v) => s + v, 0) / a.length;
    const straightSharpness = maxOf(straightProf) / Math.max(1e-30, meanOf(straightProf));
    const curvedSharpness = maxOf(curvedProf) / Math.max(1e-30, meanOf(curvedProf));
    expect(straightSharpness).toBeGreaterThan(curvedSharpness * 1.15);

    const idealSix = buildCameraStarburstKernel(make(6, Infinity, 0, 'sb-6-clean'), {
      fNumber: 16,
      pixelScaleArcsec: 150,
      gridSize: 256,
      outputSize: 129,
    });
    const errSix = buildCameraStarburstKernel(make(6, Infinity, 0.045, 'sb-6-err'), {
      fNumber: 16,
      pixelScaleArcsec: 150,
      gridSize: 256,
      outputSize: 129,
    });
    const cleanP = azimuthalProfile(idealSix.psf.rgb, 129, 18, 42, 360);
    const errP = azimuthalProfile(errSix.psf.rgb, 129, 18, 42, 360);
    let diff = 0;
    for (let i = 0; i < 360; i++) diff += Math.abs(cleanP[i]! - errP[i]!);
    expect(diff).toBeGreaterThan(0);

    const foldedSun = convolvePsfWithDisc(idealSix.psf.rgb, 129, 6);
    const c = 64;
    const pointPeak = idealSix.psf.rgb[(c * 129 + c) * 3 + 1]!;
    const sunPeak = foldedSun[(c * 129 + c) * 3 + 1]!;
    expect(sunPeak).toBeLessThan(pointPeak * 0.25);

    // Diffraction wings scale inversely with aperture diameter (f/2.8 much quieter than f/16)
    const f28 = buildCameraStarburstKernel(make(6, Infinity, 0, 'sb-6-28'), {
      fNumber: 2.8,
      pixelScaleArcsec: 150,
      gridSize: 256,
      outputSize: 129,
    });
    const wingSum = (rgb: Float32Array, size: number) => {
      const h = (size - 1) >> 1;
      let s = 0;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const r = Math.hypot(x - h, y - h);
          if (r >= 10 && r <= 48) s += rgb[(y * size + x) * 3 + 1]!;
        }
      }
      return s;
    };
    expect(wingSum(f28.psf.rgb, 129)).toBeLessThan(wingSum(idealSix.psf.rgb, 129) * 0.35);
  });
});
