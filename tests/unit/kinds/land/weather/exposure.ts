import { linearToSrgbScalar, rec709Luma } from '../../../../../src/core/physics/light/srgb.twin';

export interface ExposeOptions {
  width?: number;
  height?: number;
  fov?: number;
  wb?: number;
  glare?: number;
  key?: number;
  sat?: number;
  stars?: number;
  transmission?: Float32Array;
}

const M_SRGB_XYZ = [[0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.0721750], [0.0193339, 0.1191920, 0.9503041]] as const;
const M_XYZ_SRGB = [[3.2404542, -1.5371385, -0.4985314], [-0.9692660, 1.8760108, 0.0415560], [0.0556434, -0.2040259, 1.0572252]] as const;
const BRAD = [[0.8951, 0.2664, -0.1614], [-0.7502, 1.7135, 0.0367], [0.0389, -0.0685, 1.0296]] as const;
const BRAD_INV = [[0.9869929, -0.1470543, 0.1599627], [0.4323053, 0.5183603, 0.0492912], [-0.0085287, 0.0400428, 0.9684867]] as const;

type Mat3 = readonly (readonly [number, number, number])[];

function mul3(a: Mat3, b: Mat3): [number, number, number][] {
  return [0, 1, 2].map(i => [0, 1, 2].map(j => a[i]![0] * b[0]![j]! + a[i]![1] * b[1]![j]! + a[i]![2] * b[2]![j]!) as [number, number, number]);
}

function mulVec(m: Mat3, v: readonly [number, number, number]): [number, number, number] {
  return [m[0]![0] * v[0] + m[0]![1] * v[1] + m[0]![2] * v[2],
    m[1]![0] * v[0] + m[1]![1] * v[1] + m[1]![2] * v[2],
    m[2]![0] * v[0] + m[2]![1] * v[1] + m[2]![2] * v[2]];
}

// source: planet-air/develop.py, daylight locus above 5000 K and Planckian below.
function planckian(T: number): [number, number, number] {
  let x: number, y: number;
  if (T >= 5000) {
    x = -4.6070e9 / (T * T * T) + 2.9678e6 / (T * T) + 0.09911e3 / T + 0.244063;
    y = -3 * x * x + 2.87 * x - 0.275;
  } else {
    x = -0.2661239e9 / (T * T * T) - 0.2343589e6 / (T * T) + 0.8776956e3 / T + 0.179910;
    y = -0.9549476 * x * x * x - 1.37418593 * x * x + 2.09137015 * x - 0.16748867;
  }
  return [x / y, 1, (1 - x - y) / y];
}

// source: planet-air/develop.py, Bradford chromatic adaptation to D65.
function balanceMatrix(T: number): [number, number, number][] {
  const a = mulVec(BRAD, planckian(T)), b = mulVec(BRAD, planckian(6504));
  const diag: Mat3 = [[b[0] / a[0], 0, 0], [0, b[1] / a[1], 0], [0, 0, b[2] / a[2]]];
  return mul3(M_XYZ_SRGB, mul3(BRAD_INV, mul3(diag, mul3(BRAD, M_SRGB_XYZ))));
}

function fft1d(re: Float64Array, im: Float64Array, inv: boolean) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i]!; re[i] = re[j]!; re[j] = tr;
      const ti = im[i]!; im[i] = im[j]!; im[j] = ti;
    }
  }
  const sign = inv ? 1 : -1;
  for (let len = 2; len <= n; len <<= 1) {
    const ang = sign * 2 * Math.PI / len, wr0 = Math.cos(ang), wi0 = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wr = 1, wi = 0;
      const half = len >> 1;
      for (let j = 0; j < half; j++) {
        const u = i + j, v = u + half;
        const vr = re[v]! * wr - im[v]! * wi, vi = re[v]! * wi + im[v]! * wr;
        re[v] = re[u]! - vr; im[v] = im[u]! - vi;
        re[u]! += vr; im[u]! += vi;
        const nr = wr * wr0 - wi * wi0;
        wi = wr * wi0 + wi * wr0;
        wr = nr;
      }
    }
  }
  if (inv) for (let i = 0; i < n; i++) { re[i]! /= n; im[i]! /= n; }
}

function fft2d(re: Float64Array, im: Float64Array, nx: number, ny: number, inv: boolean) {
  const rowR = new Float64Array(nx), rowI = new Float64Array(nx);
  for (let y = 0; y < ny; y++) {
    const o = y * nx;
    rowR.set(re.subarray(o, o + nx));
    rowI.set(im.subarray(o, o + nx));
    fft1d(rowR, rowI, inv);
    re.set(rowR, o);
    im.set(rowI, o);
  }
  const colR = new Float64Array(ny), colI = new Float64Array(ny);
  for (let x = 0; x < nx; x++) {
    for (let y = 0; y < ny; y++) { colR[y] = re[y * nx + x]!; colI[y] = im[y * nx + x]!; }
    fft1d(colR, colI, inv);
    for (let y = 0; y < ny; y++) { re[y * nx + x] = colR[y]!; im[y * nx + x] = colI[y]!; }
  }
}

// source: planet-air/develop.py, CIE glare PSF 10/t^3 + 5/t^2 per sr at 4% strength.
function spreadGlare(rgb: Float32Array, width: number, height: number, fovDeg: number, glare: number): Float32Array {
  const step = width >= 640 ? 2 : 1;
  const sw = Math.ceil(width / step), sh = Math.ceil(height / step);
  const pow2 = (n: number) => { let p = 1; while (p < n) p <<= 1; return p; };
  const nx = pow2(Math.ceil(sw * 1.5)), ny = pow2(Math.ceil(sh * 1.5));
  const px = (2 * Math.tan(fovDeg * Math.PI / 360) * 180 / Math.PI) / sw;
  const om = (px * Math.PI / 180) ** 2;
  const kr = new Float64Array(nx * ny), ki = new Float64Array(nx * ny);
  let sum = 0;
  for (let y = 0; y < ny; y++) {
    const dy = y > ny / 2 ? y - ny : y;
    for (let x = 0; x < nx; x++) {
      const dx = x > nx / 2 ? x - nx : x;
      if (dx === 0 && dy === 0) continue;
      const t = Math.hypot(dx, dy) * px;
      const a = Math.max(t, 0.5 * px);
      const v = (10 / (a * a * a + 0.02) + 5 / (a * a + 0.02)) * om * 0.04 * glare;
      kr[y * nx + x] = v;
      sum += v;
    }
  }
  const keep = Math.max(1 - sum, 0);
  fft2d(kr, ki, nx, ny, false);
  const halo = new Float32Array(sw * sh * 3);
  const fr = new Float64Array(nx * ny), fi = new Float64Array(nx * ny);
  for (let c = 0; c < 3; c++) {
    fr.fill(0); fi.fill(0);
    for (let sy = 0; sy < sh; sy++) for (let sx = 0; sx < sw; sx++) {
      let acc = 0, n = 0;
      for (let dy = 0; dy < step && sy * step + dy < height; dy++)
        for (let dx = 0; dx < step && sx * step + dx < width; dx++) {
          acc += rgb[3 * ((sy * step + dy) * width + sx * step + dx) + c]!;
          n++;
        }
      fr[sy * nx + sx] = acc / n;
    }
    fft2d(fr, fi, nx, ny, false);
    for (let i = 0; i < nx * ny; i++) {
      const rr = fr[i]! * kr[i]! - fi[i]! * ki[i]!;
      const ri = fr[i]! * ki[i]! + fi[i]! * kr[i]!;
      fr[i] = rr; fi[i] = ri;
    }
    fft2d(fr, fi, nx, ny, true);
    for (let sy = 0; sy < sh; sy++) for (let sx = 0; sx < sw; sx++) halo[3 * (sy * sw + sx) + c] = fr[sy * nx + sx]!;
  }
  const out = new Float32Array(rgb.length);
  for (let y = 0; y < height; y++) {
    const fy = (y + 0.5) / step - 0.5;
    const y0 = Math.max(0, Math.min(sh - 1, Math.floor(fy))), y1 = Math.min(sh - 1, y0 + 1), ty = Math.max(0, fy - y0);
    for (let x = 0; x < width; x++) {
      const fx = (x + 0.5) / step - 0.5;
      const x0 = Math.max(0, Math.min(sw - 1, Math.floor(fx))), x1 = Math.min(sw - 1, x0 + 1), tx = Math.max(0, fx - x0);
      const o = 3 * (y * width + x);
      for (let c = 0; c < 3; c++) {
        const a = halo[3 * (y0 * sw + x0) + c]! * (1 - tx) + halo[3 * (y0 * sw + x1) + c]! * tx;
        const b = halo[3 * (y1 * sw + x0) + c]! * (1 - tx) + halo[3 * (y1 * sw + x1) + c]! * tx;
        out[o + c] = rgb[o + c]! * keep + a * (1 - ty) + b * ty;
      }
    }
  }
  return out;
}

// source: planet-air/develop.py, naked-eye star counts and Planckian colours attenuated by ray transmission.
function addStars(rgb: Float32Array, tr: Float32Array, width: number, height: number, fovDeg: number, gain: number): Float32Array {
  const out = new Float32Array(rgb);
  const px = (2 * Math.tan(fovDeg * Math.PI / 360) * 180 / Math.PI) / width;
  const om = (px * Math.PI / 180) ** 2;
  const count = Math.min(250000, Math.round(width * height * px * px / 41253 * 10 ** (0.51 * 11.5 + 0.5)));
  let state = 0x9e3779b9;
  const rand = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let n = 0; n < count; n++) {
    const m = 11.5 + Math.log10(rand() + 1e-12) / 0.51;
    const lux = 10 ** (-0.4 * (m + 14.18)) * gain;
    const g = Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());
    const temp = 10 ** (3.80 + 0.13 * g);
    const col = [(temp / 6500) ** -0.9, 1, (temp / 6500) ** 1.1];
    const luma = rec709Luma(col);
    const x = rand() * (width - 1), y = rand() * (height - 1);
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
    const scale = lux / (om * luma);
    for (const [a, b, q] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]] as const) {
      const o = 3 * ((j + b) * width + (i + a));
      for (let c = 0; c < 3; c++) out[o + c]! += scale * q * col[c]! * Math.max(0, tr[o + c]!);
    }
  }
  return out;
}

// source: planet-air/develop.py, glare, log metering, Bradford white balance, soft gamut and three-layer film curve.
export function expose(rgb: Float32Array, ev: number, options: ExposeOptions = {}): Uint8Array {
  const { width, height, fov = 65, wb = 5500, glare = 1, key, sat = 1.18, stars = 0, transmission } = options;
  const metered = rgb;
  const lit = stars > 0 && transmission && width && height ? addStars(rgb, transmission, width, height, fov, stars) : rgb;
  let exposure = key ?? 0;
  if (!exposure) {
    const light = new Float32Array(metered.length / 3);
    const colour = [0, 0, 0];
    for (let i = 0; i < light.length; i++) {
      for (let c = 0; c < 3; c++) colour[c] = metered[3 * i + c]!;
      light[i] = Math.max(rec709Luma(colour), 1e-9);
    }
    light.sort();
    const high97 = light[Math.floor(0.97 * light.length)]!;
    const low = high97 * 0.001;
    const start = Math.max(0, light.findIndex(v => v > low));
    let sum = 0;
    for (let i = start; i < light.length; i++) sum += Math.log(Math.min(light[i]!, high97));
    exposure = 0.42 / Math.exp(sum / Math.max(1, light.length - start));
  }
  exposure *= 2 ** ev;
  const source = width && height && glare > 0 ? spreadGlare(lit, width, height, fov, glare) : lit;
  const wbMat = balanceMatrix(wb);
  const out = new Uint8Array(rgb.length);
  const layers = [[0.93, 0.05, 0.02], [0.025, 0.95, 0.025], [0.02, 0.05, 0.93]];
  const colour: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < rgb.length; i += 3) {
    const r = source[i]!, g0 = source[i + 1]!, b = source[i + 2]!;
    for (let c = 0; c < 3; c++)
      colour[c] = (wbMat[c]![0] * r + wbMat[c]![1] * g0 + wbMat[c]![2] * b) * exposure;
    const lum = rec709Luma(colour);
    const least = Math.min(colour[0], colour[1], colour[2]);
    const k = lum > 0 ? 1 - least / Math.max(lum, 1e-30) : 0;
    const f = k > 0.8 ? 0.8 + 0.2 * (1 - Math.exp(-(k - 0.8) / 0.2)) : k;
    const gamutScale = k > 1e-6 ? f / k : 1;
    for (let c = 0; c < 3; c++) colour[c] = lum + (colour[c]! - lum) * gamutScale;
    const grey = rec709Luma(colour);
    for (let c = 0; c < 3; c++) colour[c] = Math.max(0, grey + (colour[c]! - grey) * sat);
    const peak = Math.max(colour[0], colour[1], colour[2]), weight = 0.5 * Math.max(peak - 0.8, 0) / (peak + 0.8);
    const leak = weight * (peak + rec709Luma(colour)) / 2;
    for (let c = 0; c < 3; c++) {
      const value = Math.max(0, layers[c]!.reduce((s, w, j) => s + w * colour[j]!, 0) * (1 - weight) + leak);
      out[i + c] = Math.round(255 * linearToSrgbScalar(1 - Math.exp(-1.05 * value ** 1.3)));
    }
  }
  return out;
}
