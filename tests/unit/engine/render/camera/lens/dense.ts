import { sensorPitchMm } from '../../../../../../src/engine/render/camera/capture/focus';
import { lensOpening } from '../../../../../../src/engine/render/camera/lens/opening';
import { focusedSensorZMm } from '../../../../../../src/engine/render/camera/lens/paraxial';
import type { LensPrescription } from '../../../../../../src/engine/render/camera/lens/prescription';
import { pupilIntegral, type SourcePosition } from '../../../../../../src/engine/render/camera/lens/pupil-integral';

export function dense(lens: LensPrescription, width: number, height: number, arcsec: number, fNumber: number,
  focusM: number, point: SourcePosition, side = 128) {
  const opening = lensOpening(lens, fNumber);
  const p = opening.paraxial;
  const z = focusedSensorZMm(lens.surfaces, p, focusM);
  const exitDistanceMm = z - p.exitPupilZMm;
  const detector = {
    centerXPx: (width - 1) / 2, centerYPx: (height - 1) / 2,
    pitchMm: sensorPitchMm(lens.nominalFocalLengthMm, arcsec),
    exitDistanceMm, travelMm: z - p.sensorZMm,
    imageScaleMm: p.effectiveFocalLengthMm * exitDistanceMm / (p.sensorZMm - p.exitPupilZMm),
  };
  return pupilIntegral(opening, detector, point, side, true);
}
