import { fft2dInPlace, realTransfer } from '../camera/camera-optics';
import { commonSupport, type Kernel } from '../camera/observe/psf';

/**
 * Multi-resolution anti-aliased cubic B-spline pyramid PSF decomposition for wide kernels.
 * Keeps all GPU buffers strictly within WebGPU default limits (<= 128 MiB per binding).
 */
export interface PyramidTransfer {
  fullRadius: number;
  hfRadius: number;
  levels: number; // 1..5 (1x, 1/2x, 1/4x, 1/8x, optional 1/16x for R > 1250)
  rcCoarsest: number;
  useStockhamCoarsest: boolean;
  /** Core radii for conv64Rgb at each active level [1x, 1/2x, 1/4x, 1/8x]. */
  coreRadii: number[];
  /** Packed 64x64 OTFs (3 * 33 * 64 * 2 floats) per conv64Rgb level. */
  otfs64: Float32Array<ArrayBuffer>[];
  /** Size N of the coarsest level's Stockham FFT: 512 or 1024. */
  stockhamN: number;
  /** Optional N x N Stockham OTF (3 * (N/2 + 1) * N * 2 floats) for coarsest level when rcCoarsest > 20. */
  stockhamOtf?: Float32Array<ArrayBuffer>;
  /** Exact inside-frame mass table for K_AA (3 * (2*sumsRadius + 2)^2 floats). */
  sumsAA: Float32Array<ArrayBuffer>;
  /** Exact inside-frame mass table for untrimmed K (3 * (2*sumsRadius + 2)^2 floats). */
  sumsExact: Float32Array<ArrayBuffer>;
  /** Pixels per cell beyond SUMS_CORE: 1 for R <= 1150, then 2, 4 or 8 so the tables stay well below 128 MiB. */
  sumsStride: number;
  /** Cells each side of the central one: SUMS_CORE + ceil((R - SUMS_CORE) / sumsStride). */
  sumsRadius: number;
  /** Full interior mass of K_AA per band (used for fast interior bypass in shader). */
  interiorMassAA: [number, number, number];
  /** Tightly packed interleaved RGB exact kernel (3 * (2*hfRadius + 1)^2 floats, 12 B/texel). */
  exactKernel: Float32Array<ArrayBuffer>;
  /** Monotone Chebyshev radial envelope max_c max_{r'>=r} K_c (length hfRadius + 2). */
  envK: Float32Array<ArrayBuffer>;
  /** Minimum active radius capturing >= 99.8% encircled energy in all bands. */
  rEe998: number;
  bytes: number;
}

const MAX_HF_RADIUS = 1600; // 3 * (2*1600+1)^2 * 4 = 122.96 MB < 128 MiB default WebGPU limit
const MAX_FULL_SUMS_RADIUS = 1150; // 3 * (2*1150+2)^2 * 4 = 63.6 MB < 128 MiB
/** Coarser tables keep whole pixels this far from the kernel's centre (SUMS_CORE in the shaders). */
export const SUMS_CORE = 64;
/** The coarsest level's FFT: 512 leaves too few new samples a tile for the kernels of a 4K frame. */
const stockhamSize = (rc: number) => (rc > 128 ? 1024 : 512);

/** Pixels per cell of the mass tables' wings: the table stays under 75 MB at any radius up to 8K. */
export function sumsStrideFor(R: number): number {
  let s = 1;
  while (s === 1 ? R > MAX_FULL_SUMS_RADIUS : s < 8 && SUMS_CORE + Math.ceil((R - SUMS_CORE) / s) > 1250) s *= 2;
  return s;
}

function conv1dVec(a: Float64Array, b: Float64Array): Float64Array {
  const out = new Float64Array(a.length + b.length - 1);
  for (let i = 0; i < a.length; i++)
    for (let j = 0; j < b.length; j++) out[i + j]! += a[i]! * b[j]!;
  return out;
}

function makeAaFilter1d(d: number): Float64Array {
  const h2 = Float64Array.of(1 / 16, 4 / 16, 6 / 16, 4 / 16, 1 / 16);
  let cur: Float64Array = h2;
  for (let step = 2; step <= d / 2; step *= 2) {
    const up = new Float64Array((h2.length - 1) * step + 1);
    for (let i = 0; i < h2.length; i++) up[i * step] = h2[i]!;
    cur = conv1dVec(cur, up);
  }
  return cur;
}

function convolve1dH(src: Float64Array, dst: Float64Array, W: number, H: number, k: Float64Array) {
  const r = (k.length - 1) >> 1;
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      let s = 0;
      const d0 = x < r ? -x : -r;
      const d1 = x + r >= W ? W - 1 - x : r;
      for (let d = d0; d <= d1; d++) s += src[row + x + d]! * k[r - d]!;
      dst[row + x] = s;
    }
  }
}

function convolve1dV(src: Float64Array, dst: Float64Array, W: number, H: number, k: Float64Array) {
  const r = (k.length - 1) >> 1;
  for (let y = 0; y < H; y++) {
    const d0 = y < r ? -y : -r;
    const d1 = y + r >= H ? H - 1 - y : r;
    const outRow = y * W;
    for (let x = 0; x < W; x++) dst[outRow + x] = 0;
    for (let d = d0; d <= d1; d++) {
      const w = k[r - d]!;
      const inRow = (y + d) * W;
      for (let x = 0; x < W; x++) dst[outRow + x]! += src[inRow + x]! * w;
    }
  }
}

function addCentered(
  dst: Float64Array,
  rDst: number,
  src: Float64Array,
  rSrc: number,
  sign = 1,
) {
  const sDst = 2 * rDst + 1;
  const sSrc = 2 * rSrc + 1;
  const lim = Math.min(rDst, rSrc);
  for (let y = -lim; y <= lim; y++) {
    const dRow = (y + rDst) * sDst + rDst;
    const sRow = (y + rSrc) * sSrc + rSrc;
    for (let x = -lim; x <= lim; x++) {
      dst[dRow + x]! += sign * src[sRow + x]!;
    }
  }
}

function cropCentered(src: Float64Array, rSrc: number, rDst: number): Float64Array {
  const out = new Float64Array((2 * rDst + 1) * (2 * rDst + 1));
  addCentered(out, rDst, src, rSrc, 1);
  return out;
}

/**
 * Fit one dyadic coarse level `d` (2, 4, 8, or 16) via regularized FISTA so that
 * `P_d (Kd * R_d)` matches the smooth outer region beyond `rInner`, leaving the residual inside
 * `[-rInner, rInner]^2` for finer levels.
 *
 * The coarsest level uses `nonNegative = true` so the far-field halo stays non-negative everywhere.
 * Intermediate band-pass levels (`d < d_coarsest`) use unconstrained `Kd` (`nonNegative = false`)
 * so they can represent the signed difference between sharp diffraction spikes and the coarser
 * level's smoother approximation without inflating total flux in `16 < r <= 64`.
 */
function splitOneLevel(
  K: Float64Array,
  R: number,
  rInner: number,
  d: number,
  nonNegative: boolean,
  iters = 140,
  reg = 0.015,
): { Kd: Float64Array; rc: number; keFull: Float64Array; rKe: number } {
  const side = 2 * R + 1;
  const h1d = makeAaFilter1d(d);
  const g1d = conv1dVec(h1d, h1d);
  const q1d = conv1dVec(g1d, g1d);
  const rg = (g1d.length - 1) >> 1;
  const rq = (q1d.length - 1) >> 1;
  const maxM = Math.floor(rq / d);
  const qc = new Float64Array(2 * maxM + 1);
  for (let m = -maxM; m <= maxM; m++) qc[m + maxM] = q1d[rq + m * d]!;
  let sumAbsQc = 0;
  for (let i = 0; i < qc.length; i++) sumAbsQc += Math.abs(qc[i]!);
  const L = sumAbsQc * sumAbsQc + (reg * 16) / (d ** 4);
  const lr = 0.95 / L;

  // Keep coarsest level within `floor(R / d)` so its `g1d` tail stays inside `[-R, R]` with
  // negligible boundary spill; intermediate levels stay within `rc <= 20` for 64x64 FFT tiles.
  const rc = nonNegative ? Math.max(1, Math.floor(R / d)) : Math.min(20, Math.floor(R / d) + 2);
  const rKe = rc * d + rg;
  const kSide = 2 * rKe + 1;
  const tPad = new Float64Array(kSide * kSide);
  const rHi = Math.max(d, rInner - d);
  const rLo = Math.max(0, rHi - 3 * d);
  const span = Math.max(1, rHi - rLo);
  for (let y = -R; y <= R; y++) {
    const tRow = (y + rKe) * kSide + rKe;
    const kRow = (y + R) * side + R;
    for (let x = -R; x <= R; x++) {
      if (Math.abs(x) >= rHi || Math.abs(y) >= rHi) {
        tPad[tRow + x] = K[kRow + x]!;
        continue;
      }
      const rr = Math.hypot(x, y);
      if (rr <= rLo) continue;
      const u = rr >= rHi ? 1 : (rr - rLo) / span;
      const w = u >= 1 ? 1 : u * u * u * (10 + u * (-15 + 6 * u));
      tPad[tRow + x] = w * K[kRow + x]!;
    }
  }
  // Only every d-th column is read: filter those alone.
  const cSide = 2 * rc + 1;
  const tmpP = new Float64Array(cSide * kSide);
  for (let y = 0; y < kSide; y++)
    for (let cx = 0; cx < cSide; cx++) {
      const px = (cx - rc) * d + rKe;
      let sum = 0;
      for (let dd = Math.max(-rg, -px); dd <= Math.min(rg, kSide - 1 - px); dd++)
        sum += tPad[y * kSide + px + dd]! * g1d[rg - dd]!;
      tmpP[y * cSide + cx] = sum;
    }

  const bc = new Float64Array(cSide * cSide);
  for (let cy = -rc; cy <= rc; cy++) {
    const py = cy * d + rKe;
    const d0 = py < rg ? -py : -rg;
    const d1 = py + rg >= kSide ? kSide - 1 - py : rg;
    const bRow = (cy + rc) * cSide + rc;
    for (let dd = d0; dd <= d1; dd++) {
      const w = g1d[rg - dd]!;
      const sRow = (py + dd) * cSide + rc;
      for (let cx = -rc; cx <= rc; cx++) bc[bRow + cx]! += tmpP[sRow + cx]! * w;
    }
  }

  const N2 = cSide * cSide;
  const Kd = new Float64Array(N2);
  const yk = new Float64Array(N2);
  for (let i = 0; i < N2; i++) {
    const v = nonNegative ? Math.max(0, bc[i]! * d * d) : bc[i]! * d * d;
    Kd[i] = v;
    yk[i] = v;
  }
  const tmp1 = new Float64Array(N2);
  const ay = new Float64Array(N2);
  const lap = new Float64Array(N2);
  let tk = 1;
  const regScale = reg / (d ** 4);

  for (let it = 0; it < iters; it++) {
    convolve1dH(yk, tmp1, cSide, cSide, qc);
    convolve1dV(tmp1, ay, cSide, cSide, qc);
    for (let y = 0; y < cSide; y++) {
      const r0 = y * cSide;
      const hasUp = y > 0;
      const hasDn = y + 1 < cSide;
      for (let x = 0; x < cSide; x++) {
        const i = r0 + x;
        let l = 4 * yk[i]!;
        if (x > 0) l -= yk[i - 1]!;
        if (x + 1 < cSide) l -= yk[i + 1]!;
        if (hasUp) l -= yk[i - cSide]!;
        if (hasDn) l -= yk[i + cSide]!;
        lap[i] = l;
      }
    }
    const tkNext = 0.5 * (1 + Math.sqrt(1 + 4 * tk * tk));
    const beta = (tk - 1) / tkNext;
    for (let y = 0; y < cSide; y++) {
      const r0 = y * cSide;
      const hasUp = y > 0;
      const hasDn = y + 1 < cSide;
      for (let x = 0; x < cSide; x++) {
        const i = r0 + x;
        let l2 = 4 * lap[i]!;
        if (x > 0) l2 -= lap[i - 1]!;
        if (x + 1 < cSide) l2 -= lap[i + 1]!;
        if (hasUp) l2 -= lap[i - cSide]!;
        if (hasDn) l2 -= lap[i + cSide]!;
        const raw = yk[i]! - lr * ((ay[i]! - bc[i]!) + regScale * l2);
        const next = nonNegative ? Math.max(0, raw) : raw;
        const prev = Kd[i]!;
        Kd[i] = next;
        yk[i] = next + beta * (next - prev);
      }
    }
    tk = tkNext;
  }

  // Exact full-support reconstruction of effective native-grid kernel Ke = g1d * upsample_d(f32(Kd))
  // on [-rKe, rKe]^2 (zero cropping of g1d tails!).
  const sparseH = new Float64Array(cSide * kSide);
  for (let cy = 0; cy < cSide; cy++) {
    const outRow = cy * kSide;
    const cRow = cy * cSide;
    for (let cx = 0; cx < cSide; cx++) {
      const v = Math.fround(Kd[cRow + cx]!);
      if (v === 0) continue;
      const px = (cx - rc) * d + rKe;
      for (let dd = -rg; dd <= rg; dd++) sparseH[outRow + px + dd]! += v * g1d[rg + dd]!;
    }
  }
  const keFull = new Float64Array(kSide * kSide);
  for (let cy = 0; cy < cSide; cy++) {
    const py = (cy - rc) * d + rKe;
    const inRow = cy * kSide;
    for (let dd = -rg; dd <= rg; dd++) {
      const w = g1d[rg + dd]!;
      const outRow = (py + dd) * kSide;
      for (let x = 0; x < kSide; x++) keFull[outRow + x]! += sparseH[inRow + x]! * w;
    }
  }

  if (nonNegative) {
    // For the non-negative coarsest level, match outer-region flux (beyond rInner) so far wings
    // have zero systematic bias.
    let targetOutSum = 0;
    let keOutSum = 0;
    for (let y = -R; y <= R; y++) {
      const kRow = (y + R) * side + R;
      const eRow = (y + rKe) * kSide + rKe;
      for (let x = -R; x <= R; x++) {
        if (Math.abs(x) <= rInner && Math.abs(y) <= rInner) continue;
        targetOutSum += K[kRow + x]!;
        keOutSum += keFull[eRow + x]!;
      }
    }
    const levelScale = keOutSum > 1e-15 && targetOutSum > 0
      ? Math.min(1.05, Math.max(0.95, targetOutSum / keOutSum))
      : 1;
    if (levelScale !== 1) {
      for (let i = 0; i < Kd.length; i++) Kd[i]! *= levelScale;
      for (let i = 0; i < keFull.length; i++) keFull[i]! *= levelScale;
    }
  }

  return { Kd, rc, keFull, rKe };
}

/**
 * Pack 3 bands of a centered spatial kernel (radius <= 20) into the 3 x 33 x 64 complex OTF
 * layout expected by `conv64Rgb` (`otf64[band * 2112 + kx * 64 + ky]`).
 */
function packOtf64(bands: Float64Array[], r: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(3 * 33 * 64 * 2);
  const side = 2 * r + 1;
  const re = new Float64Array(64 * 64);
  const im = new Float64Array(64 * 64);
  for (let c = 0; c < 3; c++) {
    re.fill(0);
    im.fill(0);
    const k = bands[c]!;
    for (let dy = -r; dy <= r; dy++) {
      const ky = (dy + 64) & 63;
      const kRow = (dy + r) * side;
      for (let dx = -r; dx <= r; dx++) {
        re[ky * 64 + ((dx + 64) & 63)] = Math.fround(k[kRow + dx + r]!);
      }
    }
    fft2dInPlace(re, im, 64);
    const base = c * 33 * 64;
    for (let kx = 0; kx <= 32; kx++) {
      for (let ky = 0; ky < 64; ky++) {
        const dst = (base + kx * 64 + ky) * 2;
        out[dst] = re[ky * 64 + kx]!;
        out[dst + 1] = im[ky * 64 + kx]!;
      }
    }
  }
  return out;
}

/**
 * Pack 3 bands of a coarse kernel (rc < 256) into the 3 x 257 x 512 Stockham OTF layout
 * expected by `engine/camera/shaders/telescope.wgsl` (`rows3` / `columns` / `finish3` at N = 512).
 */
function packStockham(bands: Float64Array[], rc: number, n: number): Float32Array<ArrayBuffer> {
  const area = (n / 2 + 1) * n * 2;
  const out = new Float32Array(3 * area);
  const side = 2 * rc + 1;
  const re = new Float64Array(n * n);
  for (let c = 0; c < 3; c++) {
    re.fill(0);
    const k = bands[c]!;
    for (let dy = -rc; dy <= rc; dy++) {
      const ky = (dy + n) % n;
      const kRow = (dy + rc) * side;
      for (let dx = -rc; dx <= rc; dx++) {
        re[ky * n + ((dx + n) % n)] = Math.fround(k[kRow + dx + rc]!);
      }
    }
    out.set(realTransfer(re, n), c * area);
  }
  return out;
}

/**
 * Build a 3-band 2D summed-area table. With `stride` > 1 each axis keeps whole
 * pixels within SUMS_CORE of the centre, where one kernel column holds up to a
 * quarter of the light, and bins the wings. The shaders' massNode is the inverse.
 */
export function buildSumsTable(bands: Float64Array[], R: number, stride: number): {
  sums: Float32Array<ArrayBuffer>;
  sumsRadius: number;
  interiorMass: [number, number, number];
} {
  const side = 2 * R + 1;
  const sumsRadius = stride === 1 ? R : SUMS_CORE + Math.ceil((R - SUMS_CORE) / stride);
  const cell = (o: number) => stride === 1 ? o + R
    : o < -SUMS_CORE ? sumsRadius - SUMS_CORE - 1 - Math.floor((-SUMS_CORE - 1 - o) / stride)
    : o > SUMS_CORE ? sumsRadius + SUMS_CORE + 1 + Math.floor((o - SUMS_CORE - 1) / stride)
    : o + sumsRadius;
  const sSide = 2 * sumsRadius + 1;
  const ps = sSide + 1;
  const sums = new Float32Array(3 * ps * ps);
  const interiorMass: [number, number, number] = [1, 1, 1];

  for (let c = 0; c < 3; c++) {
    const k = bands[c]!;
    const grid = stride === 1 ? k : new Float64Array(sSide * sSide);
    if (stride > 1) {
      for (let y = -R; y <= R; y++) {
        const cy = cell(y);
        const kRow = (y + R) * side;
        for (let x = -R; x <= R; x++) {
          grid[cy * sSide + cell(x)]! += k[kRow + x + R]!;
        }
      }
    }
    const base = c * ps * ps;
    const acc = new Float64Array(ps * ps);
    for (let y = 0; y < sSide; y++) {
      let row = 0;
      for (let x = 0; x < sSide; x++) {
        row += grid[y * sSide + x]!;
        const v = acc[y * ps + (x + 1)]! + row;
        acc[(y + 1) * ps + (x + 1)] = v;
        sums[base + (y + 1) * ps + (x + 1)] = v;
      }
    }
    interiorMass[c] = acc[sSide * ps + sSide]!;
  }
  return { sums, sumsRadius, interiorMass };
}

/** Build a complete Stage B/C/D fitted multi-resolution pyramid transfer from 3 exact untrimmed RGB kernels. */
export function buildPyramidTransfer(kernels: Kernel[]): PyramidTransfer {
  if (kernels.length !== 3) throw new Error(`Expected 3 RGB kernels, got ${kernels.length}`);
  kernels = commonSupport(kernels);
  const R = kernels[0]!.radius;
  const side = 2 * R + 1;
  const levels = R <= 16 ? 1 : R <= 36 ? 2 : R <= 72 ? 3 : R <= 1250 ? 4 : 5;

  const k0Bands: Float64Array[] = [];
  const k2Bands: Float64Array[] = [];
  const k4Bands: Float64Array[] = [];
  const k8Bands: Float64Array[] = [];
  const k16Bands: Float64Array[] = [];
  const kaaBands: Float64Array[] = [];
  const exactBands = kernels.map((k) => k.flux);

  let rc2 = 16;
  let rc4 = 16;
  let rc8 = 16;
  let rc16 = 16;

  // Deduplicate identical bands (e.g. greyscale or shared kernels) to avoid redundant FISTA work
  type FitResult = {
    k0: Float64Array;
    k2?: Float64Array;
    k4?: Float64Array;
    k8?: Float64Array;
    k16?: Float64Array;
    kaa: Float64Array;
    rc2: number;
    rc4: number;
    rc8: number;
    rc16: number;
  };
  const cache = new Map<Kernel, FitResult>();

  for (let c = 0; c < 3; c++) {
    const k = kernels[c]!;
    let fit = cache.get(k);
    if (!fit) {
      if (levels === 1) {
        const k0 = new Float64Array(33 * 33);
        addCentered(k0, 16, k.flux, R, 1);
        fit = { k0, kaa: k.flux.slice(), rc2: 16, rc4: 16, rc8: 16, rc16: 16 };
      } else {
        // Multi-level decomposition: fit coarsest -> finest, always subtracting FULL uncropped
        // `keFull` so intermediate band-pass levels cancel coarser smear cleanly with zero spill!
        const remFull = k.flux.slice();
        const kaa = new Float64Array(side * side);
        let k16: Float64Array | undefined;
        let k8: Float64Array | undefined;
        let k4: Float64Array | undefined;
        let k2: Float64Array | undefined;
        let lrc16 = 16;
        let lrc8 = 16;
        let lrc4 = 16;
        let lrc2 = 16;

        if (levels === 5) {
          const s16 = splitOneLevel(remFull, R, 128, 16, true);
          k16 = s16.Kd;
          lrc16 = s16.rc;
          addCentered(kaa, R, s16.keFull, s16.rKe, 1);
          addCentered(remFull, R, s16.keFull, s16.rKe, -1);
        }
        if (levels >= 4) {
          const rIn8 = levels === 5 ? Math.min(R, 128) : R;
          const src8 = rIn8 === R ? remFull : cropCentered(remFull, R, rIn8);
          const s8 = splitOneLevel(src8, rIn8, 64, 8, levels === 4);
          k8 = s8.Kd;
          lrc8 = s8.rc;
          addCentered(kaa, R, s8.keFull, s8.rKe, 1);
          addCentered(remFull, R, s8.keFull, s8.rKe, -1);
        }
        if (levels >= 3) {
          const rIn4 = levels >= 4 ? Math.min(R, 64) : R;
          const src4 = rIn4 === R ? remFull : cropCentered(remFull, R, rIn4);
          const s4 = splitOneLevel(src4, rIn4, 32, 4, levels === 3);
          k4 = s4.Kd;
          lrc4 = s4.rc;
          addCentered(kaa, R, s4.keFull, s4.rKe, 1);
          addCentered(remFull, R, s4.keFull, s4.rKe, -1);
        }
        {
          const rIn2 = levels >= 3 ? Math.min(R, 32) : R;
          const src2 = rIn2 === R ? remFull : cropCentered(remFull, R, rIn2);
          const s2 = splitOneLevel(src2, rIn2, 16, 2, levels === 2);
          k2 = s2.Kd;
          lrc2 = s2.rc;
          addCentered(kaa, R, s2.keFull, s2.rKe, 1);
          addCentered(remFull, R, s2.keFull, s2.rKe, -1);
        }
        const k0 = cropCentered(remFull, R, 16);
        for (let i = 0; i < k0.length; i++) k0[i] = Math.fround(k0[i]!);
        addCentered(kaa, R, k0, 16, 1);
        // Exact conservation: match total kernel mass (f32 rounding residual is ~1e-6).
        let sK = 0;
        let sA = 0;
        for (let i = 0; i < k.flux.length; i++) {
          sK += k.flux[i]!;
          sA += kaa[i]!;
        }
        const diff = sK - sA;
        k0[16 * 33 + 16]! += diff;
        kaa[R * side + R]! += diff;
        fit = { k0, k2, k4, k8, k16, kaa, rc2: lrc2, rc4: lrc4, rc8: lrc8, rc16: lrc16 };
      }
      cache.set(k, fit);
    }
    k0Bands.push(fit.k0);
    if (fit.k2) { k2Bands.push(fit.k2); rc2 = fit.rc2; }
    if (fit.k4) { k4Bands.push(fit.k4); rc4 = fit.rc4; }
    if (fit.k8) { k8Bands.push(fit.k8); rc8 = fit.rc8; }
    if (fit.k16) { k16Bands.push(fit.k16); rc16 = fit.rc16; }
    kaaBands.push(fit.kaa);
  }

  const rcCoarsest = levels === 5 ? rc16 : levels === 4 ? rc8 : levels === 3 ? rc4 : levels === 2 ? rc2 : 16;
  const useStockhamCoarsest = (levels === 4 && rc8 > 20) || (levels === 5 && rc16 > 20);

  const otfs64: Float32Array<ArrayBuffer>[] = [packOtf64(k0Bands, 16)];
  const coreRadii: number[] = [16];
  if (levels >= 2) { otfs64.push(packOtf64(k2Bands, rc2)); coreRadii.push(Math.max(16, rc2)); }
  if (levels >= 3) { otfs64.push(packOtf64(k4Bands, rc4)); coreRadii.push(Math.max(16, rc4)); }
  if (levels === 4 && !useStockhamCoarsest) {
    otfs64.push(packOtf64(k8Bands, rc8));
    coreRadii.push(Math.max(16, rc8));
  } else if (levels === 5) {
    otfs64.push(packOtf64(k8Bands, rc8));
    coreRadii.push(Math.max(16, rc8));
    if (!useStockhamCoarsest) {
      otfs64.push(packOtf64(k16Bands, rc16));
      coreRadii.push(Math.max(16, rc16));
    }
  }
  const stockhamN = stockhamSize(rcCoarsest);
  const stockhamOtf = useStockhamCoarsest
    ? packStockham(levels === 5 ? k16Bands : k8Bands, rcCoarsest, stockhamN)
    : undefined;

  const sumsStride = sumsStrideFor(R);
  const aaSums = buildSumsTable(kaaBands, R, sumsStride);
  const exSums = buildSumsTable(exactBands, R, sumsStride);

  // Pack tightly interleaved RGB exactKernel (12 B/texel) up to hfRadius <= 1600
  const hfRadius = Math.min(R, MAX_HF_RADIUS);
  const kSide = 2 * hfRadius + 1;
  const exactKernel = new Float32Array(3 * kSide * kSide);
  const envK = new Float32Array(hfRadius + 2);
  let rEe998 = 24;
  for (let c = 0; c < 3; c++) {
    const f = exactBands[c]!;
    const ringSum = new Float64Array(hfRadius + 1);
    for (let dy = -hfRadius; dy <= hfRadius; dy++) {
      const fRow = (dy + R) * side + R;
      const eRow = (dy + hfRadius) * kSide + hfRadius;
      for (let dx = -hfRadius; dx <= hfRadius; dx++) {
        const v = f[fRow + dx]!;
        exactKernel[3 * (eRow + dx) + c] = v;
        const br = Math.max(Math.abs(dx), Math.abs(dy));
        if (v > envK[br]!) envK[br] = v;
        ringSum[br]! += v;
      }
    }
    let acc = 0;
    for (let r = 0; r <= hfRadius; r++) {
      acc += ringSum[r]!;
      if (acc < 0.998) rEe998 = Math.max(rEe998, r + 1);
    }
  }
  for (let r = hfRadius; r >= 0; r--) envK[r] = Math.max(envK[r]!, envK[r + 1]!);
  rEe998 = Math.min(hfRadius, Math.max(24, rEe998));

  const bytes =
    otfs64.reduce((s, a) => s + a.byteLength, 0) +
    (stockhamOtf?.byteLength ?? 0) +
    aaSums.sums.byteLength +
    exSums.sums.byteLength +
    exactKernel.byteLength +
    envK.byteLength;

  return {
    fullRadius: R,
    hfRadius,
    levels,
    rcCoarsest,
    useStockhamCoarsest,
    coreRadii,
    otfs64,
    stockhamN,
    stockhamOtf,
    sumsAA: aaSums.sums,
    sumsExact: exSums.sums,
    sumsStride,
    sumsRadius: aaSums.sumsRadius,
    interiorMassAA: aaSums.interiorMass,
    exactKernel,
    envK,
    rEe998,
    bytes,
  };
}

/** Collect all ArrayBuffers owned by a PyramidTransfer for zero-copy Worker postMessage transfer. */
export function pyramidTransferBuffers(p: PyramidTransfer): ArrayBuffer[] {
  const bufs: ArrayBuffer[] = [
    ...p.otfs64.map((a) => a.buffer),
    p.sumsAA.buffer,
    p.sumsExact.buffer,
    p.exactKernel.buffer,
    p.envK.buffer,
  ];
  if (p.stockhamOtf) bufs.push(p.stockhamOtf.buffer);
  return bufs;
}
