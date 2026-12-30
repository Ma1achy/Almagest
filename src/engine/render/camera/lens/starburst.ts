import type { Millimetres, Radians } from '../../../../core/units';
import { ARCSEC_PER_RADIAN, DEFAULT_VISIBLE_BANDS, type LightBand } from '../capture/input';
import { buildIrisGeometry, evaluateIrisTransmittance } from './iris';
import type { LensPrescription } from './prescription';
import { analyzeLensOptics } from './raytrace';
import { cameraBandSpectralWeights, computeWavePsf, convolvePsfWithDisc, type WavePsfResult } from './wave';

export interface CameraStarburstOptions {
  readonly fNumber: number;
  readonly pixelScaleArcsec: number;
  readonly bands?: readonly LightBand[];
  readonly gridSize?: number;
  readonly outputSize?: number;
  readonly defocusDioptres?: number;
  readonly fieldX?: number;
  readonly fieldY?: number;
  readonly sourceAngularDiameterRad?: Radians;
}

export interface CameraStarburstKernel {
  readonly psf: WavePsfResult;
  readonly pupilDiameterMm: Millimetres;
  readonly windowMm: Millimetres;
  readonly bladeCount: number;
  readonly isStoppedDown: boolean;
}

const starburstCache = new Map<string, CameraStarburstKernel>();

export function buildCameraStarburstKernel(
  prescription: LensPrescription,
  options: CameraStarburstOptions,
): CameraStarburstKernel {
  const bands = options.bands ?? DEFAULT_VISIBLE_BANDS;
  const gridSize = options.gridSize ?? 256;
  const outputSize = options.outputSize ?? 129;
  const defocusD = options.defocusDioptres ?? 0;
  const fieldX = options.fieldX ?? 0;
  const fieldY = options.fieldY ?? 0;
  const sourceDiamRad = options.sourceAngularDiameterRad ?? 0;

  const key = [
    prescription.id,
    prescription.surfaces.length,
    prescription.iris.bladeCount,
    prescription.iris.bladeRadiusRatio,
    prescription.iris.turnDeg,
    prescription.iris.bladeErrorFrac,
    prescription.iris.seed,
    prescription.iris.dustCount,
    prescription.iris.scratchCount,
    options.fNumber.toFixed(3),
    options.pixelScaleArcsec.toFixed(4),
    gridSize,
    outputSize,
    defocusD.toFixed(4),
    fieldX.toFixed(3),
    fieldY.toFixed(3),
    sourceDiamRad.toFixed(5),
    bands.map(b => `${b.wavelengthUm.toFixed(4)}:${b.fractionalBandwidth.toFixed(3)}`).join(','),
  ].join('|');

  const cached = starburstCache.get(key);
  if (cached) return cached;

  const derived = analyzeLensOptics(prescription, options.fNumber);
  const eflMm = prescription.surfaces.length > 0 ? derived.paraxial.effectiveFocalLengthMm : prescription.nominalFocalLengthMm;
  const wideOpen = prescription.surfaces.length > 0 ? derived.paraxial.wideOpenFNumber : prescription.fNumberRange[0];
  const fNumber = Math.max(wideOpen, options.fNumber);
  const pupilDiameterMm = eflMm / fNumber;
  const pupilRadiusMm = pupilDiameterMm * 0.5;
  const windowMm = Math.max(pupilDiameterMm * 1.45, 0.5);
  const duMm = windowMm / gridSize;
  const half = gridSize >> 1;

  const irisGeom = buildIrisGeometry(
    prescription.iris,
    eflMm,
    fNumber,
    wideOpen,
    derived.paraxial.obstructionRatio,
    derived.catEye,
    fieldX,
    fieldY,
  );

  const n2 = gridSize * gridSize;
  const amplitude = new Float32Array(n2);
  const idealAmplitude = new Float32Array(n2);
  const opdUm = new Float32Array(n2);

  const stopRatio = wideOpen / fNumber;
  const saWaveUm = derived.sphericalRimStrength * 0.35 * Math.pow(stopRatio, 4);
  const mouldAmp = derived.mouldRingAmplitudeUm;
  const mouldCycles = derived.mouldRingCycles;

  for (let y = 0; y < gridSize; y++) {
    const yMm = (y - half + 0.5) * duMm;
    const row = y * gridSize;
    for (let x = 0; x < gridSize; x++) {
      const xMm = (x - half + 0.5) * duMm;
      const rMm = Math.hypot(xMm, yMm);
      const idx = row + x;
      const idealT = Math.max(0, Math.min(1, 0.5 + (pupilRadiusMm - rMm) / Math.max(duMm, 1e-6)));
      idealAmplitude[idx] = idealT * idealT * (3 - 2 * idealT);
      const amp = evaluateIrisTransmittance(irisGeom, xMm, yMm, duMm);
      amplitude[idx] = amp;
      if (amp > 0) {
        const rho = Math.min(1.1, rMm / Math.max(1e-6, pupilRadiusMm));
        const rho2 = rho * rho;
        let w = 0.5 * defocusD * rMm * rMm;
        if (Math.abs(saWaveUm) > 1e-5) {
          w += saWaveUm * Math.sqrt(5) * (6 * rho2 * rho2 - 6 * rho2 + 1);
        }
        if (mouldAmp > 1e-5 && mouldCycles > 0) {
          w += mouldAmp * Math.cos(2 * Math.PI * mouldCycles * rho2);
        }
        opdUm[idx] = w;
      }
    }
  }

  const lcaDioptreSpan = (derived.longitudinalChromaticMm / Math.max(1, eflMm * eflMm)) * 1000 * stopRatio * stopRatio;
  const chromaticDefocusDioptres = Math.abs(lcaDioptreSpan) > 1e-5
    ? (wavelengthNm: number) => lcaDioptreSpan * ((587.56 - wavelengthNm) / 170.14)
    : undefined;

  const pixelAngleRad = options.pixelScaleArcsec / ARCSEC_PER_RADIAN;
  const weights = cameraBandSpectralWeights(bands, 14, 400, 700);
  let psf = computeWavePsf(
    {
      gridSize,
      windowMm,
      amplitude,
      idealAmplitude,
      opdUm,
      chromaticDefocusDioptres,
    },
    {
      wavelengths: weights,
      outputSize,
      outputAngularStepRad: pixelAngleRad,
      circularTaper: true,
      extendAsymptoticWings: true,
      referenceWavelengthNm: 550,
    },
  );

  if (sourceDiamRad > 0) {
    const discRadiusPx = (0.5 * sourceDiamRad) / Math.max(1e-9, pixelAngleRad);
    if (discRadiusPx > 0.35) {
      psf = {
        ...psf,
        rgb: convolvePsfWithDisc(psf.rgb, psf.size, discRadiusPx),
      };
    }
  }

  const result: CameraStarburstKernel = {
    psf,
    pupilDiameterMm,
    windowMm,
    bladeCount: prescription.iris.bladeCount,
    isStoppedDown: irisGeom.blades.length > 0,
  };
  if (starburstCache.size > 32) starburstCache.clear();
  starburstCache.set(key, result);
  return result;
}
