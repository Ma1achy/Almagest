/** What the air takes from light on its way down: molecules, ozone and haze, by wavelength, height of the place and height in the sky. */
import { WAVES, DEG, curve, spectrum, type Spectrum } from '../light';
import { exp, pow, sin, cos } from '../../universe/det';

export interface Air {
  /** Height of the place above the sea, m. */
  heightM: number;
  /** Haze: optical depth straight up at 550 nm, at this place. Clean mountain .03, clean country .1, hazy .3. */
  haze: number;
  /** How haze falls with wavelength: 1.3 fine, 0.3 dust. */
  angstrom?: number;
  /** Thin cloud, optical depth straight up, the same at every wavelength. */
  cloud?: number;
}
/** Haze of an ordinary clear night by height: .1 at sea level, falling e-fold in 1.5 km (Hayes and Latham 1975 use that scale; .1 is ours). */
export const usualHaze = (heightM: number) => Math.max(.02, .1 * exp(-heightM / 1500));

/** Ozone's Chappuis band, 1e-21 cm2 (from memory, good to some 10 %). */
const ozone = curve([[430, 0], [450, .17], [480, .7], [500, 1.2], [525, 2.1], [550, 3.3], [575, 4.7], [602, 5.1], [625, 4], [650, 2.5], [675, 1.6], [700, .87], [750, .4], [800, .15], [850, 0]]);
/** 300 Dobson units, molecules a cm2. */
const OZONE_COLUMN = 8.06e18;
const pressure = (heightM: number) => exp(-heightM / 7996);

export interface Depths { molecules: Spectrum; haze: Spectrum; ozone: Spectrum; all: Spectrum }
/** Optical depths straight up. Molecules: Hansen and Travis 1974. Water and oxygen bands beyond 680 nm are left out. */
export function depths(air: Air): Depths {
  const p = pressure(air.heightM), molecules = spectrum(nm => { const u = 1e6 / (nm * nm); return .008569 * u * u * (1 + .0113 * u + .00013 * u * u) * p; });
  const haze = spectrum(nm => air.haze * pow(nm / 550, -(air.angstrom ?? 1.3))), o3 = spectrum(nm => 1e-21 * ozone(nm) * OZONE_COLUMN);
  return { molecules, haze, ozone: o3, all: spectrum((_, i) => molecules[i]! + haze[i]! + o3[i]! + (air.cloud ?? 0)) };
}
/** Air masses toward a height in the sky (Kasten and Young 1989). Below the horizon: the horizon's. */
export function airMass(altDeg: number) {
  const a = Math.max(0, altDeg);
  return 1 / (sin(a * DEG) + .50572 * pow(a + 6.07995, -1.6364));
}
/** Share of light that comes through. */
export function transmission(d: Depths, mass: number): Spectrum { return d.all.map(t => exp(-t * mass)); }
/** Magnitudes lost for each air mass at a wavelength. */
export function extinction(d: Depths, nm: number) { return 1.0857362 * d.all[WAVES.indexOf(nm)]!; }

/** True height in the sky to the seen one, degrees (Saemundsson 1986). */
export function refracted(altDeg: number, heightM = 0) {
  if (altDeg < -1.5) return altDeg;
  const x = (altDeg + 10.3 / (altDeg + 5.11)) * DEG;
  return altDeg + 1.02 / 60 * cos(x) / sin(x) * pressure(heightM);
}
/** Median blur of a star straight up at 500 nm, arc seconds, by height of the place. OURS: 2.5 at sea level towards .75 on high, dry
 * mountains, after Racine 2005 (better with height; he fits .1 arc second scatter for observatories only). */
export const usualSeeing = (heightM: number) => .6 + 1.9 * exp(-heightM / 1300);
/** Blur lower in the sky and at another wavelength (Kolmogorov). */
export const seeingAt = (zenith500: number, mass: number, nm: number) => zenith500 * pow(mass, .6) * pow(nm / 500, -.2);
