// source: method after Engiscope (Gray Crawford, 2026, graycrawford.com/engiscope): one wave through pupil, lids and lashes in 14 colours of equal energy, laid on the angles of the shortest, then the glare function
import { linearSrgb, observer, xyzToRgb } from '../../../../../core/physics/light/cie';
import type { CandelaPerM2, Degrees, Millimetres, UnitInterval } from '../../../../../core/units';
import type { Rgb } from './record';

export const EYE_COLOURS = 14;
export const EYE_PASSES = EYE_COLOURS / 2;
export const QUICK_PASSES = 3;
const SHORTEST_NM = 400, LONGEST_NM = 700;
export const FINEST_COLOUR_MM = SHORTEST_NM * 1e-6;

// source: Watson & Yellott (2012), Journal of Vision 12(10):12, unified formula; 60 degree field, both eyes
export function pupilDiameterMm(luminanceCdM2: CandelaPerM2, ageYears: number, fieldDeg2 = 2827): Millimetres {
  const flux = (Math.max(1e-8, luminanceCdM2) * fieldDeg2 / 846) ** 0.41;
  const standard = 7.75 - 5.75 * (flux / (flux + 2));
  return Math.min(8.5, Math.max(1.5, standard + (ageYears - 28.58) * (0.021323 - 0.0095623 * standard)));
}

// source: Thibos et al. (1992), Applied Optics 31(19), 0 D near 590 nm
export const chromaticDefocusD = (wavelengthNm: number) => 1.68524 - 633.46 / (wavelengthNm - 214.102);

// source: CIE total glare function (Vos & van den Berg 1999, CIE 135/1), per steradian, 0.1 to 100 degrees
export function glarePerSr(angleDeg: Degrees, ageYears: number, pigment: number): number {
  const [cube, square, single, flat] = glareTerms(ageYears, pigment);
  return cube / angleDeg ** 3 + square / angleDeg ** 2 + single / angleDeg + flat;
}
export function glareTerms(ageYears: number, pigment: number): readonly [number, number, number, number] {
  const age = 1 + (ageYears / 62.5) ** 4;
  return [10, 5 * age, 0.1 * pigment * age, 0.0025 * pigment];
}

export function glareShare(fromDeg: Degrees, toDeg: Degrees, ageYears: number, pigment: number): UnitInterval {
  const steps = 240, step = Math.log(toDeg / fromDeg) / steps;
  let sum = 0;
  for (let i = 0; i < steps; i++) {
    const deg = fromDeg * Math.exp((i + 0.5) * step), rad = (deg * Math.PI) / 180;
    const ramp = Math.min(1, Math.max(0, (deg - 0.1) / 0.2));
    sum += glarePerSr(deg, ageYears, pigment) * ramp * 2 * Math.PI * Math.sin(rad) * rad * step;
  }
  return sum;
}

export interface EyeColour {
  readonly wavelengthNm: number;
  readonly xyz: Rgb;
  readonly defocusD: number;
}

export function eyeColours(count = EYE_COLOURS): { readonly colours: readonly EyeColour[]; readonly white: Rgb } {
  const seen = Array.from({ length: count }, (_, i) => SHORTEST_NM + ((i + 0.5) * (LONGEST_NM - SHORTEST_NM)) / count).map(wavelengthNm => ({ wavelengthNm, xyz: observer(wavelengthNm) }));
  const sum = (axis: number) => seen.reduce((total, colour) => total + colour.xyz[axis]!, 0), luminous = sum(1);
  return {
    colours: seen.map(({ wavelengthNm, xyz: [x, y, z] }) => ({ wavelengthNm, defocusD: chromaticDefocusD(wavelengthNm), xyz: [x / luminous, y / luminous, z / luminous] })),
    white: xyzToRgb([sum(0) / luminous, 1, sum(2) / luminous]),
  };
}

export const toBalancedRgb = (white: Rgb) => linearSrgb.map((row, c) => row.map(x => x / white[c]!));
