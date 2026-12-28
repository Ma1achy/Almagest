import { computeMonochromaticFourierPsf } from '../../optics';
import type { PhysicalCameraConfig } from '../../../../run/config/camera';

function cubic(a: number, b: number, c: number, d: number, t: number) {
  return b + .5*t*(c-a + t*(2*a-5*b+4*c-d + t*(3*(b-c)+d-a)));
}

function cubicRow(p: Float32Array, k: number, t: number) {
  return cubic(p[k-1]!, p[k]!, p[k+1]!, p[k+2]!, t);
}

function sampleCore(p: Float32Array, n: number, x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y);
  const k = (j + n/2)*n + i + n/2;
  const t = x-i;
  return Math.max(0, cubic(cubicRow(p, k-n, t), cubicRow(p, k, t),
    cubicRow(p, k+n, t), cubicRow(p, k+2*n, t), y-j));
}

export interface PsfBandSample {
  wavelengthUm: number;
  weight: number;
}

export function psfQuadrature(cam: PhysicalCameraConfig, bandCenterWavelengthUm: number,
  numSubLambdas: number, bandMix: readonly PsfBandSample[], photonQuantiles?: readonly number[]) {
  if (numSubLambdas <= 1 && !bandMix.length) return { scales: [1], weights: [1] };
  const bw = Math.min(Math.max(cam.filterFracBandwidth, 0.02), 0.45);
  const weights: number[] = [];
  const scales: number[] = [];
  const bands = bandMix.length > 0 ? bandMix : [{ wavelengthUm: bandCenterWavelengthUm, weight: 1 }];
  const totalBandWeight = bands.reduce((sum, band) => sum + band.weight, 0);
  if (photonQuantiles?.length) {
    for (const lambda of photonQuantiles) {
      scales.push(bandCenterWavelengthUm / lambda);
      weights.push(1 / photonQuantiles.length);
    }
  } else for (const band of bands) {
    const first = weights.length;
    const samples = Math.max(3, Math.round((numSubLambdas * band.weight) / totalBandWeight));
    let sampleWeight = 0.0;
    for (let m = 0; m < samples; m++) {
      const u = (m / (samples - 1)) * 2.0 - 1.0;
      const weight = Math.exp(-0.5 * Math.pow(u * 1.45, 4.0));
      const wavelength = band.wavelengthUm * (1.0 + 0.5 * bw * u);
      weights.push(weight);
      scales.push(bandCenterWavelengthUm / wavelength);
      sampleWeight += weight;
    }
    for (let m = first; m < weights.length; m++) {
      weights[m] = (weights[m]! * band.weight) / (sampleWeight * totalBandWeight);
    }
  }

  return { scales, weights };
}

export function computePolychromaticBandPsf(
  cam: PhysicalCameraConfig,
  bandCenterWavelengthUm: number,
  gridSize: number,
  angularStepArcsec: number,
  numSubLambdas = 7,
  bandMix: readonly PsfBandSample[] = [],
  pupilSamples = 1,
  photonQuantiles?: readonly number[],
): Float32Array {
  const base = computeMonochromaticFourierPsf(
    cam,
    bandCenterWavelengthUm,
    gridSize,
    angularStepArcsec,
    pupilSamples,
  );
  if (numSubLambdas <= 1 && bandMix.length === 0) {
    return base.psf;
  }

  const n = gridSize;
  const c = n >> 1;
  const out = new Float32Array(n * n);
  const { scales, weights } = psfQuadrature(cam, bandCenterWavelengthUm, numSubLambdas, bandMix, photonQuantiles);

  const core = cam.stpsf ? Math.min(48, (c - 3) / Math.max(...scales)) : 0;
  const acc = new Float64Array(n * n), cell = new Int32Array(n), part = new Float64Array(n);
  for (let m = 0; m < scales.length; m++) {
    const s = scales[m]!;
    const w = weights[m]! * (s * s);
    let first = n, last = -1;
    for (let x = 0; x < n; x++) {
      const fx = c + (x - c) * s;
      if (fx < 0.0 || fx >= n - 1.001) continue;
      first = Math.min(first, x);
      last = x;
      cell[x] = Math.floor(fx);
      part[x] = fx - cell[x]!;
    }
    for (let y = 0; y < n; y++) {
      const dy = y - c, row = y * n, fy = c + dy * s;
      if (dy * dy < core * core)
        for (let x = 0; x < n; x++) {
          const dx = x - c;
          if (dx * dx + dy * dy < core * core) acc[row + x]! += w * sampleCore(base.psf, n, dx * s, dy * s);
        }
      if (fy < 0.0 || fy >= n - 1.001) continue;
      const iy = Math.floor(fy), ty = fy - iy, psf = base.psf;
      for (let x = first; x <= last; x++) {
        if (core && (x - c) * (x - c) + dy * dy < core * core) continue;
        const r0 = iy * n + cell[x]!, r1 = r0 + n, tx = part[x]!;
        const v0 = psf[r0]! * (1.0 - tx) + psf[r0 + 1]! * tx;
        const v1 = psf[r1]! * (1.0 - tx) + psf[r1 + 1]! * tx;
        acc[row + x]! += w * (v0 * (1.0 - ty) + v1 * ty);
      }
    }
  }
  let outSum = 0.0;
  for (let i = 0; i < acc.length; i++) {
    out[i] = acc[i]!;
    outSum += acc[i]!;
  }
  const invSum = outSum > 0 ? 1.0 / outSum : 1.0;
  for (let i = 0; i < out.length; i++) {
    out[i] = out[i]! * invSum;
  }
  return out;
}
