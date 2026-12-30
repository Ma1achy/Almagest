import { Dice } from '../../../../core/random/dice';
import type { Pixels } from '../../../../core/units';
import { interfaceReflectance, thinFilmReflectance } from '../lens/coating';
import { buildLensFlareAtlas } from '../lens/ghost-trace';
import { coatingLayersForSurface, prescriptionFromLensDesign, surfaceAsLens } from '../lens/prescription';
import { clampRange as clamp, type LightBand } from './input';
import type { CoatingKind, LensDesignRecord } from './records';

// source: Macleod, Thin-Film Optical Filters (transfer matrix for single-MgF2 and broadband Q-H-Q AR coatings)
export function surfaceCoatingReflectance(
  coating: CoatingKind,
  glassIndex: number,
  wavelengthNm: number,
  referenceNm = 550,
  thetaIncRad = 0,
): number {
  if (coating === 'ideal') return 0;
  const nGlass = Math.max(1.01, glassIndex);
  if (coating === 'uncoated') {
    return thinFilmReflectance(1.0, nGlass, thetaIncRad, wavelengthNm, []);
  }
  const layers = coatingLayersForSurface({
    radiusMm: Infinity,
    thicknessMm: 0,
    glassIndex: nGlass,
    abbeNumber: 50,
    semiDiameterMm: 10,
    coating,
    referenceNm,
  });
  return thinFilmReflectance(1.0, nGlass, thetaIncRad, wavelengthNm, layers);
}

export interface GhostDescriptor {
  readonly bounceA: number;
  readonly bounceB: number;
  readonly positionScale: number;
  readonly radiusFrac: number;
  readonly weightByBand: readonly number[];
}

export function traceLensGhosts(
  lens: LensDesignRecord,
  fNumber: number,
  bands: readonly LightBand[],
  maxGhosts = 12,
): readonly GhostDescriptor[] {
  if (lens.surfaces.length < 2) return [];
  const prescription = prescriptionFromLensDesign(lens);
  const atlas = buildLensFlareAtlas(prescription, fNumber, bands, maxGhosts, 18, 28);
  const halfDiag = Math.max(1, atlas.sensorHalfDiagMm);
  const out: GhostDescriptor[] = [];

  for (const pair of atlas.pairs) {
    const midSlice = pair.slices.find(s => s.active && s.fieldRatio > 0.25 && s.fieldRatio < 0.85)
      ?? pair.slices.find(s => s.active);
    if (!midSlice) continue;
    const srcMm = midSlice.fieldRatio * halfDiag;
    const posScale = srcMm > 0.5 ? clamp(midSlice.centroidXMm / srcMm, -2.2, 2.2) : -0.4;
    const radiusFrac = clamp(midSlice.radiusMm / (halfDiag * 1.4), 0.015, 0.35);
    const weightByBand = bands.map((_, bi) => midSlice.totalEnergyRgb[Math.min(bi, 2)]!);
    out.push({
      bounceA: pair.bounceA,
      bounceB: pair.bounceB,
      positionScale: posScale,
      radiusFrac,
      weightByBand,
    });
  }
  return out;
}

export interface FlareResult {
  readonly radiance: Float32Array;
  readonly ghostCount: number;
  readonly ghostEnergy: number;
  readonly veilingEnergy: number;
  readonly defectEnergy: number;
}

export function applyLensFlare(
  radiance: Float32Array,
  width: Pixels,
  height: Pixels,
  bands: readonly LightBand[],
  lens: LensDesignRecord,
  fNumber: number,
  seed: number,
): FlareResult {
  const dirt = clamp(lens.condition.dirt, 0, 1);
  const scratches = clamp(lens.condition.scratches, 0, 1);
  if (lens.surfaces.length < 2 && dirt === 0 && scratches === 0) {
    return { radiance, ghostCount: 0, ghostEnergy: 0, veilingEnergy: 0, defectEnergy: 0 };
  }

  const prescription = prescriptionFromLensDesign(lens);
  const atlas = lens.surfaces.length >= 2 ? buildLensFlareAtlas(prescription, fNumber, bands, 14, 18, 32) : null;
  const bandCount = bands.length;
  const pixelCount = width * height;
  const out = new Float32Array(radiance);
  const meanByBand = new Float64Array(bandCount);
  let maxPeak = 0;

  for (let i = 0; i < pixelCount; i++) {
    const base = i * bandCount;
    for (let b = 0; b < bandCount; b++) {
      const v = radiance[base + b]!;
      meanByBand[b]! += v;
      if (v > maxPeak) maxPeak = v;
    }
  }
  for (let b = 0; b < bandCount; b++) meanByBand[b]! /= Math.max(1, pixelCount);

  if (!(maxPeak > 0)) {
    return { radiance: out, ghostCount: atlas?.pairs.length ?? 0, ghostEnergy: 0, veilingEnergy: 0, defectEnergy: 0 };
  }

  const veilCoeff = bands.map((band, bi) => {
    if (atlas) return clamp(atlas.veilCoeffRgb[Math.min(bi, 2)]! + dirt * 0.03, 0, 0.06);
    if (lens.surfaces.length < 2) return dirt * 0.03;
    const nm = band.wavelengthUm * 1000;
    let np = 1;
    const refl = lens.surfaces.map(s => {
      const ls = surfaceAsLens(s);
      const nc = ls.isStop || ls.isMirror ? np : ls.glassIndex;
      const r = interfaceReflectance(np, nc, 0.25, nm, ls);
      if (!ls.isStop && !ls.isMirror) np = nc;
      return r;
    });
    let sum = 0;
    for (let i = 1; i < refl.length; i++) for (let j = 0; j < i; j++) sum += refl[i]! * refl[j]!;
    return clamp(sum * 0.14 + dirt * 0.03, 0, 0.06);
  });

  let veilingEnergy = 0;
  for (let i = 0; i < pixelCount; i++) {
    const base = i * bandCount;
    for (let b = 0; b < bandCount; b++) {
      const veil = meanByBand[b]! * veilCoeff[b]!;
      if (veil > 0) {
        out[base + b]! += veil;
        veilingEnergy += veil;
      }
    }
  }

  const brightSources: { x: number; y: number; flux: Float64Array }[] = [];
  const brightLimit = maxPeak * 0.15;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const base = (y * width + x) * bandCount;
      let peak = 0;
      for (let b = 0; b < bandCount; b++) if (radiance[base + b]! > peak) peak = radiance[base + b]!;
      if (peak <= brightLimit) continue;
      const flux = new Float64Array(bandCount);
      for (let b = 0; b < bandCount; b++) flux[b] = radiance[base + b]!;
      brightSources.push({ x, y, flux });
    }
  }
  brightSources.sort((a, b) => Math.max(...b.flux) - Math.max(...a.flux));
  const sources = brightSources.slice(0, 12);

  let ghostEnergy = 0;
  if (atlas && atlas.pairs.length && sources.length) {
    const cx = (width - 1) * 0.5;
    const cy = (height - 1) * 0.5;
    const halfDiagPx = Math.max(1, 0.5 * Math.hypot(width, height));
    const mmPerPx = atlas.sensorHalfDiagMm / halfDiagPx;
    const pxAreaMm2 = mmPerPx * mmPerPx;
    const pSize = atlas.patchSize;

    for (const source of sources) {
      const ox = source.x - cx;
      const oy = source.y - cy;
      const rPx = Math.hypot(ox, oy);
      const cosPhi = rPx > 1e-4 ? ox / rPx : 1;
      const sinPhi = rPx > 1e-4 ? oy / rPx : 0;
      const h = clamp(rPx / halfDiagPx, 0, atlas.maxFieldRatio);
      const fPos = (h / atlas.maxFieldRatio) * (atlas.fieldCount - 1);
      const k0 = Math.min(atlas.fieldCount - 2, Math.floor(fPos));
      const k1 = k0 + 1;
      const frac = fPos - k0;

      for (const pair of atlas.pairs) {
        const s0 = pair.slices[k0]!;
        const s1 = pair.slices[k1]!;
        if (!s0.active && !s1.active) continue;
        const xMin = s0.active && s1.active ? s0.xMinMm * (1 - frac) + s1.xMinMm * frac : (s0.active ? s0.xMinMm : s1.xMinMm);
        const xMax = s0.active && s1.active ? s0.xMaxMm * (1 - frac) + s1.xMaxMm * frac : (s0.active ? s0.xMaxMm : s1.xMaxMm);
        const yHalf = s0.active && s1.active ? s0.yHalfMm * (1 - frac) + s1.yHalfMm * frac : (s0.active ? s0.yHalfMm : s1.yHalfMm);
        const xSpan = Math.max(1e-5, xMax - xMin);
        const ySpan = Math.max(1e-5, 2 * yHalf);

        const sampleSlice = (sl: typeof s0, u: number, v: number, c: number): number => {
          if (!sl.active) return 0;
          const fx = clamp(u * pSize - 0.5, 0, pSize - 1);
          const fy = clamp(v * pSize - 0.5, 0, pSize - 1);
          const ix = Math.floor(fx);
          const iy = Math.floor(fy);
          const ix1 = Math.min(pSize - 1, ix + 1);
          const iy1 = Math.min(pSize - 1, iy + 1);
          const tx = fx - ix;
          const ty = fy - iy;
          const c00 = sl.patchRgba[(iy * pSize + ix) * 4 + c]!;
          const c10 = sl.patchRgba[(iy * pSize + ix1) * 4 + c]!;
          const c01 = sl.patchRgba[(iy1 * pSize + ix) * 4 + c]!;
          const c11 = sl.patchRgba[(iy1 * pSize + ix1) * 4 + c]!;
          return (c00 * (1 - tx) + c10 * tx) * (1 - ty) + (c01 * (1 - tx) + c11 * tx) * ty;
        };

        for (let py = 0; py < height; py++) {
          const dyMm = (py - cy) * mmPerPx;
          for (let px = 0; px < width; px++) {
            const dxMm = (px - cx) * mmPerPx;
            const mx = dxMm * cosPhi + dyMm * sinPhi;
            const my = -dxMm * sinPhi + dyMm * cosPhi;
            if (mx < xMin || mx > xMax || Math.abs(my) > yHalf) continue;
            const u = (mx - xMin) / xSpan;
            const v = (my + yHalf) / ySpan;
            const dst = (py * width + px) * bandCount;
            for (let b = 0; b < bandCount; b++) {
              const ch = Math.min(b, 2);
              const irradMm2 = sampleSlice(s0, u, v, ch) * (1 - frac) + sampleSlice(s1, u, v, ch) * frac;
              const add = source.flux[b]! * irradMm2 * pxAreaMm2;
              if (add > 0) {
                out[dst + b]! += add;
                ghostEnergy += add;
              }
            }
          }
        }
      }
    }
  }

  let defectEnergy = 0;
  if ((dirt > 0 || scratches > 0) && sources.length) {
    const dice = new Dice((lens.condition.dustSeed ?? seed) ^ 0x2d17c5a1);
    const dustCount = Math.round(dirt * 18);
    for (let k = 0; k < dustCount; k++) {
      const mx = dice.one() * width;
      const my = dice.one() * height;
      const radius = Math.max(1.2, (0.015 + 0.03 * dice.one()) * Math.min(width, height));
      const reach = Math.ceil(radius * 1.4);
      const gain = (0.012 + 0.02 * dice.one()) * dirt;
      for (let dy = -reach; dy <= reach; dy++) {
        const py = Math.round(my) + dy;
        if (py < 0 || py >= height) continue;
        for (let dx = -reach; dx <= reach; dx++) {
          const px = Math.round(mx) + dx;
          if (px < 0 || px >= width) continue;
          const r = Math.hypot(dx, dy) / radius;
          if (r > 1.4) continue;
          const ring = Math.exp(-Math.pow((r - 0.85) / 0.25, 2));
          const dst = (py * width + px) * bandCount;
          for (let b = 0; b < bandCount; b++) {
            const add = meanByBand[b]! * gain * ring * 6;
            out[dst + b]! += add;
            defectEnergy += add;
          }
        }
      }
    }
  }

  return { radiance: out, ghostCount: atlas?.pairs.length ?? 0, ghostEnergy, veilingEnergy, defectEnergy };
}
