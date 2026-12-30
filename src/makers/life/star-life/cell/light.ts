import { planckPerM } from '../../../../core/physics/light/planck';
import { ASTROPHAGE_CELL, driveLobePerSr, type CellKind } from '../constants';

// source: design and ticket 103: black, opaque and throwing nothing back at every wavelength but the drive's own line, where it takes nothing
export function takenShare(wavelengthUm: number, cell: CellKind = ASTROPHAGE_CELL): 0 | 1 {
  const lineUm = cell.driveLineWavelengthM * 1e6;
  return Math.abs(wavelengthUm - lineUm) <= lineUm * cell.driveLineWidthRatio / 2 ? 0 : 1;
}

export const transmittedAtWavelength = (incidentFlux: number, wavelengthUm: number, coverShare: number): number =>
  incidentFlux * (1 - Math.min(1, Math.max(0, coverShare)) * takenShare(wavelengthUm));

// source: Kirchhoff, what takes in all gives off as a black body, at the warmth of the shell
export const warmthRadiance = (wavelengthUm: number, coverShare: number, cell: CellKind = ASTROPHAGE_CELL): number =>
  Math.min(1, Math.max(0, coverShare)) * takenShare(wavelengthUm, cell) * planckPerM(wavelengthUm * 1e-6, cell.shellTemperatureK);

export const lineIntensityWSr = (linePowerW: number, fromDriveFaceCosine: number): number =>
  linePowerW * driveLobePerSr(Math.min(1, Math.max(-1, fromDriveFaceCosine)));
