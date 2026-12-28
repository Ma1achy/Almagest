import { broken } from '../../../../../core/result';
import { fft2dInPlace } from '../../optics';
import type { PhysicalCameraConfig, PixelResponseTable } from '../../../../run/config/camera';
import { erf } from '../../../../../core/math/integration/erf';
import { REGISTERED_BANDS } from '../../../../../makers/cosmos/galaxy/spectrum/bands.gen';

export interface Kernel {
  radius: number;
  flux: Float64Array;
}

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

export function normalise(k: Kernel) {
  const sum = k.flux.reduce((a, b) => a + b, 0);
  if (!(sum > 0)) broken('Empty optical pupil');
  for (let i = 0; i < k.flux.length; i++) k.flux[i]! /= sum;
  return k;
}

export function seeing(k: Kernel, fwhm: number) {
  const n = 2 ** Math.ceil(Math.log2(2 * k.radius + 64 * fwhm + 2));
  const re = new Float64Array(n * n),
    im = new Float64Array(n * n);
  const r = k.radius;
  for (let y = -r; y <= r; y++)
    for (let x = -r; x <= r; x++)
      re[(y + n / 2) * n + x + n / 2] = k.flux[(y + r) * (2 * r + 1) + x + r]!;
  fft2dInPlace(re, im, n);
  for (let y = 0; y <= n / 2; y++)
    for (let x = 0; x <= n / 2; x++) {
      const otf = Math.exp(-3.44 * ((Math.hypot(x, y) / n * fwhm) / 0.976) ** (5 / 3));
      for (const v of y % (n / 2) ? [y, n - y] : [y]) for (const u of x % (n / 2) ? [x, n - x] : [x]) {
        re[v * n + u]! *= otf;
        im[v * n + u]! *= otf;
      }
    }
  fft2dInPlace(re, im, n, true);
  const flux = new Float64Array((n + 1) ** 2);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) flux[y * (n + 1) + x] = re[y * n + x]!;
  return { radius: n / 2, flux };
}

export function crop(fine: Float32Array, side: number): Float32Array {
  const size = Math.sqrt(fine.length);
  if (side >= size) return fine;
  const shift = (size >> 1) - (side >> 1), out = new Float32Array(side * side);
  for (let y = 0; y < side; y++) out.set(fine.subarray((y + shift) * size + shift, (y + shift) * size + shift + side), y * side);
  return out;
}

function jitter(fine: Float32Array, sigma: number): Float32Array {
  const size = Math.sqrt(fine.length);
  const reach = Math.ceil(4 * sigma + 1);
  const w = Array.from({ length: 2 * reach + 1 }, (_, i) =>
    .5 * (erf((i - reach + .5) / (Math.SQRT2 * sigma)) - erf((i - reach - .5) / (Math.SQRT2 * sigma))));
  const rows = new Float32Array(size * size), out = new Float32Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let v = 0;
      for (let d = Math.max(-reach, -x); d <= Math.min(reach, size - 1 - x); d++)
        v += fine[y * size + x + d]! * w[reach - d]!;
      rows[y * size + x] = v;
    }
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let v = 0;
      for (let d = Math.max(-reach, -y); d <= Math.min(reach, size - 1 - y); d++)
        v += rows[(y + d) * size + x]! * w[reach - d]!;
      out[y * size + x] = v;
    }
  return out;
}

export function blurPupil(fine: Float32Array, sigma: number): Float32Array {
  const b = Math.max(1, 2 * Math.floor((sigma / 3 - 1) / 2) + 1);
  if (b === 1) return jitter(fine, sigma);
  const size = Math.sqrt(fine.length), m = 2 * Math.floor((size - b) / (2 * b));
  const start = (size >> 1) - b * (m >> 1) - (b - 1) / 2;
  const coarse = new Float32Array(m * m);
  for (let y = 0; y < m * b; y++)
    for (let x = 0; x < m * b; x++)
      coarse[Math.floor(y / b) * m + Math.floor(x / b)]! += fine[(start + y) * size + start + x]! / b ** 2;
  const blurred = jitter(coarse, Math.sqrt(sigma ** 2 - (b ** 2 - 1) / 12 - b ** 2 / 6) / b);
  const lo = new Int32Array(size), w = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const u = (i - (size >> 1)) / b + (m >> 1);
    lo[i] = Math.floor(u);
    w[i] = u - lo[i]!;
  }
  const at = (y: number, x: number) => (y >= 0 && y < m && x >= 0 && x < m ? blurred[y * m + x]! : 0);
  const rows = new Float32Array(m * size), out = new Float32Array(size * size);
  for (let y = 0; y < m; y++)
    for (let x = 0; x < size; x++) rows[y * size + x] = (1 - w[x]!) * at(y, lo[x]!) + w[x]! * at(y, lo[x]! + 1);
  for (let y = 0; y < size; y++) {
    const y0 = lo[y]!, f = w[y]!;
    for (let x = 0; x < size; x++)
      out[y * size + x] = (y0 >= 0 && y0 < m ? (1 - f) * rows[y0 * size + x]! : 0) +
        (y0 + 1 >= 0 && y0 + 1 < m ? f * rows[(y0 + 1) * size + x]! : 0);
  }
  return out;
}

export function windowWeight(distance: number, radius: number) {
  if (distance >= radius) return 0;
  if (distance <= 0.65 * radius) return 1;
  return 0.5 + 0.5 * Math.cos((Math.PI * (distance / radius - 0.65)) / 0.35);
}

// source: diameter of an equal-area disc above half maximum, bilinear samples
export function kernelFwhm({ flux, radius }: Kernel, samples = 40) {
  const n = 2 * radius + 1, h = Math.min(radius, 12), m = 2 * samples * h + 1;
  const at = (x: number, y: number) => flux[(y + radius) * n + x + radius]!;
  let peak = 0;
  for (let y=-h; y<=h; y++)
    for (let x=-h; x<=h; x++) peak=Math.max(peak,at(x,y));
  let count = 0;
  for (let j = 0; j < m; j++)
    for (let i = 0; i < m; i++) {
      const x = i / samples - h, y = j / samples - h;
      const x0 = Math.min(h - 1, Math.floor(x)), y0 = Math.min(h - 1, Math.floor(y));
      const fx = x - x0, fy = y - y0;
      const v = (1 - fx) * (1 - fy) * at(x0, y0) + fx * (1 - fy) * at(x0 + 1, y0) +
        (1 - fx) * fy * at(x0, y0 + 1) + fx * fy * at(x0 + 1, y0 + 1);
      if (v >= peak / 2) count++;
    }
  return 2 * Math.sqrt(count / (samples * samples) / Math.PI);
}

export function diffractionRadius(camera: PhysicalCameraConfig, lambda: number, scale: number) {
  return (0.206264806247 * lambda * 128) / (camera.apertureDiameterM * scale);
}

// Linear charge sharing with the native neighbours. Interpolate the
// tabulated side and corner fractions, holding the endpoints outside the
// tabulated range. The centre retains the remaining charge. ACS/WFC uses
// Instrument Handbook §5.6.1 at 400, 550 and 800 nm:
// https://hst-docs.stsci.edu/acsihb/chapter-5-imaging/5-6-acs-point-spread-functions
export function pixelResponse(table: PixelResponseTable, um: number) {
  const at = (values: readonly number[]) => {
    const x = table.um;
    if (um <= x[0]!) return values[0]!;
    for (let i = 1; i < x.length; i++)
      if (um <= x[i]!) return values[i - 1]! + (values[i]! - values[i - 1]!) * (um - x[i - 1]!) / (x[i]! - x[i - 1]!);
    return values[values.length - 1]!;
  };
  const side = at(table.side), corner = at(table.corner);
  const vertical = table.vertical ? at(table.vertical) : side;
  return { side, vertical, corner, centre: 1 - 2 * (side + vertical) - 4 * corner };
}

export function diffuseCharge(flux: Float64Array, n: number, table: PixelResponseTable, um: number) {
  const { centre, side, vertical, corner } = pixelResponse(table, um);
  const out = new Float64Array((n - 2) ** 2);
  for (let y = 1; y < n - 1; y++)
    for (let x = 1; x < n - 1; x++) {
      const i = y * n + x;
      out[(y - 1) * (n - 2) + x - 1] =
        centre * flux[i]! +
        side * (flux[i - 1]! + flux[i + 1]!) + vertical * (flux[i - n]! + flux[i + n]!) +
        corner * (flux[i - n - 1]! + flux[i - n + 1]! + flux[i + n - 1]! + flux[i + n + 1]!);
    }
  return out;
}

// source: STPSF detectors.py
export function scatterCross(flux: Float64Array, n: number, amplitude: number) {
  const radius = (n - 1) / 2;
  const size = 2 ** Math.ceil(Math.log2(n + radius));
  const re = new Float64Array(size ** 2), im = new Float64Array(size ** 2);
  const kernel = new Float64Array(size ** 2);
  for (let y = -radius; y <= radius; y++) {
    for (let x = -radius; x <= radius; x++) {
      const r = Math.hypot(x,y);
      const axis = x === 0 || y === 0 ? Math.exp(-r / 25) * (r < 12 ? .5 : 1) : 0;
      const halo = r > 12 ? .005 * Math.exp(-r / 24) : 0;
      kernel[((y + size) % size) * size + (x + size) % size] = amplitude * (axis + halo);
    }
  }
  kernel[0]! += 1;
  fft2dInPlace(kernel, im, size);
  im.fill(0);
  for (let y = 0; y < n; y++) re.set(flux.subarray(y*n,(y+1)*n), y*size);
  fft2dInPlace(re, im, size);
  for (let i = 0; i < re.length; i++) {
    re[i]! *= kernel[i]!;
    im[i]! *= kernel[i]!;
  }
  fft2dInPlace(re, im, size, true);
  for (let y = 0; y < n; y++) flux.set(re.subarray(y*size,y*size+n), y*n);
}

export function registeredFwhm(camera: PhysicalCameraConfig, um: number) {
  const band = REGISTERED_BANDS.filter(b => b.instrument === camera.instrument &&
    Math.abs(b.effectiveWavelengthUm - um) < .03 && b.psfFwhmArcsec)
    .sort((a, b) => Math.abs(a.effectiveWavelengthUm - um) - Math.abs(b.effectiveWavelengthUm - um))[0];
  if (!band) return undefined;
  const response = camera.pulseResponse?.[band.id];
  const q = response && camera[response.control];
  return (response && q ? response.widths[q-response.first] : undefined) ?? band.psfFwhmArcsec;
}
