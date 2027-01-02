import type { LensDesignRecord } from './records';
import type { LensPrescription } from '../lens/prescription';
import { analyzeLensOptics } from '../lens/raytrace';
import { LENS_PRESCRIPTIONS } from '../lens/tables';

export const CLEAN_LENS_CONDITION = { dirt: 0, scratches: 0 } as const;

export function lensDesignFromPrescription(prescription: LensPrescription): LensDesignRecord {
  const derived = analyzeLensOptics(prescription);
  const { bladeCount, bladeRadiusRatio, turnDeg } = prescription.iris;
  const curvature = Number.isFinite(bladeRadiusRatio) && bladeRadiusRatio > 0
    ? Math.max(0, Math.min(1, 1 / bladeRadiusRatio))
    : 0;
  const hasCatEye = derived.catEye.frontRadiusRatio > 0;
  return {
    id: prescription.id,
    name: prescription.name,
    focalLengthMm: Number(derived.paraxial.effectiveFocalLengthMm.toFixed(2)),
    fNumberRange: [Number(derived.paraxial.wideOpenFNumber.toFixed(2)), prescription.fNumberRange[1]],
    transmission: derived.transmission,
    ...(bladeCount >= 3 ? { blades: { count: bladeCount, curvature, turnDeg } } : {}),
    surfaces: prescription.surfaces,
    breathing: derived.breathing,
    ...(hasCatEye ? { catEye: derived.catEye } : {}),
    swirl: derived.swirl,
    vignettingStops: derived.vignettingStops,
    lateralChromaticUm: derived.lateralChromaticUm,
    aberrationUm: Math.abs(derived.longitudinalSphericalMm) * 1000,
    condition: CLEAN_LENS_CONDITION,
  };
}

export const LENS_DESIGNS: Readonly<Record<string, LensDesignRecord>> = {
  ideal: {
    id: 'ideal',
    name: 'Ideal lens',
    focalLengthMm: 50,
    fNumberRange: [1.4, 22],
    transmission: 1,
    surfaces: [],
    breathing: 0,
    swirl: 0,
    vignettingStops: 0,
    condition: CLEAN_LENS_CONDITION,
  },
  ...Object.fromEntries(
    Object.entries(LENS_PRESCRIPTIONS).map(([id, prescription]) => [id, lensDesignFromPrescription(prescription)]),
  ),
};
