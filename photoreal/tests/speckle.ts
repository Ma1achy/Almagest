// Speckle metric shared by stellar.spec and its unit tests.
//
// Spatial term: residual = frame - smooth background - PSF-model fits of the
// detected point sources. Each peak is fitted with the frame's own PSF (the
// pixel-integrated Gaussian), solving for flux and a sub-pixel position. What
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
/** Least share of a window's light a PSF fit must explain to be a source. A
 * 1 px spike fitted by the narrowest allowed PSF (.8 sigma) explains ~.67. */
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

/** Width multiples tried per source. A display tone curve widens a Gaussian
 * (a power law gamma<1 scales sigma by 1/sqrt(gamma)) and its toe can narrow
 * the faintest by a little; never below .8 of the PSF. */
const WIDTHS = [.8, 1, 1.25, 1.6, 2];
/** Coarse start of the search; the pattern search refines all three. */
const OFFSETS = Array.from({length: 11}, (_, i) => -.5 + i * .1);

interface Fit { x: number; y: number; a: number; ox: number; oy: number; s: number; explained: number; left: number }

/** Search lattice: offsets in .005 px within +-.6 px; widths .8-2x the PSF
 * in 1% steps. Profiles are cached per lattice point. */
const O_STEP = .005, O_MAX = 120, K_MAX = Math.ceil(Math.log(WIDTHS[WIDTHS.length - 1]! / WIDTHS[0]!) / Math.log(1.01));
class Lattice {
  private cache: (Float32Array | undefined)[] = [];
  readonly sigma: number;
  constructor(sigma: number) { this.sigma = sigma; }
  width(k: number) { return this.sigma * WIDTHS[0]! * 1.01 ** k; }
  axis(oi: number, k: number) {
    const key = k * (2 * O_MAX + 1) + oi + O_MAX;
    let p = this.cache[key];
    if (!p) {
      p = new Float32Array(2 * REACH + 1);
      for (let j = 0; j < p.length; j++) p[j] = pixelGaussian(j - REACH - oi * O_STEP, this.width(k));
      this.cache[key] = p;
    }
    return p;
  }
}

function axis(o: number, s: number) {
  const p = new Float32Array(2 * REACH + 1);
  for (let j = 0; j < p.length; j++) p[j] = pixelGaussian(j - REACH - o, s);
  return p;
}

let fitFlux = 0;
/** chi^2 reduction (dp^2/pp) of the least-squares flux for one PSF; the
 * flux is left in fitFlux. */
function gainOf(win: Float32Array, use: Float32Array, px: Float32Array, py: Float32Array) {
  // win is zero where use is zero, so only pp needs the mask.
  let dp = 0, pp = 0, k = 0;
  for (let v = 0; v < 7; v++) {
    const qy = py[v]!;
    let rowDp = 0, rowPp = 0;
    for (let u = 0; u < 7; u++, k++) {
      const p = px[u]!;
      rowDp += win[k]! * p; rowPp += use[k]! * p * p;
    }
    dp += rowDp * qy; pp += rowPp * qy * qy;
  }
  if (dp <= 0 || pp <= 0) return -1;
  fitFlux = dp / pp;
  return dp * dp / pp;
}

const START_OFFSETS = [-100, -50, 0, 50, 100];
const START_K = [0, Math.round(K_MAX / 2), K_MAX];
const MOVES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const;

/** Flux, sub-pixel position and width of one source: a coarse grid, then a
 * shrinking pattern search on the lattice. */
function fitSource(win: Float32Array, use: Float32Array, L: Lattice): Fit | undefined {
  let best = -1, ox = 0, oy = 0, k = 0, a = 0;
  for (const k0 of START_K) for (const y0 of START_OFFSETS) for (const x0 of START_OFFSETS) {
    const g = gainOf(win, use, L.axis(x0, k0), L.axis(y0, k0));
    if (g > best) { best = g; ox = x0; oy = y0; k = k0; a = fitFlux; }
  }
  if (best < 0) return undefined;
  for (const step of [16, 8, 4, 2, 1]) {
    for (let moved = true, n = 0; moved && n < 8; n++) {
      moved = false;
      for (const [dx, dy, dk] of MOVES) {
        const tx = Math.min(O_MAX, Math.max(-O_MAX, ox + dx * step)), ty = Math.min(O_MAX, Math.max(-O_MAX, oy + dy * step));
        const tk = Math.min(K_MAX, Math.max(0, k + dk * step));
        const g = gainOf(win, use, L.axis(tx, tk), L.axis(ty, tk));
        if (g > best * (1 + 1e-6)) { best = g; ox = tx; oy = ty; k = tk; a = fitFlux; moved = true; }
      }
    }
  }
  let energy = 0;
  for (let i = 0; i < win.length; i++) energy += win[i]! * win[i]!;
  return {x: 0, y: 0, a, ox: ox * O_STEP, oy: oy * O_STEP, s: L.width(k), explained: best / energy, left: energy - best};
}

export interface SpatialOptions {
  /** Point-source PSF sigma, px, before pixel integration. */
  sigma: number;
  /** Peak detection level above the background, display LSB. */
  threshold?: number;
  border?: number;
}

export interface SpatialResult extends SpeckleStats { sources: number; residual: Float32Array }

/** Frame minus background minus PSF fits of the detected point sources. */
export function psfResidual(img: Rgba, opts: SpatialOptions) {
  const {width: w, height: h} = img;
  const lum = luminance(img), sat = saturation(img);
  const bg = medianBackground(lum, w, h);
  const d = new Float32Array(w * h);
  for (let i = 0; i < d.length; i++) d[i] = lum[i]! - bg[i]!;
  const threshold = opts.threshold ?? 4;
  // Pixel noise from the median absolute deviation of the background-
  // subtracted frame: a fit whose leftover exceeds the window's noise and
  // which explains under SHAPE of its window's light is not PSF-shaped.
  const sample: number[] = [];
  for (let i = 0; i < d.length; i += 7) sample.push(Math.abs(d[i]!));
  sample.sort((a, b) => a - b);
  const noise = 1.4826 * (sample[sample.length >> 1] ?? 0) + .5;
  const window = (2 * REACH + 1) ** 2;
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
  const side = 2 * REACH + 1, lattice = new Lattice(opts.sigma);
  const win = new Float32Array(side * side), use = new Float32Array(side * side);
  const fits: Fit[] = [];
  const model = new Float32Array(w * h);
  const apply = (f: Fit, sign: number) => {
    const mx = axis(f.ox, f.s), my = axis(f.oy, f.s);
    for (let v = 0; v < side; v++) for (let u = 0; u < side; u++) {
      const x = f.x + u - REACH, y = f.y + v - REACH;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const j = y * w + x;
      model[j] = model[j]! + sign * f.a * mx[u]! * my[v]!;
    }
  };
  const fitAt = (px: number, py: number, judge: boolean) => {
    for (let v = 0; v < side; v++) for (let u = 0; u < side; u++) {
      const x = px + u - REACH, y = py + v - REACH, k = v * side + u;
      const inside = x >= 0 && y >= 0 && x < w && y < h;
      const j = y * w + x;
      use[k] = Number(inside && !sat[j]);
      win[k] = use[k] ? d[j]! - model[j]! : 0;
    }
    let f = fitSource(win, use, lattice);
    if (f && judge && f.explained < SHAPE && f.left > 4 * window * noise * noise) f = undefined;
    if (f) { f.x = px; f.y = py; }
    return f;
  };
  // Brightest first, each fitted to what earlier fits left; then every
  // source is fitted again with its neighbours' models in place.
  for (const i of peaks) {
    const f = fitAt(i % w, (i / w) | 0, false);
    if (f) { apply(f, 1); fits.push(f); }
  }
  for (const f of fits) {
    apply(f, -1);
    const g = fitAt(f.x, f.y, true);
    if (g) Object.assign(f, g);
    apply(f, f.a > 0 && g ? 1 : 0);
  }
  for (let j = 0; j < d.length; j++) {
    const r = d[j]! - model[j]!;
    // A saturated pixel is a lower bound: only light above the model counts.
    d[j] = sat[j] ? Math.max(r, 0) : r;
  }
  return {residual: d, sources: peaks.length};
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

export function spatialSpeckle(img: Rgba, opts: SpatialOptions): SpatialResult {
  const {residual, sources} = psfResidual(img, opts);
  return {...statistic(residual, img.width, img.height, opts.border ?? 1), sources, residual};
}

/** The frame's own PSF from its point sources: the median best-fit sigma of
 * bright, isolated, unsaturated peaks (for photographs, whose PSF is not
 * declared by a renderer). */
export function estimatePsfSigma(img: Rgba, count = 200) {
  const {width: w, height: h} = img;
  const lum = luminance(img), sat = saturation(img);
  const bg = medianBackground(lum, w, h);
  const d = new Float32Array(w * h);
  for (let i = 0; i < d.length; i++) d[i] = lum[i]! - bg[i]!;
  const peaks: number[] = [];
  for (let y = REACH; y < h - REACH; y++) for (let x = REACH; x < w - REACH; x++) {
    const i = y * w + x, v = d[i]!;
    if (v < 20) continue;
    let ok = true;
    for (let dy = -REACH; dy <= REACH && ok; dy++) for (let dx = -REACH; dx <= REACH; dx++) {
      const j = i + dy * w + dx;
      if (sat[j] || (j !== i && d[j]! >= v)) { ok = false; break; }
      // Isolated: no second peak above half height in the window.
      if (Math.max(Math.abs(dx), Math.abs(dy)) >= 2 && d[j]! > .5 * v) { ok = false; break; }
    }
    if (ok) peaks.push(i);
  }
  peaks.sort((a, b) => d[b]! - d[a]!);
  const sigmas: number[] = [];
  const side = 2 * REACH + 1;
  for (const i of peaks.slice(0, count)) {
    const px = i % w, py = (i / w) | 0;
    let best = -1, bs = 0;
    for (let s = .3; s <= 3.001; s += .05) for (const ox of OFFSETS) for (const oy of OFFSETS) {
      let dp = 0, pp = 0;
      for (let v = 0; v < side; v++) {
        const qy = pixelGaussian(v - REACH - oy, s);
        for (let u = 0; u < side; u++) {
          const p = pixelGaussian(u - REACH - ox, s) * qy;
          dp += d[(py + v - REACH) * w + px + u - REACH]! * p; pp += p * p;
        }
      }
      const gain = dp > 0 ? dp * dp / pp : 0;
      if (gain > best) { best = gain; bs = s; }
    }
    sigmas.push(bs);
  }
  sigmas.sort((a, b) => a - b);
  return {sigma: sigmas.length ? sigmas[sigmas.length >> 1]! : NaN, stars: sigmas.length};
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
