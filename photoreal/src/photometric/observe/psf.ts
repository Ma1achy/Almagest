import {
  computeCameraPixelScaleArcsec,
  computePolychromaticBandPsf,
  fft2dInPlace,
  type PhysicalCameraConfig,
} from '../camera-optics';
import type { TelescopePreset } from './telescope';

export interface Kernel {
  radius: number;
  flux: Float64Array;
}

// Integrate piecewise-constant fine cells by their overlap with each pixel box.
// Each axis conserves independently, including when a cell straddles an edge.
export function integratePixels(
  fine: Float32Array,
  step: number,
  dx = 0,
  dy = 0,
  maxOffset = Infinity,
): Kernel {
  const size = Math.sqrt(fine.length);
  const radius = Math.min(
    maxOffset,
    Math.ceil((size / 2 + 0.5) * step + Math.max(Math.abs(dx), Math.abs(dy))),
  );
  const n = 2 * radius + 1;
  function axis(input: Float32Array | Float64Array, rows: number, shift: number) {
    const out = new Float64Array(rows * n);
    for (let i = 0; i < size; i++) {
      const left = (i - (size >> 1) - 0.5) * step + shift + radius + 0.5;
      const right = left + step;
      for (let j = Math.max(0, Math.floor(left)); j < Math.min(n, right); j++) {
        const fraction = (Math.min(right, j + 1) - Math.max(left, j)) / step;
        for (let k = 0; k < rows; k++) out[j * rows + k]! += input[k * size + i]! * fraction;
      }
    }
    return out;
  }
  return { radius, flux: axis(axis(fine, size, dx), n, dy) };
}

function normalise(k: Kernel) {
  const sum = k.flux.reduce((a, b) => a + b, 0);
  if (!(sum > 0)) throw new Error('Empty optical pupil');
  for (let i = 0; i < k.flux.length; i++) k.flux[i]! /= sum;
  return k;
}

// The atmospheric disc spans many diffraction widths. Apply its OTF on a separate
// grid so it cannot wrap round the small, finely sampled pupil transform.
function seeing(k: Kernel, fwhm: number) {
  const n = 2 ** Math.ceil(Math.log2(2 * k.radius + 64 * fwhm + 2));
  const re = new Float64Array(n * n),
    im = new Float64Array(n * n);
  const r = k.radius;
  for (let y = -r; y <= r; y++)
    for (let x = -r; x <= r; x++)
      re[(y + n / 2) * n + x + n / 2] = k.flux[(y + r) * (2 * r + 1) + x + r]!;
  fft2dInPlace(re, im, n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const freq = Math.hypot(Math.min(x, n - x), Math.min(y, n - y)) / n;
      const otf = Math.exp(-3.44 * ((freq * fwhm) / 0.976) ** (5 / 3));
      re[y * n + x]! *= otf;
      im[y * n + x]! *= otf;
    }
  fft2dInPlace(re, im, n, true);
  const flux = new Float64Array((n + 1) ** 2);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) flux[y * (n + 1) + x] = Math.max(0, re[y * n + x]!);
  return { radius: n / 2, flux };
}

// Scatter redistributes a preset fraction of the incident energy. SDSS uses
// the measured outer slope to 8 arcmin. For the steeper space-camera model
// retain the halo until less than 1e-5 of incident flux lies beyond it.
function withScatter(k: Kernel, camera: PhysicalCameraConfig, scale: number, maxOffset: number) {
  const fraction = camera.aureoleEnergyFrac;
  if (fraction <= 1e-5) return normalise(k);
  const core = (camera.aureoleCorePx * computeCameraPixelScaleArcsec(camera)) / scale;
  const sdss = camera.presetId === 'sdss_2p5m';
  const beta = sdss ? 2.49 / 2 : 2.45;
  const limit = sdss
    ? 480 / scale
    : core * Math.sqrt(Math.max(0, (fraction / 1e-5) ** (1 / (beta - 1)) - 1));
  const radius = Math.max(k.radius, Math.min(maxOffset, Math.ceil(limit)));
  const n = 2 * radius + 1;
  const flux = new Float64Array(n * n);
  // Normalise the analytic profile over its physical disc before cropping
  // to reachable offsets. The discrete edge correction follows separately.
  const amplitude =
    (fraction * (beta - 1)) / (Math.PI * core ** 2 * (1 - (1 + (limit / core) ** 2) ** (1 - beta)));
  for (let y = -radius; y <= radius; y++)
    for (let x = -radius; x <= radius; x++) {
      const d2 = x * x + y * y;
      const i = (y + radius) * n + x + radius;
      if (d2 <= limit ** 2) flux[i] = amplitude * (1 + d2 / core ** 2) ** -beta;
      if (Math.max(Math.abs(x), Math.abs(y)) <= k.radius)
        flux[i]! += (1 - fraction) * k.flux[(y + k.radius) * (2 * k.radius + 1) + x + k.radius]!;
    }
  return normalise({ radius, flux });
}

export function bandKernel(
  camera: PhysicalCameraConfig,
  wavelengthUm: number,
  pixelScale = computeCameraPixelScaleArcsec(camera),
  maxOffset = Infinity,
): Kernel {
  if (!(wavelengthUm > 0 && camera.apertureDiameterM > 0 && pixelScale > 0))
    throw new RangeError('Invalid wavelength, aperture or pixel scale');
  if (camera.presetId === 'ideal_space') return { radius: 0, flux: Float64Array.of(1) };
  // Four fine samples per lambda/D, retaining the entire 128 lambda/D field.
  const step = (0.206264806247 * wavelengthUm) / camera.apertureDiameterM / 4;
  const fine = computePolychromaticBandPsf(
    { ...camera, seeingFwhmArcsec: 0 },
    wavelengthUm,
    512,
    step,
  );

  const width = (camera.seeingFwhmArcsec * (wavelengthUm / 0.55) ** -0.2) / pixelScale;
  if (width === 0)
    return withScatter(
      integratePixels(fine, step / pixelScale, 0, 0, maxOffset),
      camera,
      pixelScale,
      maxOffset,
    );
  // Sampling the atmospheric OTF straight at detector Nyquist leaves a
  // discontinuous slope and alternating sidelobes. Integrate after seeing.
  const factor = Math.max(2, Math.ceil(6 / width));
  // Include the atmospheric padding even for offsets outside the frame.
  const reach = Math.ceil((maxOffset + 32 * width) * factor);
  const blurred = seeing(
    integratePixels(fine, (step * factor) / pixelScale, 0, 0, reach),
    width * factor,
  );
  return withScatter(
    integratePixels(Float32Array.from(blurred.flux), 1 / factor, 0, 0, maxOffset),
    camera,
    pixelScale,
    maxOffset,
  );
}

// A session can also supply a custom registry triplet on any preset camera.
export type OpticalGrid = Pick<TelescopePreset, 'camera'> & {
  survey: Pick<TelescopePreset['survey'], 'bandIds' | 'wavelengthsUm'>;
};
export function telescopeKernels({ camera, survey }: OpticalGrid, maxOffset = Infinity) {
  const scale = computeCameraPixelScaleArcsec(camera);
  return survey.wavelengthsUm.map((lambda) => bandKernel(camera, lambda, scale, maxOffset));
}

// The finite frame is a closed flux budget. Divide each input by the fraction
// landing inside the frame, before convolution. Never wrap light to the other edge.
export function integralImage({ flux, radius }: Kernel) {
  const n = 2 * radius + 2;
  const sums = new Float64Array(n * n);
  for (let y = 1; y < n; y++) {
    let row = 0;
    for (let x = 1; x < n; x++) {
      row += flux[(y - 1) * (n - 1) + x - 1]!;
      sums[y * n + x] = row + sums[(y - 1) * n + x]!;
    }
  }
  return sums;
}

// Split *only* if the kernel exceeds a workgroup's transform. Each block has
// offsets [-N/4,N/4], leaving N/2 uncontaminated samples for overlap-save.
export function* kernelBlocks(k: Kernel, width: number, height: number) {
  const r = k.radius;
  const rx = Math.min(width - 1, r),
    ry = Math.min(height - 1, r);
  const n = Math.min(1024, Math.max(256, 2 ** Math.ceil(Math.log2(4 * Math.max(rx, ry)))));

  // Put the centre in the first block, so no bright peak is split and
  // every output starts with its core even when outer tiles are disjoint.
  function centres(extent: number) {
    const offsets = [0];
    for (let i = n / 2 + 1; i - n / 4 <= extent; i += n / 2 + 1) offsets.push(-i, i);
    return offsets;
  }
  for (const cy of centres(ry))
    for (const cx of centres(rx)) {
      const re = new Float64Array(n * n),
        im = new Float64Array(n * n);
      for (let y = Math.max(-ry, cy - n / 4); y <= Math.min(ry, cy + n / 4); y++)
        for (let x = Math.max(-rx, cx - n / 4); x <= Math.min(rx, cx + n / 4); x++)
          re[((y - cy + n) % n) * n + ((x - cx + n) % n)] = k.flux[(y + r) * (2 * r + 1) + x + r]!;
      if (!re.some((value) => value > 0)) continue;
      fft2dInPlace(re, im, n);
      const otf = new Float32Array(n * n * 2);
      for (let i = 0; i < n * n; i++) {
        otf[2 * i] = re[i]!;
        otf[2 * i + 1] = im[i]!;
      }
      yield { cx, cy, n, otf, first: cx === 0 && cy === 0 };
    }
}
