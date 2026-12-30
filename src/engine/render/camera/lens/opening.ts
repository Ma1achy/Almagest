import type { Millimetres } from '../../../../core/units';
import { buildIrisGeometry, evaluateIrisTransmittance, type IrisGeometry } from './iris';
import { stopRadiusForFNumberMm, traceParaxialLens } from './paraxial';
import type { LensPrescription } from './prescription';
import { prepareRayTraceContext } from './raytrace';
import { cameraBandSpectralWeights } from './wave';
import { DEFAULT_VISIBLE_BANDS, type LightBand } from '../capture/input';

export const sevenBands = (bands: readonly LightBand[]) => cameraBandSpectralWeights(bands, 7);

export function lensIris(lens: LensPrescription, fNumber: number) {
  const paraxial = traceParaxialLens(lens.surfaces);
  const active = Math.max(paraxial.wideOpenFNumber, fNumber);
  const stopRadiusMm = stopRadiusForFNumberMm(paraxial, active);
  return { paraxial, stopRadiusMm, iris: buildIrisGeometry(lens.iris, 2 * active * stopRadiusMm, active, paraxial.wideOpenFNumber) };
}

export function lensOpening(
  lens: LensPrescription,
  fNumber: number,
  bands: readonly LightBand[] = DEFAULT_VISIBLE_BANDS,
) {
  const { paraxial, stopRadiusMm, iris } = lensIris(lens, fNumber);
  const spectrum = sevenBands(bands).map(sample => ({
    ...sample,
    context: prepareRayTraceContext(lens.surfaces, sample.wavelengthNm, paraxial.sensorZMm),
  }));
  return { paraxial, iris, spectrum, pupilRadiusMm: stopRadiusMm * paraxial.stopToEntranceMag };
}

export type LensOpening = ReturnType<typeof lensOpening>;

export function irisPower(iris: IrisGeometry, xMm: Millimetres, yMm: Millimetres, cellMm: Millimetres): number {
  const amplitude = evaluateIrisTransmittance(iris, xMm, yMm, cellMm);
  return amplitude * amplitude;
}
