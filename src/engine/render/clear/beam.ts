import { each } from '../../../core/math/geometry/components';
import { fresnel } from '../../../core/physics/light/fresnel.twin';
import { finiteColumn } from '../../../makers/shared/light/sources/air-path';
import type { ClearOpticalRecord } from './contract';
import { snellBend } from './optics';

export function directBeam(record: ClearOpticalRecord, thicknessM: number, angleDeg: number, interfaces: 1 | 2) {
  const { refractiveIndex, absorptionPerM, scatteringPerM } = record;
  const angleRad = angleDeg * Math.PI / 180;
  // source: Snell's law, direct beam through a plane layer, with one Fresnel loss at each crossed face.
  const cosI = Math.cos(angleRad);
  const sinI = Math.sin(angleRad);
  const bend = snellBend([sinI, 0, -cosI], [0, 0, 1], 1 / refractiveIndex);
  const pathLengthM = thicknessM / bend.cosTransmitted;
  const surfaceReflectance = fresnel(cosI, refractiveIndex);
  const surfaceShare = (1 - surfaceReflectance) ** interfaces;
  const opticalDepth = each(c => (absorptionPerM[c]! + scatteringPerM[c]!) * pathLengthM);
  const beamTransmittance = each(c => surfaceShare * finiteColumn(opticalDepth[c]!, 1, 0).trans);
  return {
    thicknessM, angleDeg, pathLengthM, surfaceReflectance, beamTransmittance, opticalDepth,
    absorptionPerM, scatteringPerM, refractiveIndex,
    criticalAngleDeg: Math.asin(1 / refractiveIndex) * 180 / Math.PI,
    lateralShiftM: thicknessM * sinI - pathLengthM * cosI * bend.direction[0],
  };
}

export const beamUnits = {
  thicknessM: 'm', pathLengthM: 'm', lateralShiftM: 'm', angleDeg: 'deg', criticalAngleDeg: 'deg',
  surfaceReflectance: 'share', beamTransmittance: 'share', absorptionPerM: '1/m', scatteringPerM: '1/m',
  opticalDepth: 'neper', wavelengthsUm: 'um',
};
