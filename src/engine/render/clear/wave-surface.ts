import { inverseFft2 } from './inverse-fft';
import { smoothstep01 } from '../../../core/math/smooth';
import { latticeWater } from '../../../core/random/lattice.twin';
import {
  curvatureSpectrumB,
  directionalSpread,
  dispersionOmegaRadS,
  integrateSpectrumBand,
  swellCurvatureB,
  waveShape,
  type SwellTrain,
  type WaveState,
} from '../../../makers/land/waters/light/spectrum';

function seededNormalPair(seed: number, ix: number, iy: number, tag: number): readonly [number, number] {
  const u1 = Math.max(1e-7, ((latticeWater(ix, iy, tag, seed) >>> 0) + 0.5) / 4294967296);
  const u2 = ((latticeWater(ix, iy, tag + 1, seed ^ 0x51a7) >>> 0) + 0.5) / 4294967296;
  const r = Math.sqrt(-2 * Math.log(u1));
  const ang = 2 * Math.PI * u2;
  return [r * Math.cos(ang), r * Math.sin(ang)];
}

export interface FourierBandSpec {
  readonly size: number;
  readonly sideM: number;
  readonly kMin: number;
  readonly kMax: number;
  readonly swellIndex: number;
  readonly seed: number;
  readonly ampRe: Float32Array;
  readonly ampIm: Float32Array;
  readonly omegaRadS: Float32Array;
  texels: Float32Array;
  slopeVarUp: number;
  slopeVarCross: number;
}

export interface FourierSurfaceSample {
  readonly heightM: number;
  readonly shiftXM: number;
  readonly shiftYM: number;
  readonly slopeX: number;
  readonly slopeY: number;
  readonly stretchXX: number;
  readonly stretchYY: number;
  readonly stretchXY: number;
  readonly varXX: number;
  readonly varXY: number;
  readonly varYY: number;
}

// source: ocean-2/planet-ocean/src/tiles.rs Sea & Band using src/makers/land/waters/light/spectrum.ts.
export class FourierSea {
  readonly state: WaveState;
  readonly swells: readonly SwellTrain[];
  readonly windDirRad: number;
  readonly bands: readonly FourierBandSpec[];
  readonly tailSlopeVar: number;
  readonly significantHeightM: number;
  readonly choppyCap: number;
  readonly maxHeightBoundM: number;

  constructor(
    state: WaveState,
    windDirRad: number,
    seed: number,
    swells: readonly SwellTrain[] = [],
    options: { readonly tileSize?: number; readonly bandCount?: number; readonly finestWavelengthM?: number } = {},
  ) {
    this.state = state;
    this.swells = swells;
    this.windDirRad = windDirRad;
    const tileSize = options.tileSize ?? 128;
    const bandCount = options.bandCount ?? 4;
    const finestM = options.finestWavelengthM ?? 0.02;

    const shape = waveShape({ ...state, windSpeed10mMS: Math.max(0.4, state.windSpeed10mMS) });
    const ka = 0.36 * shape.peakWavenumberPerM;
    const kb = (2 * Math.PI) / finestM;
    const ratio = Math.pow(kb / ka, 1 / bandCount);

    const bands: FourierBandSpec[] = [];
    for (let i = 0; i < bandCount; i++) {
      const k0 = ka * Math.pow(ratio, i);
      const k1 = k0 * ratio;
      const wl = (2 * Math.PI) / k0;
      const sideM = (tileSize >= 256 ? 12 : 8) * wl;
      bands.push(this.makeBand(tileSize, sideM, k0, k1, -1, (seed + i * 97) ^ 0x1a9, shape, swells));
    }
    for (let sIdx = 0; sIdx < swells.length; sIdx++) {
      const sw = swells[sIdx]!;
      const ks = (2 * Math.PI) / Math.max(0.2, sw.wavelengthM);
      const swSize = Math.min(tileSize, 128);
      bands.push(this.makeBand(swSize, 9.3 * sw.wavelengthM, ks * 0.45, ks * 2.2, sIdx, (seed + sIdx * 131) ^ 0x7b3, shape, swells));
    }
    bands.sort((a, b) => a.kMin - b.kMin);
    this.bands = bands;

    const tail = integrateSpectrumBand(shape, kb, kb * 60);
    this.tailSlopeVar = tail.slopeVariance + 1e-5;
    let m0 = integrateSpectrumBand(shape, ka, kb).heightVarianceM2;
    let stretchVar = integrateSpectrumBand(shape, shape.peakWavenumberPerM / 8, 6).slopeVariance;
    for (const sw of swells) {
      m0 += (sw.significantHeightM * sw.significantHeightM) / 16;
      const kSw = (2 * Math.PI) / Math.max(0.2, sw.wavelengthM);
      stretchVar += (kSw * sw.significantHeightM * 0.25) ** 2;
    }
    this.significantHeightM = 4 * Math.sqrt(Math.max(0, m0));
    this.choppyCap = Math.min(1, 0.17 / Math.max(1e-4, Math.sqrt(stretchVar)));
    this.maxHeightBoundM = Math.max(0.06, 1.3 * this.significantHeightM);
  }

  private makeBand(
    size: number,
    sideM: number,
    kMin: number,
    kMax: number,
    swellIndex: number,
    seed: number,
    shape: ReturnType<typeof waveShape>,
    swells: readonly SwellTrain[],
  ): FourierBandSpec {
    const dk = (2 * Math.PI) / sideM;
    const ampRe = new Float32Array(size * size);
    const ampIm = new Float32Array(size * size);
    const omegaRadS = new Float32Array(size * size);
    for (let j = 0; j < size; j++) {
      const ky = dk * (j < size / 2 ? j : j - size);
      for (let i = 0; i < size; i++) {
        const kx = dk * (i < size / 2 ? i : i - size);
        const k = Math.hypot(kx, ky);
        const o = j * size + i;
        omegaRadS[o] = dispersionOmegaRadS(this.state, Math.max(1e-9, k));
        if (k < kMin || k >= kMax) continue;
        const th = Math.atan2(ky, kx);
        const b = swellIndex < 0
          ? curvatureSpectrumB(shape, k) * directionalSpread(shape, k, th)
          : swellCurvatureB(swells[swellIndex]!, k, th);
        const sd = Math.sqrt(Math.max(0, b) / (k * k * k * k)) * dk;
        const [g1, g2] = seededNormalPair(seed, i, j, 17);
        ampRe[o] = sd * g1;
        ampIm[o] = sd * g2;
      }
    }
    return {
      size,
      sideM,
      kMin,
      kMax,
      swellIndex,
      seed,
      ampRe,
      ampIm,
      omegaRadS,
      texels: new Float32Array(size * size * 8),
      slopeVarUp: 0,
      slopeVarCross: 0,
    };
  }

  fill(timeS: number): void {
    const depthM = Math.max(0.2, this.state.depthM);
    const lam = this.choppyCap;
    for (const band of this.bands) {
      const n = band.size;
      const dk = (2 * Math.PI) / band.sideM;
      const re0 = new Float32Array(n * n);
      const im0 = new Float32Array(n * n);
      const re1 = new Float32Array(n * n);
      const im1 = new Float32Array(n * n);
      const re2 = new Float32Array(n * n);
      const im2 = new Float32Array(n * n);
      const re3 = new Float32Array(n * n);
      const im3 = new Float32Array(n * n);

      for (let j = 0; j < n; j++) {
        const ky = dk * (j < n / 2 ? j : j - n);
        const mj = (n - j) % n;
        for (let i = 0; i < n; i++) {
          const o = j * n + i;
          const m = mj * n + ((n - i) % n);
          const ar = band.ampRe[o]!;
          const ai = band.ampIm[o]!;
          const cr = band.ampRe[m]!;
          const ci = band.ampIm[m]!;
          if (ar === 0 && ai === 0 && cr === 0 && ci === 0) continue;
          const kx = dk * (i < n / 2 ? i : i - n);
          const k = Math.hypot(kx, ky);
          const ph = (band.omegaRadS[o]! * timeS) % (2 * Math.PI);
          const si = Math.sin(ph);
          const co = Math.cos(ph);
          const hr = 0.5 * (ar * co + ai * si + cr * co + ci * si);
          const hi = 0.5 * (ai * co - ar * si - ci * co + cr * si);
          const e = (lam * (1 - 0.55 * smoothstep01(1.5, 14, k))) / (k * Math.tanh(Math.min(20, k * depthM)));

          re0[o] = hr - kx * e * hr;
          im0[o] = hi - kx * e * hi;
          re1[o] = -ky * e * hi - kx * hr;
          im1[o] = ky * e * hr - kx * hi;
          re2[o] = -ky * hi + kx * kx * e * hi;
          im2[o] = ky * hr - kx * kx * e * hr;
          re3[o] = -ky * ky * e * hr + kx * ky * e * hi;
          im3[o] = -ky * ky * e * hi - kx * ky * e * hr;
        }
      }
      inverseFft2(re0, im0, n);
      inverseFft2(re1, im1, n);
      inverseFft2(re2, im2, n);
      inverseFft2(re3, im3, n);

      let sumUp = 0;
      let sumCross = 0;
      const tex = band.texels;
      for (let o = 0; o < n * n; o++) {
        const sx = im1[o]!;
        const sy = re2[o]!;
        const dst = o * 8;
        tex[dst] = re0[o]!;
        tex[dst + 1] = im0[o]!;
        tex[dst + 2] = re1[o]!;
        tex[dst + 3] = sx;
        tex[dst + 4] = sy;
        tex[dst + 5] = im2[o]!;
        tex[dst + 6] = re3[o]!;
        tex[dst + 7] = im3[o]!;
        sumUp += sx * sx;
        sumCross += sy * sy;
      }
      band.slopeVarUp = sumUp / (n * n);
      band.slopeVarCross = sumCross / (n * n);
    }
  }

  sampleRaw(x: number, y: number, footprintM: number): FourierSurfaceSample {
    let h = 0;
    let dx = 0;
    let dy = 0;
    let sx = 0;
    let sy = 0;
    let xx = 0;
    let yy = 0;
    let xy = 0;
    let vxx = 0;
    let vxy = 0;
    let vyy = 0;

    for (const band of this.bands) {
      const dir = band.swellIndex >= 0 ? this.swells[band.swellIndex]!.directionRad : this.windDirRad;
      const co = Math.cos(dir);
      const si = Math.sin(dir);
      const wl = (2 * Math.PI) / band.kMin;
      if (wl < 1.2 * footprintM) {
        vxx += band.slopeVarUp * co * co + band.slopeVarCross * si * si;
        vyy += band.slopeVarUp * si * si + band.slopeVarCross * co * co;
        vxy += (band.slopeVarUp - band.slopeVarCross) * co * si;
        continue;
      }
      const n = band.size;
      const mask = n - 1;
      const u = (co * x + si * y) / band.sideM;
      const v = (-si * x + co * y) / band.sideM;
      const px = (u - Math.floor(u)) * n;
      const py = (v - Math.floor(v)) * n;
      const ix = Math.floor(px);
      const iy = Math.floor(py);
      const fx = px - ix;
      const fy = py - iy;
      const i0 = ix & mask;
      const i1 = (ix + 1) & mask;
      const j0 = (iy & mask) * n;
      const j1 = ((iy + 1) & mask) * n;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;
      const tex = band.texels;
      const readC = (c: number) =>
        tex[(j0 + i0) * 8 + c]! * w00 + tex[(j0 + i1) * 8 + c]! * w10
        + tex[(j1 + i0) * 8 + c]! * w01 + tex[(j1 + i1) * 8 + c]! * w11;

      const fade = smoothstep01(1.2, 2.8, wl / Math.max(1e-4, footprintM));
      const keep = fade;
      if (keep < 1) {
        const drop = 1 - keep * keep;
        vxx += drop * (band.slopeVarUp * co * co + band.slopeVarCross * si * si);
        vyy += drop * (band.slopeVarUp * si * si + band.slopeVarCross * co * co);
        vxy += drop * (band.slopeVarUp - band.slopeVarCross) * co * si;
      }
      const r0 = readC(0) * keep;
      const r1 = readC(1) * keep;
      const r2 = readC(2) * keep;
      const r3 = readC(3) * keep;
      const r4 = readC(4) * keep;
      const r5 = readC(5) * keep;
      const r6 = readC(6) * keep;
      const r7 = readC(7) * keep;

      h += r0;
      dx += co * r1 - si * r2;
      dy += si * r1 + co * r2;
      sx += co * r3 - si * r4;
      sy += si * r3 + co * r4;
      const cc = co * co;
      const ss = si * si;
      const cs = co * si;
      xx += cc * r5 - 2 * cs * r7 + ss * r6;
      yy += ss * r5 + 2 * cs * r7 + cc * r6;
      xy += cs * (r5 - r6) + (cc - ss) * r7;
    }

    const coW = Math.cos(this.windDirRad);
    const siW = Math.sin(this.windDirRad);
    vxx += this.tailSlopeVar * (0.55 * coW * coW + 0.45 * siW * siW);
    vyy += this.tailSlopeVar * (0.55 * siW * siW + 0.45 * coW * coW);
    vxy += this.tailSlopeVar * 0.10 * coW * siW;
    return { heightM: h, shiftXM: dx, shiftYM: dy, slopeX: sx, slopeY: sy, stretchXX: xx, stretchYY: yy, stretchXY: xy, varXX: vxx, varXY: vxy, varYY: vyy };
  }

  sampleWorld(x: number, y: number, footprintM: number, calm = 1): { readonly heightM: number; readonly slopeX: number; readonly slopeY: number; readonly slopeVar: number; readonly fold: number } {
    let rx = x;
    let ry = y;
    for (let it = 0; it < 2; it++) {
      const s = this.sampleRaw(rx, ry, footprintM);
      rx = x - s.shiftXM * calm;
      ry = y - s.shiftYM * calm;
    }
    const s = this.sampleRaw(rx, ry, footprintM);
    const a = 1 + s.stretchXX * calm;
    const b = 1 + s.stretchYY * calm;
    const c = s.stretchXY * calm;
    const jac = Math.max(0.12, a * b - c * c);
    const slopeX = ((b * s.slopeX - c * s.slopeY) * calm) / jac;
    const slopeY = ((a * s.slopeY - c * s.slopeX) * calm) / jac;
    return {
      heightM: s.heightM * calm,
      slopeX,
      slopeY,
      slopeVar: (s.varXX + s.varYY) * calm * calm,
      fold: jac,
    };
  }
}
