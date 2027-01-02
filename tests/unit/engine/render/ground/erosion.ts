import { hash4 } from '../../../../../src/makers/land/terrain/noise';

export interface ErosionFilterRecord {
  readonly scaleM: number;
  readonly strengthM: number;
  readonly gullyWeight: number;
  readonly detail: number;
  readonly cellScale: number;
  readonly octaves: number;
  readonly lacunarity: number;
  readonly gain: number;
  readonly seed: number;
}

export interface ErosionSample {
  readonly deltaM: number;
  readonly ridgeMask: number;
  readonly lostSlope2: number;
}

export const DEFAULT_EROSION: ErosionFilterRecord = {
  // source: Johansen 2026 gully-and-ridge erosion filter defaults scaled to alpine slopes
  scaleM: 220,
  strengthM: 34,
  gullyWeight: 0.5,
  detail: 1.5,
  cellScale: 0.72,
  octaves: 5,
  lacunarity: 2.0,
  gain: 0.5,
  seed: 911,
};

const TAU = Math.PI * 2;
const PI = Math.PI;
const INV_U32 = 1 / 4294967296;

const hashUnit = (ix: number, iy: number, salt: number, seed: number): number =>
  (hash4(ix, iy, salt, seed) >>> 0) * INV_U32;

// source: Johansen 2026 (https://blog.runevision.com/2026/03/fast-and-gorgeous-erosion-filter.html)
export function evalErosionFilter(
  xM: number,
  yM: number,
  baseGradX: number,
  baseGradY: number,
  cellM: number,
  cfg: ErosionFilterRecord,
): ErosionSample {
  let sx = baseGradX;
  let sy = baseGradY;
  let deltaM = 0;
  let ridgeAccum = 0;
  let ridgeNorm = 0;
  let lostSlope2 = 0;

  let amp = cfg.strengthM;
  let freq = 1 / Math.max(cfg.scaleM, 1e-3);
  const invSigma2 = 1 / Math.max(cfg.cellScale * cfg.cellScale, 0.05);
  const waveK = PI * cfg.detail;

  for (let oct = 0; oct < cfg.octaves; oct++) {
    const waveM = 1 / freq;
    const slopeMag = Math.hypot(sx, sy);
    const fade = slopeMag / (slopeMag + 0.09);

    if (waveM < 1.8 * cellM) {
      const kSlope = amp * freq * waveK * fade;
      lostSlope2 += 0.35 * kSlope * kSlope;
      amp *= cfg.gain;
      freq *= cfg.lacunarity;
      continue;
    }

    const vis = Math.min(1, Math.max(0, (waveM / Math.max(cellM, 1e-4) - 1.8) / 2.2));
    const ux = xM * freq;
    const uy = yM * freq;
    const cx = Math.floor(ux);
    const cy = Math.floor(uy);

    const invMag = slopeMag > 1e-5 ? 1 / slopeMag : 0;
    const downX = slopeMag > 1e-5 ? -sx * invMag : 1;
    const downY = slopeMag > 1e-5 ? -sy * invMag : 0;
    const acrossX = -downY;
    const acrossY = downX;

    let wSum = 0;
    let hSum = 0;
    let gxSum = 0;
    let gySum = 0;
    const octSeed = (cfg.seed + oct * 197) | 0;

    for (let dy = -1; dy <= 2; dy++) {
      for (let dx = -1; dx <= 2; dx++) {
        const ix = cx + dx;
        const iy = cy + dy;
        const px = ix + 0.15 + 0.70 * hashUnit(ix, iy, 1, octSeed);
        const py = iy + 0.15 + 0.70 * hashUnit(ix, iy, 2, octSeed);
        const ddx = ux - px;
        const ddy = uy - py;
        const dist2 = ddx * ddx + ddy * ddy;
        if (dist2 > 3.2) continue;
        const w = Math.exp(-dist2 * invSigma2);
        const phase = hashUnit(ix, iy, 3, octSeed) * TAU;
        const across = ddx * acrossX + ddy * acrossY;
        const theta = across * waveK + phase;
        const c = Math.cos(theta);
        const s = Math.sin(theta);

        const dwDx = -2 * invSigma2 * ddx * w;
        const dwDy = -2 * invSigma2 * ddy * w;
        const dcDx = -s * waveK * acrossX;
        const dcDy = -s * waveK * acrossY;

        wSum += w;
        hSum += w * c;
        gxSum += dwDx * c + w * dcDx;
        gySum += dwDy * c + w * dcDy;
      }
    }

    if (wSum > 1e-6) {
      const invW = 1 / wSum;
      const raw = hSum * invW;
      const shaped = raw * (1 - cfg.gullyWeight) + (raw - 0.45 * (1 - raw * raw)) * cfg.gullyWeight;
      const scaleH = amp * fade * vis;
      deltaM += scaleH * shaped;

      const dShape = 1 + 0.9 * cfg.gullyWeight * raw;
      const ogx = (gxSum * invW) * dShape * scaleH * freq;
      const ogy = (gySum * invW) * dShape * scaleH * freq;
      sx += ogx;
      sy += ogy;

      ridgeAccum += (amp / Math.max(cfg.strengthM, 1e-4)) * fade * raw;
      ridgeNorm += amp / Math.max(cfg.strengthM, 1e-4);
    }

    if (vis < 1) {
      const kSlope = amp * freq * waveK * fade;
      lostSlope2 += (1 - vis * vis) * 0.35 * kSlope * kSlope;
    }

    amp *= cfg.gain;
    freq *= cfg.lacunarity;
  }

  return {
    deltaM,
    ridgeMask: ridgeNorm > 1e-6 ? Math.max(-1, Math.min(1, ridgeAccum / ridgeNorm)) : 0,
    lostSlope2,
  };
}
