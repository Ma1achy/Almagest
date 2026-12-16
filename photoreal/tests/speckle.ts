// Speckle metric shared by stellar.spec and its unit tests.
//
// Spatial term: residual = frame - smooth background - PSF-model fits of the
// detected point sources. Each peak is fitted with the frame's empirical PSF,
// solving for flux and a sub-pixel position. What
// remains is speckle: single-pixel peaks and structure that is not PSF-shaped.
//
// Temporal term: warp frame t onto frame t+1 through the known camera rotation
// and take the same statistic on the difference. This catches popping and
// flicker. Detector noise that is independent between the frames is removed
// in quadrature, using a repeat of frame t+1 with a fresh noise draw.
//
// Both terms are judged against the stellar.spec bounds: rms < 3 and
// frac(|residual| > 20) < .003, in 8-bit display units of (r+g+b)/3.

export interface Rgba { width: number; height: number; data: ArrayLike<number> }
export interface SpeckleStats { rms: number; fraction: number }

export const SPECKLE_RMS = 3;
export const SPECKLE_FRACTION = .003;
export const SPECKLE_LEVEL = 20;
/** Fit window half width, px. */
const REACH = 3;
/** Saturated display value: such pixels are lower bounds and are not fitted. */
const SATURATED = 254;
/** Least share of a window's light a PSF fit must explain to be a source. */
const SHAPE = .7;

export function luminance(img: Rgba) {
  const {width: w, height: h, data} = img;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) lum[i] = (data[4 * i]! + data[4 * i + 1]! + data[4 * i + 2]!) / 3;
  return lum;
}

function saturation(img: Rgba) {
  const {width: w, height: h, data} = img;
  const s = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) s[i] = Number(Math.max(data[4 * i]!, data[4 * i + 1]!, data[4 * i + 2]!) >= SATURATED);
  return s;
}

/** Running median over a (2r+1)^2 window, clamped at the edges. Median
 * filters keep edges (dust lanes) and drop compact sources. */
export function medianBackground(lum: Float32Array, w: number, h: number, r = 3) {
  // Quantise to 1/3 LSB: (r+g+b) is an integer 0..765.
  const q = new Uint16Array(w * h);
  for (let i = 0; i < q.length; i++) q[i] = Math.min(765, Math.max(0, Math.round(lum[i]! * 3)));
  const out = new Float32Array(w * h);
  const hist = new Int32Array(766);
  const side = 2 * r + 1, half = (side * side + 1) >> 1;
  const at = (x: number, y: number) =>
    q[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))]!;
  for (let y = 0; y < h; y++) {
    hist.fill(0);
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) hist[at(dx, y + dy)]!++;
    let m = 0, below = 0; // below = count of values < m
    for (let x = 0; x < w; x++) {
      if (x > 0) for (let dy = -r; dy <= r; dy++) {
        const o = at(x - r - 1, y + dy), n = at(x + r, y + dy);
        hist[o]!--; if (o < m) below--;
        hist[n]!++; if (n < m) below++;
      }
      // Move m so that below < half <= below + hist[m].
      while (below >= half) { m--; below -= hist[m]!; }
      while (below + hist[m]! < half) { below += hist[m]!; m++; }
      out[y * w + x] = m / 3;
    }
  }
  return out;
}

// Abramowitz & Stegun 7.1.26, |error| < 1.5e-7.
export function erf(x: number) {
  const s = Math.sign(x), a = Math.abs(x), t = 1 / (1 + .3275911 * a);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - .284496736) * t + .254829592) * t * Math.exp(-a * a);
  return s * y;
}

/** Pixel-integrated Gaussian, 1-D: flux fraction in the pixel at offset d. */
export function pixelGaussian(d: number, sigma: number) {
  const k = 1 / (sigma * Math.SQRT2);
  return .5 * (erf((d + .5) * k) - erf((d - .5) * k));
}

// Four samples per detector pixel. Represent shifts as integers on a
// finer lattice to share interpolated 7x7 stamps between sources.
const SIDE = 2 * REACH + 1, N = SIDE ** 2;
const SCALE = 4, CENTER = (REACH + 1) * SCALE, GRID = 2 * CENTER + 1;
const PHASE = 32;
interface Fit {i: number; a: number; x: number; y: number; gain: number; p: Float32Array}

function median(a: number[]) {
  a.sort((x, y) => x - y);
  return a[a.length >> 1] ?? 0;
}

/** The pixel response is already in the measurements. Interpolate the
 * signed surface directly, retaining anisotropy and sharpening rings. */
class EPSF {
  private cache = new Map<number, Float32Array>();
  readonly grid: Float32Array;
  constructor(grid: Float32Array) {this.grid = grid;}
  profile(x: number, y: number, scale = 1) {
    const key = scale * 65536 + y * 2 * PHASE + x;
    let p = this.cache.get(key);
    if (!p) {
      p = new Float32Array(N);
      const g = this.grid;
      for (let k = 0; k < N; k++) {
        const u = CENTER + (k % SIDE - REACH - x / PHASE) * SCALE / scale;
        const v = CENTER + (Math.floor(k / SIDE) - REACH - y / PHASE) * SCALE / scale;
        if (u < 0 || v < 0 || u >= GRID - 1 || v >= GRID - 1) continue;
        const dx = u % 1, dy = v % 1;
        const j = Math.floor(v) * GRID + Math.floor(u);
        p[k] = (1 - dy) * ((1 - dx) * g[j]! + dx * g[j + 1]!) + dy * ((1 - dx) * g[j + GRID]! + dx * g[j + GRID + 1]!);
      }
      this.cache.set(key, p);
    }
    return p;
  }
  // Positive least-squares amplitude dp/pp. Its reduction in squared
  // residual is dp²/pp. Only the application pass allows dilation for
  // display compression, using the same range as the old width search.
  fit(i: number, win: Float32Array, use: Float32Array, flexible = false) {
    const f: Fit = {i, x: 0, y: 0, gain: 0, a: 0, p: this.profile(0, 0)};
    let scale = 1;
    const attempt = (x: number, y: number, z = scale) => {
      if (Math.max(Math.abs(x), Math.abs(y)) > PHASE * .625) return;
      const p = this.profile(x, y, z);
      let dp = 0, pp = 0;
      for (let k = 0; k < N; k++) {
        dp += win[k]! * p[k]!;
        pp += use[k]! * p[k]! * p[k]!;
      }
      if (dp > 0 && dp * dp > f.gain * pp) {
        scale = z; f.x = x; f.y = y; f.gain = dp * dp / pp; f.a = dp / pp; f.p = p;
      }
    };
    for (let step = PHASE / 2; step >= 1; step /= 2) {
      const {x, y} = f;
      for (let dy = -step; dy <= step; dy += step) for (let dx = -step; dx <= step; dx += step) attempt(x + dx, y + dy);
      if (flexible) {
        const q = scale;
        for (const z of [.8, 1, 1.25, 1.6, 2]) if (z !== q) attempt(f.x, f.y, z);
      }
    }
    return f;
  }
}

/** Anderson & King style alternating registration and stacking.
 * Initialise from 3x3 centroids and L2 norms, then re-estimate amplitude
 * and pixel phase from the previous stack. Use the median in each phase
 * bin to limit contamination by companions. Smooth over axial neighbours
 * (one quarter pixel), skipping empty bins. No calibrators means a zero
 * model, so an impulse-only field cannot train its own spikes away. */
function empirical(d: Float32Array, sat: Uint8Array, peaks: number[], w: number, h: number) {
  const stars = [];
  const use = new Float32Array(N).fill(1);
  for (const i of peaks) {
    const peak = d[i]!;
    if (peak < SPECKLE_LEVEL || stars.length >= 512) break;
    if (i % w < REACH || i % w >= w - REACH || i < REACH * w || i >= (h - REACH) * w) continue;
    const win = new Float32Array(N);
    let sx = 0, sy = 0, total = 0, ok = true;
    for (let k = 0; k < N; k++) {
      const x = k % SIDE - REACH, y = Math.floor(k / SIDE) - REACH, j = i + y * w + x;
      const v = win[k] = d[j]!;
      if (sat[j] || (i !== j && v >= peak) || (Math.max(Math.abs(x), Math.abs(y)) >= 2 && v > .5 * peak)) ok = false;
      if (Math.max(Math.abs(x), Math.abs(y)) <= 1) {
        sx += x * v; sy += y * v; total += v;
      }
    }
    // Require supporting light in adjacent pixels for a training star.
    if (ok && total > 1.5 * peak) {
      const phase = (sum: number) => Math.min(.5, Math.max(-.5, sum / total));
      stars.push({i, win, x: phase(sx), y: phase(sy), a: Math.hypot(...win)});
    }
  }
  let psf: EPSF | undefined;
  for (let iter = 0; iter < 5; iter++) {
    const bins = Array.from({length: GRID ** 2}, (): number[] => []);
    for (const s of stars) {
      if (psf) {
        const f = psf.fit(s.i, s.win, use);
        if (!f.a) continue;
        s.x = f.x / PHASE; s.y = f.y / PHASE; s.a = f.a;
      }
      for (let k = 0; k < N; k++) {
        const x = CENTER + Math.round((k % SIDE - REACH - s.x) * SCALE);
        const y = CENTER + Math.round((Math.floor(k / SIDE) - REACH - s.y) * SCALE);
        bins[y * GRID + x]!.push(s.win[k]! / s.a);
      }
    }
    const g = Float32Array.from(bins, median);
    const grid = new Float32Array(g.length);
    for (let j = GRID + 1; j < g.length - GRID - 1; j++) {
      let sum = 0, weight = 0;
      for (const k of [j, j - 1, j + 1, j - GRID, j + GRID]) {
        if (!bins[k]!.length) continue;
        const q = k === j ? 4 : 1;
        sum += q * g[k]!; weight += q;
      }
      grid[j] = sum / (weight || 1);
    }
    psf = new EPSF(grid);
  }
  return {psf: psf!, stars: stars.length};
}

// Photographs are area-averaged to 1280 px wide (Pillow BOX, height
// rounded to preserve aspect ratio) before measuring. Renders stay native.
type SpatialOptions = {border?: number} & (
  | {photo: true; repeat?: never}
  | {photo?: false; repeat?: Rgba}
);

// Mask bright sources and saturation. Estimate sky MAD locally since
// photon noise varies across the field. Combine variances by tile area,
// counting a fully masked tile conservatively as zero noise.
function skyNoise(d: Float32Array, sat: Uint8Array, peaks: number[], offsets: Int32Array, w: number, h: number) {
  const mask = sat.slice();
  for (const i of peaks) {
    if (d[i]! < SPECKLE_LEVEL) break;
    for (let k = 0; k < N; k++) {
      const x = i % w + k % SIDE - REACH;
      if (x >= 0 && x < w) mask[i + offsets[k]!] = 1;
    }
  }
  let variance = 0, pixels = 0;
  for (let y = 0; y < h; y += 32) for (let x = 0; x < w; x += 32) {
    const sky: number[] = [];
    let n = 0;
    for (let j = y; j < Math.min(y + 32, h); j++) for (let k = x; k < Math.min(x + 32, w); k++) {
      const i = j * w + k;
      if (!mask[i]) sky.push(d[i]!);
      n++;
    }
    const m = median(sky);
    variance += n * (1.4826 * median(sky.map(v => Math.abs(v - m)))) ** 2;
    pixels += n;
  }
  return Math.sqrt(variance / pixels);
}

export function spatialSpeckle(img: Rgba, opts: SpatialOptions = {}) {
  const {width: w, height: h} = img;
  const lum = luminance(img), sat = saturation(img), bg = medianBackground(lum, w, h);
  const d = lum.map((v, i) => v - bg[i]!);
  const threshold = 4;
  const peaks: number[] = [];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, v = d[i]!;
    if (v < threshold) continue;
    // Strict against earlier neighbours, weak against later: one peak per plateau.
    if (v <= d[i - w - 1]! || v <= d[i - w]! || v <= d[i - w + 1]! || v <= d[i - 1]!) continue;
    if (v < d[i + 1]! || v < d[i + w - 1]! || v < d[i + w]! || v < d[i + w + 1]!) continue;
    peaks.push(i);
  }
  peaks.sort((a, b) => d[b]! - d[a]!);
  const {psf, stars} = empirical(d, sat, peaks, w, h);
  const offsets = Int32Array.from({length: N}, (_, k) => (Math.floor(k / SIDE) - REACH) * w + k % SIDE - REACH);
  let noise = 0;
  if (opts.photo) {
    noise = skyNoise(d, sat, peaks, offsets, w, h);
  } else if (opts.repeat) {
    if (opts.repeat.width !== w || opts.repeat.height !== h) throw Error('Noise repeat has different dimensions');
    // Independent draws of the same scene have twice the noise variance.
    const other = luminance(opts.repeat);
    noise = statistic(lum.map((v, i) => v - other[i]!), w, h, opts.border).rms / Math.SQRT2;
  }
  const win = new Float32Array(N), use = new Float32Array(N);
  function apply(f: Fit, sign: number) {
    for (let k = 0; k < N; k++) {
      const j = f.i + offsets[k]!, x = f.i % w + k % SIDE - REACH;
      if (x >= 0 && x < w && j >= 0 && j < d.length) d[j]! += sign * f.a * f.p[k]!;
    }
  }
  function fit(i: number, judge: boolean) {
    let e = 0, n = 0;
    for (let k = 0; k < N; k++) {
      const j = i + offsets[k]!, x = i % w + k % SIDE - REACH;
      use[k] = Number(x >= 0 && x < w && j >= 0 && j < d.length && !sat[j]);
      win[k] = use[k] ? d[j]! : 0;
      e += win[k]! ** 2; n += use[k]!;
    }
    const f = psf.fit(i, win, use, true);
    if (!judge) return {f, ok: f.a > 0};
    // Estimate local scatter outside the 3x3 core. Judge the signal
    // energy in the entire unsaturated window after subtracting the
    // expected scatter. This local estimate never reduces the score.
    const outer: number[] = [];
    for (let k = 0; k < N; k++) {
      const radius = Math.max(Math.abs(k % SIDE - REACH), Math.abs(Math.floor(k / SIDE) - REACH));
      if (use[k] && radius >= 2) outer.push(Math.abs(win[k]! - f.a * f.p[k]!));
    }
    const bgNoise = 1.4826 * median(outer);
    // Even a narrow ePSF must beat a competing one-pixel source.
    const spikeGain = Math.max(win[N >> 1]!, 0) ** 2;
    return {f, ok: f.gain > spikeGain && f.gain >= SHAPE * (e - n * bgNoise ** 2)};
  }
  // Deblend brightest first, then judge each with neighbours removed.
  const fits: Fit[] = [];
  for (const i of peaks) {
    const {f, ok} = fit(i, false);
    if (ok) { apply(f, -1); fits.push(f); }
  }
  let sources = 0;
  for (const old of fits) {
    apply(old, 1);
    const {f, ok} = fit(old.i, true);
    if (ok) { apply(f, -1); sources++; }
  }
  for (let i = 0; i < d.length; i++) if (sat[i]) d[i] = Math.max(d[i]!, 0);
  const raw = statistic(d, w, h, opts.border);
  return {
    raw, noise, stars, sources, profile: psf.profile(0, 0),
    rms: Math.sqrt(Math.max(0, raw.rms ** 2 - noise ** 2)), fraction: raw.fraction, residual: d
  };
}

export function statistic(r: Float32Array, w: number, h: number, border = 1, valid?: Uint8Array): SpeckleStats {
  let e = 0, hits = 0, n = 0;
  for (let y = border; y < h - border; y++) for (let x = border; x < w - border; x++) {
    const i = y * w + x;
    if (valid && !valid[i]) continue;
    const v = r[i]!;
    e += v * v; hits += Number(Math.abs(v) > SPECKLE_LEVEL); n++;
  }
  return {rms: Math.sqrt(e / Math.max(n, 1)), fraction: hits / Math.max(n, 1)};
}
/** Camera: row-major rotation with rows right, down, back (world frame), and
 * the focal length in px. Pixel (x, y) centres look along
 * right*u + down*v - back with u = (x + .5 - w/2)/f, v = (y + .5 - h/2)/f. */
export interface View { rotation: ArrayLike<number>; focal: number }

function cubic(t: number) {
  // Keys, a = -.5: weights for taps at -1, 0, 1, 2.
  const t2 = t * t, t3 = t2 * t;
  return [-.5 * t3 + t2 - .5 * t, 1.5 * t3 - 2.5 * t2 + 1, -1.5 * t3 + 2 * t2 + .5 * t, .5 * t3 - .5 * t2];
}

/** Resample frame `a` (seen from view `from`) onto the pixels of view `to`
 * under a pure camera rotation. Returns warped luminance, the valid mask
 * (source fully inside `a`, 3 px from its edge) and per-pixel sum of squared
 * interpolation weights (noise variance gain). */
export function warpRotation(lum: Float32Array, w: number, h: number, from: View, to: View) {
  const out = new Float32Array(w * h), valid = new Uint8Array(w * h), gain = new Float32Array(w * h);
  const A = from.rotation, B = to.rotation;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = (x + .5 - w / 2) / to.focal, v = (y + .5 - h / 2) / to.focal;
    const r = [0, 1, 2].map(c => B[c]! * u + B[3 + c]! * v - B[6 + c]!);
    const right = A[0]! * r[0]! + A[1]! * r[1]! + A[2]! * r[2]!;
    const down = A[3]! * r[0]! + A[4]! * r[1]! + A[5]! * r[2]!;
    const back = A[6]! * r[0]! + A[7]! * r[1]! + A[8]! * r[2]!;
    if (back >= 0) continue;
    const sx = right / -back * from.focal + w / 2 - .5, sy = down / -back * from.focal + h / 2 - .5;
    const ix = Math.floor(sx), iy = Math.floor(sy);
    if (ix < 3 || iy < 3 || ix > w - 5 || iy > h - 5) continue;
    const wx = cubic(sx - ix), wy = cubic(sy - iy);
    let s = 0, g = 0;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const k = wx[i]! * wy[j]!;
      s += k * lum[(iy + j - 1) * w + ix + i - 1]!; g += k * k;
    }
    const o = y * w + x;
    out[o] = s; valid[o] = 1; gain[o] = g;
  }
  return {lum: out, valid, gain};
}

export interface TemporalResult extends SpeckleStats { raw: SpeckleStats; noiseRms: number; pixels: number }

/** Warp frame t (`a`, view `from`) onto frame t+1 (`b`, view `to`) and take
 * the statistic on the difference. `repeat` is frame t+1 again with an
 * independent noise draw: detector noise, which differs between any two
 * exposures, is removed from the rms in quadrature. The fraction above 20
 * LSB is taken on the raw difference. */
export function temporalSpeckle(a: Rgba, b: Rgba, from: View, to: View, repeat?: Rgba): TemporalResult {
  const {width: w, height: h} = b;
  const warped = warpRotation(luminance(a), w, h, from, to);
  const lb = luminance(b), lr = repeat ? luminance(repeat) : undefined;
  const diff = new Float32Array(w * h);
  let noise = 0, n = 0;
  for (let i = 0; i < diff.length; i++) {
    if (!warped.valid[i]) continue;
    diff[i] = lb[i]! - warped.lum[i]!;
    if (lr) {
      // E[(b - b')^2]/2 = per-exposure noise variance; frame t carries it
      // through the interpolation weights.
      noise += (lb[i]! - lr[i]!) ** 2 / 2 * (1 + warped.gain[i]!);
    }
    n++;
  }
  const raw = statistic(diff, w, h, 1, warped.valid);
  const noiseVar = n ? noise / n : 0;
  return {
    rms: Math.sqrt(Math.max(raw.rms ** 2 - noiseVar, 0)), fraction: raw.fraction,
    raw, noiseRms: Math.sqrt(noiseVar), pixels: n,
  };
}

/** The 4-neighbour high-pass statistic the spec used before (for reports). */
export function laplacianSpeckle(img: Rgba): SpeckleStats {
  const {width: w, height: h} = img, lum = luminance(img), r = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    r[i] = lum[i]! - (lum[i - 1]! + lum[i + 1]! + lum[i - w]! + lum[i + w]!) / 4;
  }
  return statistic(r, w, h);
}
