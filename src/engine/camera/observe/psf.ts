import { applyEffective, effectiveProfile } from './effective';
import { bandCamera } from './telescope';
import { REGISTERED_BANDS } from '../../config';
import {
  computeCameraPixelScaleArcsec,
  computeEffectiveCollectingAreaM2,
  computePolychromaticBandPsf,
  fft2dInPlace,
  psfQuadrature,
  realTransfer,
  type PhysicalCameraConfig,
  type PixelResponseTable,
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
  // The same in all four quarters.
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

// Abramowitz & Stegun 7.1.26, |error| < 1.5e-7.
export function erf(x: number) {
  const t = 1 / (1 + .3275911 * Math.abs(x));
  const y = 1 - t * (.254829592 + t * (-.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-x * x);
  return Math.sign(x) * y;
}

// Central even-sided window of a fine pupil grid, keeping its cell centres.
function crop(fine: Float32Array, side: number): Float32Array {
  const size = Math.sqrt(fine.length);
  if (side >= size) return fine;
  const shift = (size >> 1) - (side >> 1), out = new Float32Array(side * side);
  for (let y = 0; y < side; y++) out.set(fine.subarray((y + shift) * size + shift, (y + shift) * size + shift + side), y * side);
  return out;
}

// Space blur (pointing jitter, detector diffusion): a cell-integrated
// Gaussian applied separably to the angular PSF before pixel binning, so
// its cost is set by the pupil grid rather than the requested pitch.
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

// Blur a fine pupil by sigma cells. A wide blur sums odd blocks of at
// most sigma/3 cells centred on the PSF, blurs that grid and returns it
// to the pupil cells by linear interpolation. The Gaussian gives up the
// variance of the block and of the interpolation kernel.
function blurPupil(fine: Float32Array, sigma: number): Float32Array {
  const b = Math.max(1, 2 * Math.floor((sigma / 3 - 1) / 2) + 1);
  if (b === 1) return jitter(fine, sigma);
  const size = Math.sqrt(fine.length), m = 2 * Math.floor((size - b) / (2 * b));
  const start = (size >> 1) - b * (m >> 1) - (b - 1) / 2;
  const coarse = new Float32Array(m * m);
  for (let y = 0; y < m * b; y++)
    for (let x = 0; x < m * b; x++)
      coarse[Math.floor(y / b) * m + Math.floor(x / b)]! += fine[(start + y) * size + start + x]! / b ** 2;
  const blurred = jitter(coarse, Math.sqrt(sigma ** 2 - (b ** 2 - 1) / 12 - b ** 2 / 6) / b);
  // Coarse index and weight of each pupil cell along one axis.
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

// Solved space blur per pupil and detector. It does not depend on the
// requested pitch, so Fly and readbacks reuse it.
const solved = new Map<string, number>();

// A raised cosine has zero slope at both ends. Finish inside the
// shortest sub-wavelength transform, before bilinear sampling sees padding.
function windowWeight(distance: number, radius: number) {
  if (distance >= radius) return 0;
  if (distance <= 0.65 * radius) return 1;
  return 0.5 + 0.5 * Math.cos((Math.PI * (distance / radius - 0.65)) / 0.35);
}

// FWHM in pixels of a sampled kernel: twice the radius of the equal-area
// disc above half maximum, on a bilinear upsampling of the centre.
// At 4x, contour quantisation alone can bias the ratio of two resolved
// Airy widths by 3%. Use the same 40x sampling as the validation bench.
export function kernelFwhm({ flux, radius }: Kernel, samples = 40) {
  const n = 2 * radius + 1, h = Math.min(radius, 12), m = 2 * samples * h + 1;
  const at = (x: number, y: number) => flux[(y + radius) * n + x + radius]!;
  let peak = 0;
  // A bilinear cell has its maximum at a corner.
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

function diffractionRadius(camera: PhysicalCameraConfig, lambda: number, scale: number) {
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

// Fold the stationary, linear part of charge collection into the effective
// PSF before the finite-frame mass correction. This applies once to all
// incident light, including scatter, before noise or saturation.
function diffuseCharge(flux: Float64Array, n: number, table: PixelResponseTable, um: number) {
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

// STPSF detectors.py, centred native-pixel limit. Keep the circular
// scatter term separate from the optical halo. Convolve without wrap:
// n + radius samples suffice because we only retain the central n.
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
  // The centred cross is even so its transfer function is real.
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

// The registered delivered FWHM of a band (survey median or flight
// measurement), including the native pixel. Nearest registered filter.
export function registeredFwhm(camera: PhysicalCameraConfig, um: number) {
  const band = REGISTERED_BANDS.filter(b => b.instrument === camera.instrument &&
    Math.abs(b.effectiveWavelengthUm - um) < .03 && b.psfFwhmArcsec)
    .sort((a, b) => Math.abs(a.effectiveWavelengthUm - um) - Math.abs(b.effectiveWavelengthUm - um))[0];
  if (!band) return undefined;
  const response = camera.pulseResponse?.[band.id];
  const q = response && camera[response.control];
  return (response && q ? response.widths[q-response.first] : undefined) ?? band.psfFwhmArcsec;
}

// Continue the thin-vane wings outside the tapered FFT. In units of D,
// the rectangular shadow has intensity (w L)^2 sinc²(w r) sinc²(L t)/A.
// Integrating across a seeing-unresolved ray gives w² L sinc²(w r)/A.
// Seeing washes out the relative phases of offset arms here. Deposit on
// the oversampled grid *before* seeing, crossfading with the FFT window.
function extendSpikes(k: Kernel, camera: PhysicalCameraConfig, disc: number, limit: number,
  taper: number, scales: readonly number[], weights: readonly number[]) {
  const radius = Math.ceil(limit);
  const stride = 2 * radius + 1;
  const flux = new Float64Array(stride ** 2);
  const size = 2 * k.radius + 1;
  for (let y = 0; y < size; y++)
    flux.set(k.flux.subarray(y * size, (y + 1) * size), (radius - k.radius + y) * stride + radius - k.radius);
  const area = computeEffectiveCollectingAreaM2(camera) / camera.apertureDiameterM ** 2;
  for (const vane of camera.spiderVanes) {
    const b2 = (vane.offsetFrac ?? 0) ** 2;
    const chord = (r: number) => Math.sqrt(Math.max(0, r*r - b2));
    const length = (chord(camera.outerPupilRatio ?? 1) - chord(camera.centralObstructionRatio))
      * (vane.halfChord ? .5 : 1);
    const w = vane.widthFrac, angle = vane.angleDeg * Math.PI / 180;
    const dx = -Math.sin(angle), dy = Math.cos(angle);
    const dr = .25;
    for (let r = .65 * disc; r < limit; r += dr) {
      let density = 0;
      for (let m = 0; m < scales.length; m++) {
        const scale = scales[m]!;
        const u = Math.PI * w * r / scale;
        density += weights[m]! * (Math.sin(u) / u) ** 2 / scale;
      }
      const energy = dr * w*w * length / area * density * (1 - windowWeight(r, disc)) * windowWeight(r, taper);
      for (const sign of [-1, 1]) {
        const x = radius + sign*r*dx, y = radius + sign*r*dy;
        const i = Math.floor(x), j = Math.floor(y), a = x-i, b = y-j;
        const p = j*stride + i;
        flux[p]! += energy*(1-a)*(1-b);
        flux[p+1]! += energy*a*(1-b);
        flux[p+stride]! += energy*(1-a)*b;
        flux[p+stride+1]! += energy*a*b;
      }
    }
  }
  return {radius, flux};
}

// Reduced ciliary corona (van den Berg et al., PMID 15980257).
// Broadband speckles stretch radially. Use one fixed realization for the
// observer, one diffraction cell wide at the scatter scale. This approximates
// their angular structure only, retaining the existing radial scatter law.
export function coronaRays(core: number, airy: number) {
  const count = Math.max(1, Math.round(2 * Math.PI * core / airy));
  const power = new Float64Array(count);
  // Discard the first Park-Miller draw from unity (a near-zero uniform
  // deviate would put a spurious intense needle on the positive x axis).
  let seed = 16807, sum = 0;
  for (let i = 0; i < count; i++) {
    seed = (16807 * seed) % 2147483647;
    power[i] = -Math.log(seed / 2147483647);
    sum += power[i]!;
  }
  return power.map(v => v * count / sum);
}
function ocularCorona(core: number, airy: number) {
  const power = coronaRays(core, airy), count = power.length;
  return (x: number, y: number) => {
    const t = (1 + Math.atan2(y, x) / (2 * Math.PI)) * count;
    const i = Math.floor(t), f = t - i;
    const value = (1-f)*power[i % count]! + f*power[(i+1) % count]!;
    // Fade unresolved structure in the core and on coarse detector grids.
    return 1 + (value - 1) * Math.min(1, Math.hypot(x,y) / core, airy);
  };
}

/** Rayleigh separation of an unobstructed circular pupil, arcseconds. */
export function rayleighArcsec(wavelengthUm: number, apertureM: number) {
  return 1.22 * .206264806247 * wavelengthUm / apertureM;
}

// The virtual camera changes scale continuously. Tabulate the radial Airy
// intensity once instead of transforming a fresh 2D pupil on every zoom.
// 2 J1(x)/x = (2/pi) integral_0^pi sin²(t) cos(x cos(t)) dt.
// The midpoint rule resolves the highest argument (24 pi) with 96 nodes.
let airyTable: Float64Array | undefined;
let idealBand: { width: number; table: Float64Array } | undefined;
function idealKernel(camera: PhysicalCameraConfig, narrow: boolean, disc: number, widest: number,
  maxOffset: number): Kernel {
  const bins = 128;
  airyTable ??= Float64Array.from({length:24*bins+1},(_,i)=>{
    let amplitude=0;
    for (let j=0; j<96; j++) {
      const t = Math.PI*(j+.5)/96;
      amplitude += Math.sin(t)**2*Math.cos(Math.PI*i/bins*Math.cos(t));
    }
    return (amplitude/48)**2;
  });
  let table = airyTable;
  if (!narrow) {
    // The virtual filter has constant fractional width. Cache one radial
    // integral in units of the centre wavelength, independent of zoom.
    const width = camera.filterFracBandwidth;
    if (idealBand?.width !== width) {
      const {scales,weights} = psfQuadrature(camera,1,17,[]);
      const mono = table;
      const band = mono.map((_,i)=>scales.reduce((sum,s,j)=>{
        const x = i*s, k = Math.floor(x);
        const v = k+1<mono.length ? mono[k]!+(x-k)*(mono[k+1]!-mono[k]!) : 0;
        return sum+weights[j]!*s*s*v;
      },0));
      idealBand = {width,table:band};
    }
    table = idealBand.table;
  }
  const radius = Math.min(maxOffset, Math.ceil(24*widest), 256);
  const n = 2*radius+1, flux = new Float64Array(n*n);
  // Square-pixel quadrature with at least six samples per diffraction
  // interval, exploiting both reflections and the diagonal symmetry.
  const sub = Math.ceil(6/disc);
  for (let y=0; y<=radius; y++) for (let x=y; x<=radius; x++) {
    if (x>24*disc+1) break;
    let v=0;
    for (let j=0; j<sub; j++) for (let i=0; i<sub; i++) {
      const dx=x+(i+.5)/sub-.5, dy=y+(j+.5)/sub-.5;
      const t=Math.sqrt(dx*dx+dy*dy)*bins/disc;
      const k=Math.floor(t);
      if (k<24*bins) v+=table[k]!+(t-k)*(table[k+1]!-table[k]!);
    }
    for (const a of [-x,x]) for (const b of [-y,y]) {
      flux[(radius+b)*n+radius+a]=v;
      flux[(radius+a)*n+radius+b]=v;
    }
  }
  return normalise({radius,flux});
}

// Fast, pixel-integrated Gaussian approximation to the Airy core, FWHM
// 1.028 lambda/D. Also used when the seeing disc is larger than the field:
// a full angular pupil FFT in that regime would need unbounded scratch.
function coreKernel(fwhm: number, widest: number, maxOffset: number): Kernel {
  const radius = Math.min(maxOffset, Math.max(2,Math.ceil(2*widest)), 2048);
  const n = 2*radius+1;
  const axis = new Float64Array(n);
  const sigma = fwhm / Math.sqrt(8*Math.LN2);
  for (let x=-radius;x<=radius;x++) {
    for (let j=-8;j<=8;j++) axis[x+radius]! += Math.exp(-.5*((x+j/17)/sigma)**2);
  }
  const flux = new Float64Array(n*n);
  for (let y=0;y<n;y++) for (let x=0;x<n;x++) flux[y*n+x]=axis[x]!*axis[y]!;
  return normalise({radius,flux});
}

/** Cells a pixel for the seeing in the wings of a wide kernel, and how far out from the middle finer ones are kept, pixels. */
const WING_CELLS = 2;
export const NEAR_PX = 24;
export function bandKernel(
  camera: PhysicalCameraConfig,
  wavelengthUm: number,
  pixelScale = computeCameraPixelScaleArcsec(camera),
  maxOffset = Infinity,
  shortest = wavelengthUm,
  narrow = false,
  longest = wavelengthUm,
  pupils?: Map<string, Float32Array>,
  minimumSupport = 0,
): Kernel {
  if (!(wavelengthUm > 0 && camera.apertureDiameterM > 0 && pixelScale > 0))
    throw new RangeError('Invalid wavelength, aperture or pixel scale');
  const registered = registeredFwhm(camera, wavelengthUm);
  const blur = registered ?? camera.seeingFwhmArcsec;
  const diffractionPx = (um:number) => rayleighArcsec(um,camera.apertureDiameterM) / (1.22*pixelScale);
  const widestCore = diffractionPx(longest);
  // A mixed visit can span orders of magnitude. Select the small-kernel
  // shortcut per channel and let telescopeKernels pad it for the FFT.
  const resolved = camera.virtualCamera && diffractionPx(wavelengthUm) > .25;
  if (resolved && widestCore <= 32 && !camera.seeingFwhmArcsec)
    return idealKernel(camera,narrow,diffractionPx(wavelengthUm),widestCore,maxOffset);
  if (resolved || widestCore > 32 || camera.seeingFwhmArcsec/pixelScale > 32) {
    const seeingPx = camera.seeingFwhmArcsec/pixelScale;
    return coreKernel(Math.hypot(1.028*diffractionPx(wavelengthUm),seeingPx),
      Math.hypot(1.028*widestCore,seeingPx),maxOffset);
  }
  if (camera.virtualCamera || (.206264806247 * longest <= .1 * camera.apertureDiameterM * pixelScale &&
      blur <= .1 * pixelScale)) {
    // At <= 0.1 px lambda/D the Airy core is inside the central pixel.
    // Integrate the ring-averaged wings (lambda/D)/(pi*r)^3 over the
    // eight neighbouring unit squares. Fold the outer tail into the core.
    const diffraction = .206264806247 * wavelengthUm / (camera.apertureDiameterM * pixelScale);
    const a = .04645782049 * Math.min(diffraction, 1);
    const b = .01435625605 * Math.min(diffraction, 1);
    return { radius: 1, flux: Float64Array.of(b,a,b,a,1-4*(a+b),a,b,a,b) };
  }
  // 341 pupil cells across D, each integrated on a 2x2 grid. The padded
  // transform samples the image three times per lambda/D before pixel binning.
  const step = (0.206264806247 * wavelengthUm) / camera.apertureDiameterM / 3;
  // Fly cameras change the detector sampling every frame. The angular
  // pupil is independent of that sampling. Keep at most 8 × 4 MiB per
  // telescope and always integrate onto the exact requested pixel grid.
  // Only exact registered centres select a response. F129 and F146 are
  // close enough that a nearest-band tolerance would confuse custom light.
  const filter = narrow ? undefined : REGISTERED_BANDS.find(b =>
    (b.instrument === camera.instrument || b.instrument === camera.companionInstrument) &&
    b.effectiveWavelengthUm === wavelengthUm);
  const quantiles = filter?.psfWavelengthsUm;
  // WISE All-Sky Explanatory Supplement IV.4.g: W3 has a second cross.
  // Use thinner equivalent vanes for the weaker rays, not a mechanical model.
  if (filter?.id === 'wise.w3') {
    camera = { ...camera, spiderVanes: [...camera.spiderVanes,
      { angleDeg: 0, widthFrac: .005 }, { angleDeg: 90, widthFrac: .005 }] };
  }
  const key = JSON.stringify([camera.presetId, camera.stpsf, wavelengthUm, narrow, quantiles, camera.apertureDiameterM,
    camera.apertureShape, camera.centralObstructionRatio, camera.spiderVanes,
    camera.outerPupilRatio, camera.mirrorPadCount, camera.wavefrontRmsNm, camera.wfiSca, camera.wfiFilterUm, camera.wfiGrism, camera.nircamModule, camera.filterFracBandwidth]);
  let fine = pupils?.get(key);
  if (!fine) {
    fine = computePolychromaticBandPsf(
      { ...camera, seeingFwhmArcsec: 0 }, wavelengthUm, 1024, step, narrow ? 1 : 17, [], 2, quantiles,
    );
    if (pupils) {
      if (pupils.size >= 8) pupils.delete(pupils.keys().next().value!);
      pupils.set(key, fine);
    }
  }
  // Keep the chromatic scale of the vanes inside one shared outer disc.
  const disc = diffractionRadius(camera, wavelengthUm, pixelScale);
  const outer = diffractionRadius(camera, longest, pixelScale);
  // Ground cameras add Kolmogorov seeing, space cameras a Gaussian for
  // jitter and detector diffusion. With a registered FWHM, solve the extra
  // width in quadrature against the optics alone on the native grid, so
  // the delivered core matches the instrument rather than a nominal pupil.
  const ground = camera.seeingFwhmArcsec > 0;
  const native = computeCameraPixelScaleArcsec(camera);
  let extra = registered ? 0 : camera.seeingFwhmArcsec * (wavelengthUm / 0.55) ** -0.2;
  const solution = JSON.stringify([key, registered, native, ground, camera.pixelResponse,
    camera.aureoleEnergyFrac, camera.aureoleBeta, camera.aureoleCorePx]);
  if (registered && solved.has(solution)) extra = solved.get(solution)!;
  else if (registered) {
    // Measure the effective PSF (optics, aureole, native pixel box and
    // charge sharing) at a quarter pixel, where its width varies smoothly.
    const o = 4, cells = Math.ceil(4 * registered / step);
    const delivered = (blur: number) => {
      const sigma = blur / 2.354820045 / step;
      const centre = crop(fine!, 2 * (cells + Math.ceil(4 * sigma + 1) + 2));
      const source = blur && !ground ? blurPupil(centre, sigma) : centre;
      const sub = integratePixels(source, o * step / native, 0, 0, o * (Math.ceil(4 * registered / native) + 4));
      const r = sub.radius, m = 2 * r + 1;
      const f = camera.aureoleEnergyFrac, b = camera.aureoleBeta ?? 2.45, c = o * camera.aureoleCorePx;
      const amplitude = f > 0 ? f * (b - 1) / (Math.PI * c ** 2) / o ** 2 : 0;
      const sum = sub.flux.reduce((a, v) => a + v, 0);
      const incident = sub.flux.map((v, i) => (1 - f) * v / sum +
        (amplitude ? amplitude * (1 + Math.hypot(i % m - r, Math.floor(i / m) - r) ** 2 / c ** 2) ** -b : 0));
      // Box of one native pixel, then the native neighbours' charge sharing.
      const box = new Float64Array(m * m), rows = new Float64Array(m * m);
      for (let y = 0; y < m; y++)
        for (let x = 0; x < m; x++)
          for (let d = -o / 2; d < o / 2; d++) rows[y * m + x]! += incident[y * m + Math.min(m - 1, Math.max(0, x + d))]!;
      for (let y = 0; y < m; y++)
        for (let x = 0; x < m; x++)
          for (let d = -o / 2; d < o / 2; d++) box[y * m + x]! += rows[Math.min(m - 1, Math.max(0, y + d)) * m + x]!;
      let effective = box;
      if (camera.pixelResponse) {
        const { centre: w0, side, vertical, corner } = pixelResponse(camera.pixelResponse, wavelengthUm);
        const at = (x: number, y: number) => box[Math.min(m - 1, Math.max(0, y)) * m + Math.min(m - 1, Math.max(0, x))]!;
        effective = box.map((v, i) => {
          const x = i % m, y = Math.floor(i / m);
          return w0 * v + side * (at(x - o, y) + at(x + o, y)) + vertical * (at(x, y - o) + at(x, y + o)) +
            corner * (at(x - o, y - o) + at(x + o, y - o) + at(x - o, y + o) + at(x + o, y + o));
        });
      }
      // Retain the native width solver’s calibrated 4x sampling.
      return kernelFwhm({ radius: r, flux: effective }, 4) * native / o;
    };
    extra = Math.sqrt(Math.max(0, registered ** 2 - delivered(0) ** 2));
    // A diffraction core and its aureole do not add in quadrature. Two
    // fixed-point steps on the native grid bring a space core to the
    // registered width.
    for (let i = 0; i < 2 && extra > 0 && !ground; i++)
      extra = Math.sqrt(Math.max(0, extra ** 2 + registered ** 2 - delivered(extra) ** 2));
    if (solved.size >= 64) solved.delete(solved.keys().next().value!);
    solved.set(solution, extra);
  }
  const width = extra / pixelScale;
  const atmosphere = ground && width > 0;
  // Every band shares one support. A few pixels of space jitter fit inside it.
  const bluest = ground ? registeredFwhm(camera, shortest) ?? camera.seeingFwhmArcsec * (shortest / 0.55) ** -0.2 : 0;
  const widest = Math.max(atmosphere ? width : 0, bluest / pixelScale);
  const fraction = camera.aureoleEnergyFrac;
  const core = (camera.aureoleCorePx * computeCameraPixelScaleArcsec(camera)) / pixelScale;
  const beta = camera.aureoleBeta ?? 2.45;
  const limit = camera.aureoleOuterArcsec
    ? camera.aureoleOuterArcsec / pixelScale
    : core * Math.sqrt(Math.max(0, (fraction / 1e-5) ** (1 / (beta - 1)) - 1));
  // Leave a smooth scatter-only tail beyond the diffraction pattern.
  const support = Math.ceil(Math.max(minimumSupport, limit, 1.25 * outer + 16 * widest, 2));
  const radius = Math.min(maxOffset, support);
  const n = 2 * radius + 1;
  // The pixel response describes adjacent native pixels. A fine angular
  // grid used to measure diffraction has no detector charge sharing.
  const response = Math.abs(pixelScale / computeCameraPixelScaleArcsec(camera) - 1) < 1e-6
    ? camera.pixelResponse : undefined;
  const extent = radius + Number(!!response);
  // A well sampled seeing disc already spans six or more cells. Doubling
  // that grid again can exhaust mobile memory for a GALEX mosaic. A disc far
  // inside a pixel needs no finer one: a wide lens would take minutes for nothing.
  const factor = atmosphere ? Math.min(16, Math.max(1, Math.ceil(6 / width))) : 1;
  // The cached pupil stays unblurred; the jitter applies to a copy.
  // The blurred pupil shares the pupil cache, so changing pitch reuses it.
  let source = fine;
  if (width && !atmosphere) {
    const blurKey = key + '|' + extra;
    source = pupils?.get(blurKey) ?? blurPupil(fine, extra / 2.354820045 / step);
    if (pupils && !pupils.has(blurKey)) {
      if (pupils.size >= 8) pupils.delete(pupils.keys().next().value!);
      pupils.set(blurKey, source);
    }
  }
  /** The pupil's light over `extent` pixels each way, on cells `factor` times finer than a pixel for the seeing. Its sum is not one yet. */
  const light = (factor: number, extent: number, radius: number) => {
    const reach = Math.ceil(Math.min(disc, extent + (atmosphere ? 32 * width : 0)) * factor);
    let k = integratePixels(source, (step * factor) / pixelScale, 0, 0, reach);
    for (let y = -k.radius; y <= k.radius; y++)
      for (let x = -k.radius; x <= k.radius; x++)
        k.flux[(y + k.radius) * (2 * k.radius + 1) + x + k.radius]! *= windowWeight(
          Math.hypot(x, y),
          disc * factor,
        );
    // A line source is a suitable approximation only for straight vanes
    // on an annular pupil with seeing at least three diffraction cells wide.
    // Where an outer aureole has been measured, keep that empirical wing.
    // Adding an independent extrapolation would count its spike light twice.
    if (atmosphere && !camera.aureoleOuterArcsec && camera.apertureShape === 'circular' && camera.spiderVanes.length
        && extra >= 9 * step && extent > disc) {
      const { scales, weights } = psfQuadrature(camera, wavelengthUm, narrow ? 1 : 17, [], quantiles);
      const pitches = scales.map(s => 3 * step * factor / (pixelScale * s));
      // A diffuse scatter radius can be several arcminutes. Keep the ray
      // calculation within one atmospheric padding span of the FFT disc,
      // independent of the scatter tail and any requested image crop.
      const taper = disc + 32 * width;
      const limit = Math.min(extent + 4 * width, taper);
      k = extendSpikes(k, camera, disc * factor, limit * factor, taper * factor, pitches, weights);
    }
    if (!atmosphere) return k;
    // Apply seeing above detector Nyquist to avoid alternating sidelobes.
    const blurred = seeing(k, width * factor);
    k = integratePixels(Float32Array.from(blurred.flux), 1 / factor, 0, 0, radius);
    // The padded atmospheric FFT also has a finite square boundary.
    for (let y = -k.radius; y <= k.radius; y++)
      for (let x = -k.radius; x <= k.radius; x++)
        k.flux[(y + k.radius) * (2 * k.radius + 1) + x + k.radius]! *= windowWeight(
          Math.hypot(x, y),
          (blurred.radius - 1) / factor,
        );
    // Side lobes of cells coarser than the seeing alternate and cancel within a pixel: what is left below nothing goes only here.
    k.flux.forEach((v, i) => { k.flux[i] = Math.max(0, v); });
    return k;
  };
  // A disc of seeing inside a pixel needs the fine cells only where the light changes within its width, near the middle.
  // Over a whole wide kernel they would take a gigabyte and a minute; farther out two to a pixel do.
  const parted = atmosphere && factor > WING_CELLS && extent > 2 * NEAR_PX;
  const k = light(parted ? WING_CELLS : factor, extent, radius);
  if (parted) {
    const near = light(factor, NEAR_PX, NEAR_PX), m = 2 * NEAR_PX + 1, wide = 2 * k.radius + 1;
    for (let y = -NEAR_PX; y <= NEAR_PX; y++)
      for (let x = -NEAR_PX; x <= NEAR_PX; x++) {
        const i = (y + k.radius) * wide + x + k.radius, share = windowWeight(Math.hypot(x, y), NEAR_PX);
        k.flux[i] = share * near.flux[(y + NEAR_PX) * m + x + NEAR_PX]! + (1 - share) * k.flux[i]!;
      }
  }
  normalise(k);
  const stride = 2 * extent + 1;
  const incident = new Float64Array(stride * stride);
  const corona = camera.detectorType === 'retina' && core > 0
    ? ocularCorona(core, 3 * step / pixelScale) : undefined;
  const amplitude = fraction > 0 ? (fraction * (beta - 1)) / (Math.PI * core ** 2) : 0;
  for (let y = -extent; y <= extent; y++)
    for (let x = -extent; x <= extent; x++) {
      const halo = amplitude ? amplitude * (1 + (Math.hypot(x, y) / core) ** 2) ** -beta : 0;
      const pupil =
        Math.max(Math.abs(x), Math.abs(y)) <= k.radius
          ? k.flux[(y + k.radius) * (2 * k.radius + 1) + x + k.radius]!
          : 0;
      incident[(y + extent) * stride + x + extent] = halo * (corona?.(x,y) ?? 1) + (1 - fraction) * pupil;
    }
  if (response && filter?.cruciform) scatterCross(incident, stride, filter.cruciform);
  const flux = response ? diffuseCharge(incident, stride, response, wavelengthUm) : incident;
  for (let y = -radius; y <= radius; y++)
    for (let x = -radius; x <= radius; x++)
      flux[(y + radius) * n + x + radius]! *= windowWeight(Math.hypot(x, y), support);
  const profile = filter && effectiveProfile(filter.id, camera);
  if (profile) applyEffective({ radius, flux }, profile, pixelScale / native, support);
  return normalise({ radius, flux });
}

/** Delivered FWHM in arcseconds: measured, else seeing and diffraction. */
export function deliveredFwhm(camera: PhysicalCameraConfig, um: number) {
  return registeredFwhm(camera, um) ?? Math.hypot(
    camera.seeingFwhmArcsec * (um / .55) ** -.2, 1.028 * rayleighArcsec(um, camera.apertureDiameterM) / 1.22);
}

/** Gaussians of the delivered width, in no time, while the optics are computed. */
export function draftKernels(grid: OpticalGrid, maxOffset = Infinity): Kernel[] {
  const scale = grid.pixelScaleArcsec ?? computeCameraPixelScaleArcsec(grid.camera);
  const primary = grid.survey.wavelengthsUm;
  const waves = [...grid.supplements ?? [], { wavelengths: primary }].flatMap(f => f.wavelengths.map((um, c) => um || primary[c]!));
  const widths = waves.map(um => deliveredFwhm(bandCamera(grid.camera, grid.survey.id, um), um) / scale);
  const widest = Math.max(...widths);
  const cache = new Map<number, Kernel>();
  return widths.map(w => cache.get(w) ?? (cache.set(w, coreKernel(w, widest, maxOffset)), cache.get(w)!));
}

export type OpticalGrid = Pick<TelescopePreset, 'camera'> & {
  bypass?: boolean;
  /** A monochromatic primary exposure, using the same optics as a line layer. */
  monochromatic?: boolean;
  /** false: no wide wings round light far above white. */
  farWings?: boolean;
  pixelScaleArcsec?: number;
  survey: Pick<TelescopePreset['survey'], 'bandIds' | 'wavelengthsUm'> & {id?: import('../../../makers/galaxy/types').SurveyPresetId};
  supplements?: readonly { wavelengths: readonly number[]; narrow: boolean }[];
};
export function telescopeKernels(
  { camera, survey, supplements = [], pixelScaleArcsec, monochromatic = false }: OpticalGrid,
  maxOffset = Infinity,
  pupils?: Map<string, Float32Array>,
) {
  const scale = pixelScaleArcsec ?? computeCameraPixelScaleArcsec(camera);
  const filters = [...supplements, { wavelengths: survey.wavelengthsUm, narrow: monochromatic }];
  const shortest = Math.min(...filters.flatMap((f) => f.wavelengths).filter(Boolean));
  const longest = Math.max(...filters.flatMap((f) => f.wavelengths));
  // Mixed space surveys use one angular grid. The GPU partitions every
  // channel on the same support, including continuum and line layers.
  const optics = new Map<number, PhysicalCameraConfig>();
  for (const w of filters.flatMap(f => f.wavelengths)) {
    if (!w || optics.has(w)) continue;
    const c = bandCamera(camera, survey.id, w);
    optics.set(w,c);
  }
  let shared = 0;
  if ([...optics.values()].some(c => c !== camera)) for (const c of optics.values()) {
    const core = c.aureoleCorePx * computeCameraPixelScaleArcsec(c) / scale;
    const halo = core * Math.sqrt(Math.max(0, (c.aureoleEnergyFrac / 1e-5) ** (1 / ((c.aureoleBeta ?? 2.45) - 1)) - 1));
    shared = Math.max(shared, halo, 1.25 * diffractionRadius(c, longest, scale));
  }
  const cache = new Map<string, Kernel>();
  const kernels = filters.flatMap(({ wavelengths, narrow }) =>
    wavelengths.map((value, c) => {
      // Empty channels carry zero flux and can reuse the primary transfer.
      const lambda =
        value === 0 && wavelengths !== survey.wavelengthsUm ? survey.wavelengthsUm[c]! : value;
      const key = lambda + ':' + narrow;
      if (!cache.has(key))
        cache.set(key, bandKernel(optics.get(lambda) ?? camera, lambda, scale, maxOffset, shortest, narrow, longest, pupils, shared));
      return cache.get(key)!;
    }),
  );
  // The shader addresses every summed-area table with one common stride.
  // An unresolved channel can take the 3x3 shortcut even when another
  // channel needs a full FFT (e.g. a GALEX NUV wavelength sweep).
  const radius = Math.max(...kernels.map(k=>k.radius));
  const padded = new Map<Kernel,Kernel>();
  return kernels.map(k=>{
    if (k.radius===radius) return k;
    const prior=padded.get(k);
    if (prior) return prior;
    const size=2*radius+1, n=2*k.radius+1, pad=radius-k.radius;
    const flux=new Float64Array(size*size);
    for (let y=0; y<n; y++)
      flux.set(k.flux.subarray(y*n,(y+1)*n),(y+pad)*size+pad);
    const result={radius,flux};
    padded.set(k,result);
    return result;
  });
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

export function transformSize(radius: number) {
  return Math.min(1024, Math.max(256, 2 ** Math.ceil(Math.log2(4 * radius))));
}

// Split *only* if the kernel exceeds a workgroup's transform. Each block has
// offsets [-N/4,N/4], leaving N/2 uncontaminated samples for overlap-save.
export function* kernelBlocks(k: Kernel, width: number, height: number, packedSize?: number, single = false) {
  const r = k.radius;
  const rx = Math.min(width - 1, r),
    ry = Math.min(height - 1, r);
  const partitioned = packedSize !== undefined;
  const n = packedSize ?? transformSize(Math.max(rx, ry));

  // A short output step can accommodate a larger halo without shifted
  // blocks. The entire support must still fit in the transform.
  if (single && 2*r >= n) throw new RangeError('Kernel exceeds the transform');
  const halo = single ? r : n / 4;

  // Put the centre in the first block, so no bright peak is split and
  // every output starts with its core even when outer tiles are disjoint.
  function centres(extent: number) {
    const offsets = [0];
    if (single) return offsets;
    // Align adjacent shifts with the output lattice so they share source FFTs.
    const step = n / 2 + (partitioned ? 0 : 1);
    for (let i = step; i - n / 4 <= extent; i += step) offsets.push(-i, i);
    return offsets;
  }
  // The inner block owns the shared endpoint on each axis.
  const lo = (c: number) => c - halo + Number(partitioned && c > 0);
  const hi = (c: number) => c + halo - Number(partitioned && c < 0);
  for (const cy of centres(ry))
    for (const cx of centres(rx)) {
      const re = new Float64Array(n * n);
      for (let y = Math.max(-ry, lo(cy)); y <= Math.min(ry, hi(cy)); y++)
        for (let x = Math.max(-rx, lo(cx)); x <= Math.min(rx, hi(cx)); x++)
          re[((y - cy + n) % n) * n + ((x - cx + n) % n)] = k.flux[(y + r) * (2 * r + 1) + x + r]!;
      if (!re.some((value) => value > 0)) continue;
      if (partitioned) {
        yield { cx, cy, n, otf: realTransfer(re, n), first: cx === 0 && cy === 0 };
        continue;
      }
      const im = new Float64Array(n * n);
      fft2dInPlace(re, im, n);
      const otf = new Float32Array(n * n * 2);
      for (let i = 0; i < n * n; i++) {
        otf[2 * i] = re[i]!;
        otf[2 * i + 1] = im[i]!;
      }
      yield { cx, cy, n, otf, first: cx === 0 && cy === 0 };
    }
}
