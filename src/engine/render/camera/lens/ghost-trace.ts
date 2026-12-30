import type { Millimetres } from '../../../../core/units';
import { DEFAULT_VISIBLE_BANDS, type LightBand } from '../capture/input';
import { interfaceReflectance, lensAxialTransmission } from './coating';
import { stopRadiusForFNumberMm, traceParaxialLens } from './paraxial';
import type { LensPrescription } from './prescription';
import { prepareRayTraceContext, traceGhostRayWithContext } from './raytrace';
import { cameraBandSpectralWeights } from './wave';

export const GHOST_PATCH_SIZE = 40;
export const GHOST_FIELD_SAMPLES = 7;
export const GHOST_MAX_FIELD_RATIO = 1.32;

export interface TracedGhostSlice {
  readonly fieldRatio: number;
  readonly active: boolean;
  readonly xMinMm: Millimetres;
  readonly xMaxMm: Millimetres;
  readonly yHalfMm: Millimetres;
  readonly centroidXMm: Millimetres;
  readonly radiusMm: Millimetres;
  readonly totalEnergyRgb: readonly [number, number, number];
  readonly patchRgba: Float32Array;
  readonly patchIrisUv: Float32Array;
}

export interface TracedGhostPair {
  readonly bounceA: number;
  readonly bounceB: number;
  readonly meanEnergy: number;
  readonly slices: readonly TracedGhostSlice[];
}

export interface LensFlareAtlas {
  readonly prescriptionId: string;
  readonly fNumber: number;
  readonly wideOpenFNumber: number;
  readonly focalLengthMm: Millimetres;
  readonly sensorHalfDiagMm: Millimetres;
  readonly patchSize: number;
  readonly fieldCount: number;
  readonly maxFieldRatio: number;
  readonly pairs: readonly TracedGhostPair[];
  readonly veilCoeffRgb: readonly [number, number, number];
  readonly sourceHaloCoeffRgb: readonly [number, number, number];
}

const atlasCache = new Map<string, LensFlareAtlas>();

interface VertexSample {
  survived: boolean;
  xMm: number;
  yMm: number;
  uIris: number;
  vIris: number;
  weight: number;
}

function rasterizeTriangle(
  v0: VertexSample,
  v1: VertexSample,
  v2: VertexSample,
  pupilTriFrac: number,
  invTransmission: number,
  wR: number,
  wG: number,
  wB: number,
  xMin: number,
  xSpan: number,
  yHalf: number,
  patchSize: number,
  minAreaMm2: number,
  rgbOut: Float32Array,
  irisAccum: Float32Array,
  irisWeight: Float32Array,
): void {
  const e1x = v1.xMm - v0.xMm;
  const e1y = v1.yMm - v0.yMm;
  const e2x = v2.xMm - v0.xMm;
  const e2y = v2.yMm - v0.yMm;
  const area2 = e1x * e2y - e1y * e2x;
  const absArea = 0.5 * Math.abs(area2);
  if (!(absArea > 1e-12)) return;

  const avgWeight = (v0.weight + v1.weight + v2.weight) / 3;
  const triFlux = pupilTriFrac * avgWeight * invTransmission;
  const irrad = triFlux / Math.max(absArea, minAreaMm2);
  if (!(irrad > 1e-14)) return;

  const invXSpan = 1 / Math.max(1e-6, xSpan);
  const invYSpan = 1 / Math.max(1e-6, 2 * yHalf);

  const px0 = ((v0.xMm - xMin) * invXSpan) * patchSize;
  const py0 = ((v0.yMm + yHalf) * invYSpan) * patchSize;
  const px1 = ((v1.xMm - xMin) * invXSpan) * patchSize;
  const py1 = ((v1.yMm + yHalf) * invYSpan) * patchSize;
  const px2 = ((v2.xMm - xMin) * invXSpan) * patchSize;
  const py2 = ((v2.yMm + yHalf) * invYSpan) * patchSize;

  const bx0 = Math.max(0, Math.floor(Math.min(px0, px1, px2)));
  const bx1 = Math.min(patchSize - 1, Math.ceil(Math.max(px0, px1, px2)));
  const by0 = Math.max(0, Math.floor(Math.min(py0, py1, py2)));
  const by1 = Math.min(patchSize - 1, Math.ceil(Math.max(py0, py1, py2)));
  if (bx0 > bx1 || by0 > by1) return;

  const denom = (py1 - py2) * (px0 - px2) + (px2 - px1) * (py0 - py2);
  if (Math.abs(denom) < 1e-9) return;
  const invDen = 1 / denom;

  for (let py = by0; py <= by1; py++) {
    const cy = py + 0.5;
    const row = py * patchSize;
    for (let px = bx0; px <= bx1; px++) {
      const cx = px + 0.5;
      const b0 = ((py1 - py2) * (cx - px2) + (px2 - px1) * (cy - py2)) * invDen;
      const b1 = ((py2 - py0) * (cx - px2) + (px0 - px2) * (cy - py2)) * invDen;
      const b2 = 1 - b0 - b1;
      if (b0 < -1e-4 || b1 < -1e-4 || b2 < -1e-4) continue;

      const u = b0 * v0.uIris + b1 * v1.uIris + b2 * v2.uIris;
      const v = b0 * v0.vIris + b1 * v1.vIris + b2 * v2.vIris;
      const rIris = Math.hypot(u, v);
      const fringe = rIris > 0.84
        ? 1 + 0.22 * Math.exp(-Math.pow((rIris - 0.955) / 0.045, 2)) * (0.75 + 0.25 * Math.cos(24 * (1 - rIris)))
        : 1;
      const val = irrad * fringe;
      const idx = row + px;
      const o4 = idx * 4;
      rgbOut[o4]! += val * wR;
      rgbOut[o4 + 1]! += val * wG;
      rgbOut[o4 + 2]! += val * wB;
      rgbOut[o4 + 3] = 1;
      const wt = val * (wR + wG + wB);
      irisAccum[idx * 2]! += u * wt;
      irisAccum[idx * 2 + 1]! += v * wt;
      irisWeight[idx]! += wt;
    }
  }
}

function emptySlice(fieldRatio: number, patchSize: number): TracedGhostSlice {
  return {
    fieldRatio,
    active: false,
    xMinMm: 0,
    xMaxMm: 0,
    yHalfMm: 0,
    centroidXMm: 0,
    radiusMm: 0,
    totalEnergyRgb: [0, 0, 0],
    patchRgba: new Float32Array(patchSize * patchSize * 4),
    patchIrisUv: new Float32Array(patchSize * patchSize * 2),
  };
}

export function buildLensFlareAtlas(
  prescription: LensPrescription,
  fNumber: number,
  bands: readonly LightBand[] = DEFAULT_VISIBLE_BANDS,
  maxPairs = 20,
  rayGridN = 22,
  patchSize = GHOST_PATCH_SIZE,
): LensFlareAtlas {
  const surfaces = prescription.surfaces;
  const sensorHalfDiagMm = 0.5 * Math.hypot(prescription.sensorWidthMm, prescription.sensorHeightMm);
  if (surfaces.length < 2) {
    return {
      prescriptionId: prescription.id,
      fNumber,
      wideOpenFNumber: prescription.fNumberRange[0],
      focalLengthMm: prescription.nominalFocalLengthMm,
      sensorHalfDiagMm,
      patchSize,
      fieldCount: GHOST_FIELD_SAMPLES,
      maxFieldRatio: GHOST_MAX_FIELD_RATIO,
      pairs: [],
      veilCoeffRgb: [0, 0, 0],
      sourceHaloCoeffRgb: [0, 0, 0],
    };
  }

  const key = [
    prescription.id,
    surfaces.length,
    fNumber.toFixed(3),
    maxPairs,
    rayGridN,
    patchSize,
    prescription.iris.dustCount,
    prescription.iris.scratchCount,
    bands.map(b => b.wavelengthUm.toFixed(4)).join(','),
  ].join('|');
  const cached = atlasCache.get(key);
  if (cached) return cached;

  const paraxial = traceParaxialLens(surfaces, 587.56);
  const activeF = Math.max(paraxial.wideOpenFNumber, fNumber);
  const stopRadiusMm = stopRadiusForFNumberMm(paraxial, activeF);
  const enpRadiusMm = paraxial.effectiveFocalLengthMm / (2 * activeF);
  const transmission = Math.max(0.1, lensAxialTransmission(surfaces, 550));
  const invTransmission = 1 / transmission;
  const spectral = cameraBandSpectralWeights(bands, 7, 430, 660);

  const candidates: { bounceA: number; bounceB: number; estWeight: number }[] = [];
  let nPrev = 1.0;
  const axialReflBySurface = surfaces.map(s => {
    const nCurr = s.isStop || s.isMirror ? nPrev : s.glassIndex;
    const r = s.isStop || s.isMirror || s.coating === 'ideal'
      ? 0
      : (interfaceReflectance(nPrev, nCurr, 0.15, 450, s)
        + interfaceReflectance(nPrev, nCurr, 0.15, 550, s)
        + interfaceReflectance(nPrev, nCurr, 0.15, 650, s)) / 3;
    if (!s.isStop && !s.isMirror) nPrev = nCurr;
    return r;
  });

  const veilRgb: [number, number, number] = [0, 0, 0];
  for (let i = 1; i < surfaces.length; i++) {
    const rA = axialReflBySurface[i]!;
    if (!(rA > 1e-6)) continue;
    for (let j = 0; j < i; j++) {
      const rB = axialReflBySurface[j]!;
      if (!(rB > 1e-6)) continue;
      const prod = rA * rB;
      if (prod > 1e-9) {
        candidates.push({ bounceA: i, bounceB: j, estWeight: prod });
      }
    }
  }
  candidates.sort((a, b) => b.estWeight - a.estWeight);
  const chosen = candidates.slice(0, Math.min(candidates.length, maxPairs + 10));

  for (let wi = 0; wi < spectral.length; wi++) {
    const lam = spectral[wi]!.wavelengthNm;
    const [wR, wG, wB] = spectral[wi]!.rgbWeight;
    let np = 1.0;
    const rAtLam = surfaces.map(s => {
      const nc = s.isStop || s.isMirror ? np : s.glassIndex;
      const r = s.isStop || s.isMirror || s.coating === 'ideal' ? 0 : interfaceReflectance(np, nc, 0.25, lam, s);
      if (!s.isStop && !s.isMirror) np = nc;
      return r;
    });
    let twoBounceSum = 0;
    for (let i = 1; i < rAtLam.length; i++) {
      for (let j = 0; j < i; j++) twoBounceSum += rAtLam[i]! * rAtLam[j]!;
    }
    const dustScatter = prescription.iris.dustCount * 0.0008 + prescription.iris.scratchCount * 0.0012;
    const veilTerm = twoBounceSum * 0.14 + dustScatter;
    veilRgb[0] += veilTerm * wR;
    veilRgb[1] += veilTerm * wG;
    veilRgb[2] += veilTerm * wB;
  }

  const fieldRatios = Array.from(
    { length: GHOST_FIELD_SAMPLES },
    (_, k) => (k / Math.max(1, GHOST_FIELD_SAMPLES - 1)) * GHOST_MAX_FIELD_RATIO,
  );
  const stepMm = (2 * enpRadiusMm) / Math.max(1, rayGridN - 1);
  const pupilAreaMm2 = Math.PI * enpRadiusMm * enpRadiusMm;
  const pupilTriFrac = (0.5 * stepMm * stepMm) / Math.max(1e-9, pupilAreaMm2);
  const startZ = paraxial.entrancePupilZMm - 50;
  const maxSensorReachMm = sensorHalfDiagMm * 2.4;

  const tracedPairs: TracedGhostPair[] = [];
  const haloCoreMm = Math.max(1, sensorHalfDiagMm * 0.14);
  // source: Moffat/Cauchy integral 2*pi*core^2 for 1/(1+(r/core)^2)^1.5 forward micro-scatter
  const haloAreaNorm = 2 * Math.PI * haloCoreMm * haloCoreMm;
  const sourceHaloRgb: [number, number, number] = [
    (veilRgb[0] * 0.04) / haloAreaNorm,
    (veilRgb[1] * 0.04) / haloAreaNorm,
    (veilRgb[2] * 0.04) / haloAreaNorm,
  ];

  const rayContexts = spectral.map(sp => prepareRayTraceContext(surfaces, sp.wavelengthNm, paraxial.sensorZMm));

  for (const cand of chosen) {
    const slices: TracedGhostSlice[] = [];
    let pairEnergySum = 0;
    let activeSlices = 0;

    for (let fi = 0; fi < fieldRatios.length; fi++) {
      const h = fieldRatios[fi]!;
      const fieldRad = Math.atan((h * sensorHalfDiagMm) / Math.max(1, paraxial.effectiveFocalLengthMm));
      const sinF = Math.sin(fieldRad);
      const cosF = Math.cos(fieldRad);
      const tanF = sinF / Math.max(1e-6, cosF);

      const vertsByWave: VertexSample[][] = [];
      let minX = Infinity;
      let maxX = -Infinity;
      let maxAbsY = 0;
      let survivedTotal = 0;
      let sumX = 0;

      for (let wi = 0; wi < spectral.length; wi++) {
        const ctx = rayContexts[wi]!;
        const grid = new Array<VertexSample>(rayGridN * rayGridN);
        for (let iy = 0; iy < rayGridN; iy++) {
          const py = -enpRadiusMm + iy * stepMm;
          for (let ix = 0; ix < rayGridN; ix++) {
            const px = -enpRadiusMm + ix * stepMm;
            const rNorm2 = (px * px + py * py) / Math.max(1e-9, enpRadiusMm * enpRadiusMm);
            if (rNorm2 > 1.04) {
              grid[iy * rayGridN + ix] = { survived: false, xMm: 0, yMm: 0, uIris: 0, vIris: 0, weight: 0 };
              continue;
            }
            const hit = traceGhostRayWithContext(
              ctx,
              cand.bounceA,
              cand.bounceB,
              px - 50 * tanF,
              py,
              startZ,
              sinF,
              0,
              cosF,
              stopRadiusMm,
            );
            if (hit.survived && Math.hypot(hit.sensorXMm, hit.sensorYMm) < maxSensorReachMm * 3) {
              const u = hit.irisUMm / Math.max(1e-6, stopRadiusMm);
              const v = hit.irisVMm / Math.max(1e-6, stopRadiusMm);
              grid[iy * rayGridN + ix] = {
                survived: true,
                xMm: hit.sensorXMm,
                yMm: hit.sensorYMm,
                uIris: u,
                vIris: v,
                weight: hit.weight,
              };
              if (hit.sensorXMm < minX) minX = hit.sensorXMm;
              if (hit.sensorXMm > maxX) maxX = hit.sensorXMm;
              const ay = Math.abs(hit.sensorYMm);
              if (ay > maxAbsY) maxAbsY = ay;
              sumX += hit.sensorXMm;
              survivedTotal++;
            } else {
              grid[iy * rayGridN + ix] = { survived: false, xMm: 0, yMm: 0, uIris: 0, vIris: 0, weight: 0 };
            }
          }
        }
        vertsByWave.push(grid);
      }

      if (survivedTotal < 12 || !(maxX > minX) || !(maxAbsY > 1e-3)) {
        slices.push(emptySlice(h, patchSize));
        continue;
      }

      const rawSpanX = maxX - minX;
      const rawSpanY = 2 * maxAbsY;
      if (Math.max(rawSpanX, rawSpanY) > sensorHalfDiagMm * 4.5) {
        const areaMm2 = Math.max(1, rawSpanX * rawSpanY);
        const contrib = (cand.estWeight * invTransmission) / (areaMm2 * fieldRatios.length);
        veilRgb[0] += contrib * (sensorHalfDiagMm * sensorHalfDiagMm * 0.5);
        veilRgb[1] += contrib * (sensorHalfDiagMm * sensorHalfDiagMm * 0.5);
        veilRgb[2] += contrib * (sensorHalfDiagMm * sensorHalfDiagMm * 0.5);
        slices.push(emptySlice(h, patchSize));
        continue;
      }

      const padX = Math.max(0.15, rawSpanX * 0.08);
      const padY = Math.max(0.15, maxAbsY * 0.08);
      const xMinMm = minX - padX;
      const xMaxMm = maxX + padX;
      const yHalfMm = maxAbsY + padY;
      const xSpan = xMaxMm - xMinMm;
      const texelAreaMm2 = (xSpan / patchSize) * ((2 * yHalfMm) / patchSize);
      const minAreaMm2 = Math.max(texelAreaMm2 * 1.15, 0.015);

      const patchRgba = new Float32Array(patchSize * patchSize * 4);
      const irisAccum = new Float32Array(patchSize * patchSize * 2);
      const irisWeight = new Float32Array(patchSize * patchSize);

      for (let wi = 0; wi < spectral.length; wi++) {
        const [wR, wG, wB] = spectral[wi]!.rgbWeight;
        const grid = vertsByWave[wi]!;
        for (let iy = 0; iy < rayGridN - 1; iy++) {
          for (let ix = 0; ix < rayGridN - 1; ix++) {
            const v00 = grid[iy * rayGridN + ix]!;
            const v10 = grid[iy * rayGridN + ix + 1]!;
            const v01 = grid[(iy + 1) * rayGridN + ix]!;
            const v11 = grid[(iy + 1) * rayGridN + ix + 1]!;
            if (v00.survived && v10.survived && v11.survived) {
              rasterizeTriangle(
                v00, v10, v11, pupilTriFrac, invTransmission, wR, wG, wB,
                xMinMm, xSpan, yHalfMm, patchSize, minAreaMm2, patchRgba, irisAccum, irisWeight,
              );
            }
            if (v00.survived && v11.survived && v01.survived) {
              rasterizeTriangle(
                v00, v11, v01, pupilTriFrac, invTransmission, wR, wG, wB,
                xMinMm, xSpan, yHalfMm, patchSize, minAreaMm2, patchRgba, irisAccum, irisWeight,
              );
            }
          }
        }
      }

      const patchIrisUv = new Float32Array(patchSize * patchSize * 2);
      const tempRgba = new Float32Array(patchRgba.length);
      for (let py = 0; py < patchSize; py++) {
        const row = py * patchSize;
        for (let px = 0; px < patchSize; px++) {
          const l = Math.max(0, px - 1);
          const r = Math.min(patchSize - 1, px + 1);
          const o = (row + px) * 4;
          const ol = (row + l) * 4;
          const or = (row + r) * 4;
          for (let c = 0; c < 3; c++) {
            tempRgba[o + c] = 0.18 * patchRgba[ol + c]! + 0.64 * patchRgba[o + c]! + 0.18 * patchRgba[or + c]!;
          }
          tempRgba[o + 3] = patchRgba[o + 3]!;
        }
      }
      const energy: [number, number, number] = [0, 0, 0];
      for (let py = 0; py < patchSize; py++) {
        const u = Math.max(0, py - 1) * patchSize;
        const m = py * patchSize;
        const d = Math.min(patchSize - 1, py + 1) * patchSize;
        for (let px = 0; px < patchSize; px++) {
          const i = m + px;
          const o = i * 4;
          const ou = (u + px) * 4;
          const od = (d + px) * 4;
          for (let c = 0; c < 3; c++) {
            const v = 0.18 * tempRgba[ou + c]! + 0.64 * tempRgba[o + c]! + 0.18 * tempRgba[od + c]!;
            patchRgba[o + c] = v;
            energy[c] = energy[c]! + v * texelAreaMm2;
          }
          const wt = irisWeight[i]!;
          if (wt > 1e-18) {
            patchIrisUv[i * 2] = irisAccum[i * 2]! / wt;
            patchIrisUv[i * 2 + 1] = irisAccum[i * 2 + 1]! / wt;
          }
        }
      }

      const eMean = (energy[0] + energy[1] + energy[2]) / 3;
      if (eMean > 1e-11) {
        activeSlices++;
        pairEnergySum += eMean;
        slices.push({
          fieldRatio: h,
          active: true,
          xMinMm,
          xMaxMm,
          yHalfMm,
          centroidXMm: sumX / survivedTotal,
          radiusMm: 0.5 * Math.max(rawSpanX, rawSpanY),
          totalEnergyRgb: energy,
          patchRgba,
          patchIrisUv,
        });
      } else {
        slices.push(emptySlice(h, patchSize));
      }
    }

    if (activeSlices > 0) {
      tracedPairs.push({
        bounceA: cand.bounceA,
        bounceB: cand.bounceB,
        meanEnergy: pairEnergySum / activeSlices,
        slices,
      });
    }
  }

  tracedPairs.sort((a, b) => b.meanEnergy - a.meanEnergy);
  const atlas: LensFlareAtlas = {
    prescriptionId: prescription.id,
    fNumber: activeF,
    wideOpenFNumber: paraxial.wideOpenFNumber,
    focalLengthMm: paraxial.effectiveFocalLengthMm,
    sensorHalfDiagMm,
    patchSize,
    fieldCount: GHOST_FIELD_SAMPLES,
    maxFieldRatio: GHOST_MAX_FIELD_RATIO,
    pairs: tracedPairs.slice(0, maxPairs),
    veilCoeffRgb: veilRgb,
    sourceHaloCoeffRgb: sourceHaloRgb,
  };
  if (atlasCache.size > 24) atlasCache.clear();
  atlasCache.set(key, atlas);
  return atlas;
}
