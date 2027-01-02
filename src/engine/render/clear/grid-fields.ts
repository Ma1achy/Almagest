import { clamp, type Vector3 } from '../../../core/math/vec';
import { smoothstep01 } from '../../../core/math/smooth';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { latticeWater } from '../../../core/random/lattice.twin';
import { clearNoise2 } from './field';
import { inverseFft2 } from './inverse-fft';

// source: Wiberg & Harris 1994 orbital wave swing and ripple wavelength/height; underwater/planet-ocean/src/dive/floor.rs.
export function orbitalSwingAtBed(
  significantHeightM: number,
  periodS: number,
  depthM: number,
  gravityMS2 = 9.81,
): readonly [number, number] {
  if (!(significantHeightM > 0)) return [0, 0];
  const omega = (2 * Math.PI) / Math.max(0.1, periodS);
  let k = (omega * omega) / gravityMS2;
  for (let it = 0; it < 40; it++) {
    k = 0.5 * (k + (omega * omega) / (gravityMS2 * Math.max(1e-4, Math.tanh(k * depthM))));
  }
  const d0 = significantHeightM / Math.sinh(Math.min(40, k * depthM));
  return [0.5 * d0 * omega, d0];
}

export function sandRippleDimensionsM(
  orbitalSpeedMS: number,
  orbitalDiameterM: number,
  grainDiameterMm: number,
  gravityMS2 = 9.81,
): readonly [number, number] | undefined {
  const d = grainDiameterMm * 1e-3;
  const amp = 0.5 * orbitalDiameterM;
  if (!(amp > 0)) return;
  const f = Math.min(0.3, Math.exp(5.213 * Math.pow(Math.min(0.5, (2.5 * d) / amp), 0.194) - 5.977));
  const shields = (0.5 * f * orbitalSpeedMS * orbitalSpeedMS) / (1.65 * gravityMS2 * d);
  if (shields < 0.045 || shields >= 0.8) return;
  const anorbital = 535 * d;
  const orbital = 0.62 * orbitalDiameterM;
  const steep = (lam: number) => {
    const r = orbitalDiameterM / (0.17 * lam);
    if (r < 10) return 0.17;
    const l = Math.log(r);
    return Math.exp(-0.095 * l * l + 0.442 * l - 2.28);
  };
  const rTest = orbitalDiameterM / (0.17 * Math.min(orbital, anorbital));
  let lam: number;
  if (rTest < 20 || orbital < anorbital) lam = orbital;
  else if (orbitalDiameterM / (steep(anorbital) * anorbital) > 100) lam = anorbital;
  else {
    const q = clamp(
      (Math.log(orbitalDiameterM / (steep(anorbital) * anorbital)) - Math.log(100)) / (Math.log(20) - Math.log(100)),
      0,
      1,
    );
    lam = Math.exp((Math.log(orbital) - Math.log(anorbital)) * q + Math.log(anorbital));
  }
  return [lam, steep(lam) * lam];
}

// source: Tricard et al. 2019 narrow-band phasor ripple field; underwater/planet-ocean/src/dive/floor.rs Lines.
export class PhasorRippleTile {
  readonly size: number;
  readonly waves: number;
  readonly real: Float32Array;
  readonly imag: Float32Array;

  constructor(seed: number, size = 256, waves = 24) {
    this.size = size;
    this.waves = waves;
    this.real = new Float32Array(size * size);
    this.imag = new Float32Array(size * size);
    for (let j = 0; j < size; j++) {
      const ky = j < size / 2 ? j : j - size;
      for (let i = 1; i < size / 2; i++) {
        const kx = i;
        const k = Math.hypot(kx, ky);
        const t = Math.atan2(ky, kx);
        const env = Math.exp(-0.5 * (((k / waves - 1) / 0.085) ** 2) - 0.5 * ((t / 0.13) ** 2));
        if (env < 1e-5) continue;
        const u1 = Math.max(1e-7, ((latticeWater(i, j, 11, seed + 91) >>> 0) + 0.5) / 4294967296);
        const u2 = ((latticeWater(i, j, 23, seed + 91) >>> 0) + 0.5) / 4294967296;
        const mag = Math.sqrt(-2 * Math.log(u1)) * env;
        const ang = 2 * Math.PI * u2;
        this.real[j * size + i] = mag * Math.cos(ang);
        this.imag[j * size + i] = mag * Math.sin(ang);
      }
    }
    inverseFft2(this.real, this.imag, size);
    let m2 = 0;
    for (let i = 0; i < size * size; i++) m2 += this.real[i]! * this.real[i]! + this.imag[i]! * this.imag[i]!;
    const invRms = 1 / Math.max(1e-6, Math.sqrt(m2 / (size * size)));
    for (let i = 0; i < size * size; i++) {
      this.real[i]! *= invRms;
      this.imag[i]! *= invRms;
    }
  }

  read(uRipples: number, vRipples: number): number {
    const k = this.size / this.waves;
    const px = uRipples * k;
    const py = vRipples * k;
    const ix = Math.floor(px);
    const iy = Math.floor(py);
    const fx = px - ix;
    const fy = py - iy;
    const m = this.size - 1;
    const i0 = ix & m;
    const i1 = (ix + 1) & m;
    const j0 = (iy & m) * this.size;
    const j1 = ((iy + 1) & m) * this.size;
    const w00 = (1 - fx) * (1 - fy);
    const w10 = fx * (1 - fy);
    const w01 = (1 - fx) * fy;
    const w11 = fx * fy;
    const re = this.real[j0 + i0]! * w00 + this.real[j0 + i1]! * w10 + this.real[j1 + i0]! * w01 + this.real[j1 + i1]! * w11;
    const im = this.imag[j0 + i0]! * w00 + this.imag[j0 + i1]! * w10 + this.imag[j1 + i0]! * w01 + this.imag[j1 + i1]! * w11;
    const amp = Math.hypot(re, im);
    const c = re / Math.max(1e-6, amp);
    const s = Math.sqrt(Math.max(0, 0.5 * (1 - c)));
    const profile = 1 - s * (1.35 - 0.35 * s);
    return 0.45 + (profile - 0.45) * smoothstep01(0.05, 0.55, amp);
  }
}

export interface FoamLaceMip {
  readonly size: number;
  readonly data: Float32Array;
}

export interface FoamLaceTile {
  readonly size: number;
  readonly mips: readonly FoamLaceMip[];
  readonly levelTable: Float32Array;
}

const LACE_NF = 27;
const LACE_NL = 33;
const LACE_SIDE = 7.3;
const LACE_FINE = 0.83;
const LACE_WIDE = 31.0;

function wrapMod(i: number, p: number): number {
  const m = i % p;
  return m < 0 ? m + p : m;
}

function periodicNoise2(x: number, y: number, period: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const grad = (cx: number, cy: number, dx: number, dy: number) => {
    const h = latticeWater(wrapMod(cx, period), wrapMod(cy, period), 1, seed) & 7;
    const u = h < 4 ? dx : dy;
    const v = h < 4 ? dy : dx;
    return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v);
  };
  const a = grad(ix, iy, fx, fy);
  const b = grad(ix + 1, iy, fx - 1, fy);
  const c = grad(ix, iy + 1, fx, fy - 1);
  const d = grad(ix + 1, iy + 1, fx - 1, fy - 1);
  return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
}

function periodicVoronoiCells(x: number, y: number, period: number, seed: number): readonly [number, number, number] {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let d1 = 9;
  let d2 = 9;
  let bestId = 0;
  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const cx = wrapMod(ix + ox, period);
      const cy = wrapMod(iy + oy, period);
      const h = latticeWater(cx, cy, 3, seed) >>> 0;
      const jx = (h & 0xffff) / 65536;
      const jy = ((h >>> 16) & 0xffff) / 65536;
      const dx = ix + ox + 0.1 + 0.8 * jx - x;
      const dy = iy + oy + 0.1 + 0.8 * jy - y;
      const d = Math.hypot(dx, dy);
      if (d < d1) {
        d2 = d1;
        d1 = d;
        bestId = h;
      } else if (d < d2) {
        d2 = d;
      }
    }
  }
  return [d1, d2, bestId];
}

// source: ocean-2/planet-water/src/foam.rs Lace::new() rank-equalized Voronoi foam cell-wall mipmap & share table.
export function buildFoamLaceTile(seed = 3, size = 128): FoamLaceTile {
  const n = size;
  const raw = new Float32Array(n * n);
  const octaves: readonly [number, number, number][] = [
    [7, 0.40, 5],
    [13, 0.30, 9],
    [29, 0.26, 6],
    [61, 0.16, 7],
    [127, 0.09, 8],
  ];
  for (let j = 0; j < n; j++) {
    const y = j / n;
    for (let i = 0; i < n; i++) {
      const x = i / n;
      const wx = 0.030 * periodicNoise2(x * 7, y * 7, 7, seed + 1) + 0.012 * periodicNoise2(x * 23, y * 23, 23, seed + 2);
      const wy = 0.030 * periodicNoise2(x * 7, y * 7, 7, seed + 3) + 0.012 * periodicNoise2(x * 23, y * 23, 23, seed + 4);
      let s = 0;
      for (const [c, w, q] of octaves) {
        const [a, b, id] = periodicVoronoiCells((x + wx) * c, (y + wy) * c, c, seed + q);
        const big = 0.35 + 1.5 * (((Math.imul(id, 0x9e3779b1) >>> 0) / 4294967296));
        s += w * Math.min(1.3, (b - a) * 1.6 * big);
      }
      s += 0.16 * periodicNoise2(x * 13, y * 13, 13, seed + 10);
      raw[j * n + i] = s;
    }
  }

  const rad = Math.max(2, Math.floor(n / 14));
  const tmp = new Float32Array(n * n);
  const blur = new Float32Array(raw);
  const span = 2 * rad + 1;
  for (let pass = 0; pass < 2; pass++) {
    tmp.set(blur);
    for (let j = 0; j < n; j++) {
      let sum = 0;
      for (let k = -rad; k <= rad; k++) sum += tmp[j * n + wrapMod(k, n)]!;
      for (let i = 0; i < n; i++) {
        blur[j * n + i] = sum / span;
        sum += tmp[j * n + wrapMod(i + rad + 1, n)]! - tmp[j * n + wrapMod(i - rad, n)]!;
      }
    }
    tmp.set(blur);
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let k = -rad; k <= rad; k++) sum += tmp[wrapMod(k, n) * n + i]!;
      for (let j = 0; j < n; j++) {
        blur[j * n + i] = sum / span;
        sum += tmp[wrapMod(j + rad + 1, n) * n + i]! - tmp[wrapMod(j - rad, n) * n + i]!;
      }
    }
  }
  for (let i = 0; i < n * n; i++) raw[i]! -= blur[i]!;

  const order = new Uint32Array(n * n);
  for (let i = 0; i < n * n; i++) order[i] = i;
  order.sort((a, b) => raw[a]! - raw[b]! || a - b);
  const rankU = new Float32Array(n * n);
  for (let r = 0; r < n * n; r++) rankU[order[r]!] = (r + 0.5) / (n * n);

  let cur = new Float32Array(n * n * 4);
  for (let j = 0; j < n; j++) {
    const y = j / n;
    for (let i = 0; i < n; i++) {
      const x = i / n;
      const q = j * n + i;
      const u = rankU[q]!;
      const lump = 0.5 * periodicNoise2(x * 11, y * 11, 11, seed + 20)
        + 0.35 * periodicNoise2(x * 29, y * 29, 29, seed + 21)
        + 0.25 * periodicNoise2(x * 71, y * 71, 71, seed + 22);
      cur[4 * q] = u;
      cur[4 * q + 1] = u * u;
      cur[4 * q + 2] = lump;
      cur[4 * q + 3] = 0;
    }
  }

  const mips: FoamLaceMip[] = [];
  let curSize = n;
  while (true) {
    mips.push({ size: curSize, data: cur });
    if (curSize <= 4) break;
    const nextSize = curSize >> 1;
    const next = new Float32Array(nextSize * nextSize * 4);
    for (let j = 0; j < nextSize; j++) {
      for (let i = 0; i < nextSize; i++) {
        const dst = 4 * (j * nextSize + i);
        const a = 4 * ((2 * j) * curSize + 2 * i);
        const b = a + 4;
        const c = a + 4 * curSize;
        const d = c + 4;
        for (let ch = 0; ch < 3; ch++) {
          next[dst + ch] = 0.25 * (cur[a + ch]! + cur[b + ch]! + cur[c + ch]! + cur[d + ch]!);
        }
      }
    }
    cur = next;
    curSize = nextSize;
  }

  const readMip = (x: number, y: number, tx: number): readonly [number, number, number] => {
    const lod = Math.min(mips.length - 1.001, Math.log2(Math.max(1, tx * n)));
    const l0 = Math.floor(lod);
    const f = lod - l0;
    let r0 = 0;
    let r1 = 0;
    let r2 = 0;
    for (let z = 0; z < 2; z++) {
      const w = z === 0 ? 1 - f : f;
      if (w <= 0) continue;
      const mip = mips[l0 + z]!;
      const mn = mip.size;
      const mask = mn - 1;
      const px = x * mn - 0.5;
      const py = y * mn - 0.5;
      const ix = Math.floor(px);
      const iy = Math.floor(py);
      const fx = px - ix;
      const fy = py - iy;
      const i0 = ix & mask;
      const i1 = (ix + 1) & mask;
      const j0 = (iy & mask) * mn;
      const j1 = ((iy + 1) & mask) * mn;
      const d = mip.data;
      const w00 = w * (1 - fx) * (1 - fy);
      const w10 = w * fx * (1 - fy);
      const w01 = w * (1 - fx) * fy;
      const w11 = w * fx * fy;
      const o00 = 4 * (j0 + i0);
      const o10 = 4 * (j0 + i1);
      const o01 = 4 * (j1 + i0);
      const o11 = 4 * (j1 + i1);
      r0 += d[o00]! * w00 + d[o10]! * w10 + d[o01]! * w01 + d[o11]! * w11;
      r1 += d[o00 + 1]! * w00 + d[o10 + 1]! * w10 + d[o01 + 1]! * w01 + d[o11 + 1]! * w11;
      r2 += d[o00 + 2]! * w00 + d[o10 + 2]! * w10 + d[o01 + 2]! * w01 + d[o11 + 2]! * w11;
    }
    return [r0, r1, r2];
  };

  const sampleBoth = (x: number, y: number, fp: number): readonly [number, number] => {
    const wx = x + 1.9 * clearNoise2(x / 13, y / 13, 93);
    const wy = y + 1.9 * clearNoise2(x / 13, y / 13, 94);
    const a = readMip(wx / LACE_SIDE, wy / LACE_SIDE, fp / LACE_SIDE);
    const near = clamp((0.22 - fp) * 6, 0, 1);
    const len = near > 0 ? LACE_FINE : LACE_WIDE;
    const k = near > 0 ? 0.20 * near : 0.75 * clamp((fp - 0.22) * 4, 0, 1);
    const c = near > 0 ? 0.8 : 0.6;
    const s = near > 0 ? 0.6 : 0.8;
    const b = k > 0 ? readMip((c * wx - s * wy) / len, (s * wx + c * wy) / len, fp / len) : ([0.5, 0.33, 0] as const);
    const variance = Math.max(0, a[1] - a[0] * a[0]) + k * k * Math.max(0, b[1] - b[0] * b[0]) + 2e-5;
    return [a[0] + k * (b[0] - 0.5), Math.sqrt(12 * variance)];
  };

  const levelTable = new Float32Array(LACE_NF * LACE_NL);
  const sampleCount = 600;
  const uSamples = new Float32Array(sampleCount);
  const wSamples = new Float32Array(sampleCount);
  for (let fi = 0; fi < LACE_NF; fi++) {
    const fp = Math.pow(2, -8 + 0.5 * fi);
    for (let k = 0; k < sampleCount; k++) {
      const rx = ((latticeWater(k, fi, 1, 77) >>> 0) / 4294967296) * 900;
      const ry = ((latticeWater(k, fi, 2, 77) >>> 0) / 4294967296) * 900;
      const [uVal, wVal] = sampleBoth(rx, ry, fp);
      uSamples[k] = uVal;
      wSamples[k] = wVal;
    }
    for (let li = 0; li < LACE_NL; li++) {
      const t = li / (LACE_NL - 1);
      const want = t * t * (3 - 2 * t);
      let lo = -2;
      let hi = 3;
      for (let it = 0; it < 18; it++) {
        const mid = 0.5 * (lo + hi);
        let acc = 0;
        for (let k = 0; k < sampleCount; k++) acc += clamp((mid - uSamples[k]!) / wSamples[k]! + 0.5, 0, 1);
        if (acc / sampleCount < want) lo = mid;
        else hi = mid;
      }
      levelTable[fi * LACE_NL + li] = 0.5 * (lo + hi);
    }
  }
  return { size: n, mips, levelTable };
}

export interface SdfBrickRecord {
  readonly leastM: Vector3;
  readonly cellM: number;
  readonly dims: readonly [number, number, number];
  readonly distances: Float32Array;
  readonly colorRgb8?: Uint32Array;
  readonly coefficientsPerM?: Float32Array;
  readonly refractiveIndex?: number;
  readonly asymmetryG?: number;
  readonly detailAmpM: number;
  readonly detailScaleM: number;
  readonly detailSeed: number;
  readonly primaryAlbedo: Vec3;
  readonly secondaryAlbedo: Vec3;
  readonly accentAlbedo: Vec3;
  readonly roughness: number;
  readonly wetShare: number;
  readonly exteriorMediumIndex?: number;
  readonly subsurfaceScaleM?: number;
  readonly absorptionPerM?: Vec3;
  readonly scatteringPerM?: Vec3;
  readonly twoSidedBackTrans?: Vec3;
}

function packRgb8Word(rgb: Vec3): number {
  const r = Math.max(0, Math.min(255, Math.round(clamp(rgb[0]!, 0, 1) * 255)));
  const g = Math.max(0, Math.min(255, Math.round(clamp(rgb[1]!, 0, 1) * 255)));
  const b = Math.max(0, Math.min(255, Math.round(clamp(rgb[2]!, 0, 1) * 255)));
  return (r << 16) | (g << 8) | b;
}

// source: generic 3D trilinear signed-distance field brick with floating-component settling; underwater/planet-ocean/src/dive/floor.rs Brick & one-light/one-light/src/scene.rs sdf.
export function bakeSdfBrick(
  leastM: Vector3,
  cellM: number,
  dims: readonly [number, number, number],
  distanceAt: Float32Array | ((pointM: Vector3) => number),
  options: {
    readonly settleBelowY?: (x: number, z: number) => number;
    readonly neckM?: number;
    readonly albedoAt?: (pointM: Vector3, normal: Vector3) => Vec3;
    readonly detailAmpM?: number;
    readonly detailScaleM?: number;
    readonly detailSeed?: number;
    readonly primaryAlbedo: Vec3;
    readonly secondaryAlbedo: Vec3;
    readonly accentAlbedo: Vec3;
    readonly roughness: number;
    readonly wetShare?: number;
    readonly exteriorMediumIndex?: number;
    readonly subsurfaceScaleM?: number;
    readonly absorptionPerM?: Vec3;
    readonly scatteringPerM?: Vec3;
    readonly twoSidedBackTrans?: Vec3;
  },
): SdfBrickRecord {
  const [nx, ny, nz] = dims;
  const dist = typeof distanceAt === 'function' ? new Float32Array(nx * ny * nz) : distanceAt;
  const layer = nx * ny;
  const atIdx = (i: number, j: number, k: number) => k * layer + j * nx + i;

  if (typeof distanceAt === 'function') for (let k0 = 0; k0 < nz; k0 += 4) {
    const nk = Math.min(4, nz - k0);
    for (let j0 = 0; j0 < ny; j0 += 4) {
      const nj = Math.min(4, ny - j0);
      for (let i0 = 0; i0 < nx; i0 += 4) {
        const ni = Math.min(4, nx - i0);
        const cx = leastM[0] + (i0 + 1.5) * cellM;
        const cy = leastM[1] + (j0 + 1.5) * cellM;
        const cz = leastM[2] + (k0 + 1.5) * cellM;
        const m = distanceAt([cx, cy, cz]);
        if (m > Math.max(8 * cellM, 0.9)) {
          const ex = (distanceAt([cx + 2 * cellM, cy, cz]) - m) * 0.5;
          const ey = (distanceAt([cx, cy + 2 * cellM, cz]) - m) * 0.5;
          const ez = (distanceAt([cx, cy, cz + 2 * cellM]) - m) * 0.5;
          for (let dk = 0; dk < nk; dk++) {
            for (let dj = 0; dj < nj; dj++) {
              for (let di = 0; di < ni; di++) {
                dist[atIdx(i0 + di, j0 + dj, k0 + dk)] = (m + ex * (di - 1.5) + ey * (dj - 1.5) + ez * (dk - 1.5)) * 0.92;
              }
            }
          }
        } else {
          for (let dk = 0; dk < nk; dk++) {
            const pz = leastM[2] + (k0 + dk) * cellM;
            for (let dj = 0; dj < nj; dj++) {
              const py = leastM[1] + (j0 + dj) * cellM;
              for (let di = 0; di < ni; di++) {
                const px = leastM[0] + (i0 + di) * cellM;
                dist[atIdx(i0 + di, j0 + dj, k0 + dk)] = distanceAt([px, py, pz]);
              }
            }
          }
        }
      }
    }
  }

  if (options.settleBelowY) {
    const firm = -(options.neckM ?? 0.012);
    const held = new Uint8Array(dist.length);
    const queue: number[] = [];
    for (let k = 0; k < nz; k++) {
      const pz = leastM[2] + k * cellM;
      for (let i = 0; i < nx; i++) {
        const px = leastM[0] + i * cellM;
        const floorY = options.settleBelowY(px, pz);
        for (let j = 0; j < ny; j++) {
          const py = leastM[1] + j * cellM;
          const o = atIdx(i, j, k);
          if (dist[o]! < 0 && (i === 0 || j === ny - 1 || k === 0 || i === nx - 1 || k === nz - 1 || py >= floorY)) {
            held[o] = 1;
            queue.push(o);
          }
        }
      }
    }
    while (queue.length > 0) {
      const o = queue.pop()!;
      const i = o % nx;
      const j = Math.floor(o / nx) % ny;
      const k = Math.floor(o / layer);
      const neigh: readonly [number, number, number][] = [
        [i - 1, j, k], [i + 1, j, k], [i, j - 1, k], [i, j + 1, k], [i, j, k - 1], [i, j, k + 1],
      ];
      for (const [a, b, c] of neigh) {
        if (a >= 0 && b >= 0 && c >= 0 && a < nx && b < ny && c < nz) {
          const q = atIdx(a, b, c);
          if (!held[q] && dist[q]! < firm) {
            held[q] = 1;
            queue.push(q);
          }
        }
      }
    }
    const nearM = Math.max(0.24, 1.2 * cellM);
    for (let o = 0; o < dist.length; o++) {
      if (!held[o] && dist[o]! < 0.06) dist[o] = Math.max(dist[o]!, nearM);
    }
  }

  let colorRgb8: Uint32Array | undefined;
  if (options.albedoAt) {
    colorRgb8 = new Uint32Array(dist.length);
    const defaultWord = packRgb8Word(options.primaryAlbedo);
    colorRgb8.fill(defaultWord);
    const bandM = Math.max(3.5 * cellM, 0.35);
    for (let k = 0; k < nz; k++) {
      const pz = leastM[2] + k * cellM;
      const km = Math.max(0, k - 1);
      const kp = Math.min(nz - 1, k + 1);
      for (let j = 0; j < ny; j++) {
        const py = leastM[1] + j * cellM;
        const jm = Math.max(0, j - 1);
        const jp = Math.min(ny - 1, j + 1);
        for (let i = 0; i < nx; i++) {
          const o = atIdx(i, j, k);
          if (Math.abs(dist[o]!) > bandM) continue;
          const im = Math.max(0, i - 1);
          const ip = Math.min(nx - 1, i + 1);
          const gx = dist[atIdx(ip, j, k)]! - dist[atIdx(im, j, k)]!;
          const gy = dist[atIdx(i, jp, k)]! - dist[atIdx(i, jm, k)]!;
          const gz = dist[atIdx(i, j, kp)]! - dist[atIdx(i, j, km)]!;
          const gl = Math.hypot(gx, gy, gz);
          const nrm: Vector3 = gl > 1e-6 ? [gx / gl, gy / gl, gz / gl] : [0, -1, 0];
          colorRgb8[o] = packRgb8Word(options.albedoAt([leastM[0] + i * cellM, py, pz], nrm));
        }
      }
    }
  }

  return {
    leastM,
    cellM,
    dims,
    distances: dist,
    colorRgb8,
    detailAmpM: options.detailAmpM ?? 0,
    detailScaleM: options.detailScaleM ?? 0.25,
    detailSeed: (options.detailSeed ?? 17) >>> 0,
    primaryAlbedo: options.primaryAlbedo,
    secondaryAlbedo: options.secondaryAlbedo,
    accentAlbedo: options.accentAlbedo,
    roughness: options.roughness,
    wetShare: options.wetShare ?? 0,
    exteriorMediumIndex: options.exteriorMediumIndex,
    subsurfaceScaleM: options.subsurfaceScaleM,
    absorptionPerM: options.absorptionPerM,
    scatteringPerM: options.scatteringPerM,
    twoSidedBackTrans: options.twoSidedBackTrans,
  };
}
