import type { VapourRecord } from '../../../../core/physics/matter/vapour';

const DEG = 180 / Math.PI;
const unit = (x: number) => Math.min(1, Math.max(-1, x));

export type Index = readonly [at450nm: number, at550nm: number, at650nm: number];

// source: cloud/planet-weather drops.rs FLUIDS; iron mirrors and has no bow.
export const LIQUID_INDEX: Readonly<Record<VapourRecord['name'], Index>> = {
  water: [1.3390, 1.3345, 1.3312],
  methane: [1.284, 1.279, 1.276],
  ammonia: [1.345, 1.340, 1.337],
  silicate: [1.580, 1.570, 1.565],
};

// source: Warren 1984, Appl. Opt. 23, 1206, ice Ih at 450, 550 and 650 nm.
export const ICE_INDEX: Index = [1.3162, 1.3110, 1.3080];

// source: cloud/planet-weather drops.rs Fluid::bow (Descartes and Newton): the ray of least turning after k mirrorings.
export function bowAngleDeg(k: 1 | 2, n: number): number | undefined {
  if (n <= 1 || n * n >= (k + 1) * (k + 1)) return undefined;
  const i = Math.acos(Math.sqrt((n * n - 1) / (k * (k + 2))));
  const r = Math.asin(Math.sin(i) / n);
  return Math.abs((k * Math.PI + 2 * i - 2 * (k + 1) * r) * DEG - 180);
}

// source: least deviation through a prism of apex A, D = 2 asin(n sin(A/2)) - A (Greenler 1980, Rainbows, Halos and Glories).
export function prismDeviationDeg(n: number, apexDeg: number): number | undefined {
  const s = n * Math.sin(apexDeg / 2 / DEG);
  return s >= 1 ? undefined : 2 * Math.asin(s) * DEG - apexDeg;
}

// source: Bravais 1847, a plate's sun dog stands where the least deviation is found with the index of rays slanted by the sun's height h.
export function parhelionAzimuthDeg(n: number, sunElevationDeg: number): number | undefined {
  const h = sunElevationDeg / DEG, cos = Math.cos(h);
  const slanted = Math.sqrt(Math.max(0, n * n - Math.sin(h) ** 2)) / cos;
  return prismDeviationDeg(slanted, 60);
}

// source: Greenler 1980: light in at the top of a plate and out at a side; none leaves above some 32 degrees of sun.
export function circumzenithalElevationDeg(n: number, sunElevationDeg: number): number | undefined {
  const cos = Math.cos(sunElevationDeg / DEG), s = n * n - cos * cos;
  return s > 1 ? undefined : Math.asin(Math.sqrt(s)) * DEG;
}

// source: Airy 1835, the first dark ring of light bent round a disc of radius r: sin(angle) = 0.61 wavelength / r.
export const coronaRadiusDeg = (radiusUm: number, wavelengthUm = 0.55): number =>
  Math.asin(unit(0.61 * wavelengthUm / radiusUm)) * DEG;

// source: Laven 2003, Appl. Opt. 42, 436: the first bright ring of the glory lies near 2.4 / size parameter rad (size parameter 2 pi r / wavelength).
export const gloryRadiusDeg = (radiusUm: number, wavelengthUm = 0.55): number =>
  2.4 * wavelengthUm / (2 * Math.PI * radiusUm) * DEG;

// source: Ciddor 1996 as used in cloud/planet-effects optics.rs Warm::bend: (n - 1) = 2.77e-4 for air at 288 K and 101325 Pa, growing with density.
export const refractivity = (pressurePa: number, temperatureK: number): number =>
  2.77e-4 * (pressurePa / 101325) * (288 / temperatureK);

// source: Bennett 1982, refraction at the horizon 34 arcminutes in that air; dispersion between 532 and 656 nm is 0.9 % of n - 1 (Ciddor 1996).
export const greenFlashArcSec = (pressurePa: number, temperatureK: number): number =>
  34 * 60 * (refractivity(pressurePa, temperatureK) / refractivity(101325, 288)) * 0.009;

// source: grazing rays turn back off a warm film when they meet it flatter than sqrt(2 dn), dn = (n - 1) dT / T.
export const mirageAngleDeg = (pressurePa: number, airK: number, excessK: number): number =>
  excessK <= 0 ? 0 : Math.sqrt(2 * refractivity(pressurePa, airK) * excessK / airK) * DEG;

// source: the shadow of a ball of radius R reaches height R (1 / cos(depression) - 1) over the zenith.
export const shadowHeightM = (radiusM: number, sunElevationDeg: number): number =>
  sunElevationDeg >= 0 ? 0 : radiusM * (1 / Math.cos(sunElevationDeg / DEG) - 1);
