import * as det from '../../../core/math/det';
import { cie } from '../../../core/physics/light/cie';
import { planckUm } from '../../../core/physics/light/planck';
import { rec709Luma } from '../../../core/physics/light/srgb.twin';
import { gasScaleM } from '../../../core/physics/matter/gas-scale';
import { gravityM3KgS2, stefanWm2K4 } from '../../../core/physics/constants';
import type { AtmosphereSpec, GasMix, StrangeWorldRecord } from './record';
import { gasDensityKgM3 } from './laws';
import { meanMolarMassKgMol } from './shape';

export interface AtmosphereOptics {
  readonly rayleighRgbPerM: readonly [number, number, number];
  readonly mieExtRgbPerM: readonly [number, number, number];
  readonly mieScaRgbPerM: readonly [number, number, number];
  readonly absRgbPerM: readonly [number, number, number];
  readonly rayleighScaleM: number;
  readonly mieScaleM: number;
  readonly topAltitudeM: number;
  readonly mieAsymmetryG: number;
  readonly fogDeckTopM: number;
  readonly fogExtPerM: number;
  readonly surfaceDensityKgM3: number;
}

// source: Bates 1984 / Bodhaine et al. 1999 Rayleigh cross-section relative to N2 at 550 nm (Earth sea-level beta_R = 1.16e-5 m^-1)
const RAYLEIGH_REL: Readonly<Record<string, number>> = {
  n2: 1.0,
  o2: 0.85,
  co2: 2.55,
  ch4: 2.15,
  nh3: 1.55,
  h2: 0.22,
  he: 0.015,
  h2o: 0.72,
  so2: 4.9,
  sio: 3.4,
  co: 1.28,
};

// source: effective RGB wavelengths in micrometres for 3-band atmospheric transfer (Hillaire 2020)
const RGB_UM: readonly [number, number, number] = [0.65, 0.55, 0.44];

// source: Chappuis ozone band weights at 0.65, 0.55, 0.44 um (Burkholder & Talukdar 1994)
const OZONE_RGB: readonly [number, number, number] = [0.56, 0.76, 0.025];

// source: Karkoschka 1994 methane red/NIR absorption weights at 0.65, 0.55, 0.44 um
const METHANE_ABS_RGB: readonly [number, number, number] = [0.82, 0.14, 0.01];

// source: SO2 near-UV/blue absorption weights at 0.65, 0.55, 0.44 um
const SO2_ABS_RGB: readonly [number, number, number] = [0.02, 0.08, 0.52];

function rayleighFactorOf(gases: GasMix): number {
  let sum = 0;
  let share = 0;
  for (const [gas, value] of Object.entries(gases)) {
    if (value && value > 0) {
      sum += (RAYLEIGH_REL[gas] ?? 1.0) * value;
      share += value;
    }
  }
  return share > 0 ? sum / share : 1.0;
}

// source: CIE 1931 2-deg to linear sRGB D65 (IEC 61966-2-1:1999)
export function starRgbTint(temperatureK: number): readonly [number, number, number] {
  const clampedK = Math.max(1200, Math.min(40000, temperatureK));
  let x = 0;
  let y = 0;
  let z = 0;
  for (let nm = 380; nm <= 740; nm += 10) {
    const um = nm * 1e-3;
    const cmf = cie(um);
    const rad = planckUm(um, clampedK);
    x += cmf[0] * rad;
    y += cmf[1] * rad;
    z += cmf[2] * rad;
  }
  const r = Math.max(0.01, 3.2406 * x - 1.5372 * y - 0.4986 * z);
  const g = Math.max(0.01, -0.9689 * x + 1.8758 * y + 0.0415 * z);
  const b = Math.max(0.01, 0.0557 * x - 0.2040 * y + 1.0570 * z);
  const lum = rec709Luma([r, g, b]);
  const inv = lum > 0 ? 1 / lum : 1;
  return [r * inv, g * inv, b * inv];
}

// source: ITU-R BT.2020 XYZ to linear RGB matrix & cloud/planet-lava thermal.ts/views.ts starE() in cd/m^2 sr
export function starIlluminance2020(temperatureK: number, fluxWm2: number): readonly [number, number, number] {
  if (fluxWm2 <= 0) return [0, 0, 0];
  const clampedK = Math.max(1200, Math.min(40000, temperatureK));
  const bolometricScale = (fluxWm2 / (stefanWm2K4 * clampedK * clampedK * clampedK * clampedK)) * Math.PI;
  let x = 0;
  let y = 0;
  let z = 0;
  for (let step = 0; step <= 100; step++) {
    const um = 0.38 + step * 0.004;
    const cmf = cie(um);
    const val = planckUm(um, clampedK) * bolometricScale * 0.004 * 683;
    x += cmf[0] * val;
    y += cmf[1] * val;
    z += cmf[2] * val;
  }
  return [
    Math.max(0, 1.7166512 * x - 0.3556708 * y - 0.2533663 * z),
    Math.max(0, -0.6666844 * x + 1.6164812 * y + 0.0157685 * z),
    Math.max(0, 0.0176399 * x - 0.0427706 * y + 0.9421031 * z),
  ];
}

// source: cloud/planet-lava thermal.ts emissivity(T) * Planck luminance integrated against CIE Y in cd/m^2
export function blackbodyLumaCdM2(temperatureK: number): number {
  if (temperatureK < 420) return 0;
  const clampedK = Math.min(5200, temperatureK);
  const emissivity = 0.95 - 0.15 * Math.min(1, Math.max(0, (clampedK - 1000) / 443));
  let y = 0;
  for (let step = 0; step <= 100; step++) {
    const um = 0.38 + step * 0.004;
    y += cie(um)[1] * emissivity * planckUm(um, clampedK) * 0.004 * 683;
  }
  return y;
}

// source: Hillaire 2020 + Bodhaine et al. 1999 Rayleigh lambda^-4.09 + Angstrom Mie aerosol + gas absorption
export function atmosphereOptics(record: StrangeWorldRecord): AtmosphereOptics {
  const atm: AtmosphereSpec = record.atmosphere;
  const gravityMS2 = Math.max(0.05, (gravityM3KgS2 * record.shape.massKg) / (record.shape.meanRadiusM * record.shape.meanRadiusM));
  const molarKg = meanMolarMassKgMol(record);
  const rayleighScaleM = Math.max(500, gasScaleM({ temperatureK: atm.surfaceTempK, molarKg }, gravityMS2));
  const surfaceDensityKgM3 = gasDensityKgM3(atm.pressurePa, atm.surfaceTempK, molarKg);

  if (atm.pressurePa < 5) {
    return {
      rayleighRgbPerM: [0, 0, 0],
      mieExtRgbPerM: [0, 0, 0],
      mieScaRgbPerM: [0, 0, 0],
      absRgbPerM: [0, 0, 0],
      rayleighScaleM,
      mieScaleM: Math.max(500, atm.aerosol.scaleHeightM),
      topAltitudeM: Math.max(20000, atm.topAltitudeM),
      mieAsymmetryG: atm.aerosol.asymmetryG,
      fogDeckTopM: 0,
      fogExtPerM: 0,
      surfaceDensityKgM3,
    };
  }

  const numberDensityOverEarth = (atm.pressurePa / 101325) * (288.15 / Math.max(40, atm.surfaceTempK));
  const ray550 = 1.16e-5 * numberDensityOverEarth * rayleighFactorOf(atm.gases);
  const rayleighRgbPerM: [number, number, number] = [
    ray550 * det.positivePower(0.55 / RGB_UM[0], 4.09),
    ray550 * det.positivePower(0.55 / RGB_UM[1], 4.09),
    ray550 * det.positivePower(0.55 / RGB_UM[2], 4.09),
  ];

  const mieScaleM = Math.max(250, atm.aerosol.scaleHeightM);
  const mie550 = atm.aerosol.opticalDepth550 / mieScaleM;
  const mieExtRgbPerM: [number, number, number] = [
    mie550 * det.positivePower(0.55 / RGB_UM[0], atm.aerosol.angstromSlope),
    mie550 * det.positivePower(0.55 / RGB_UM[1], atm.aerosol.angstromSlope),
    mie550 * det.positivePower(0.55 / RGB_UM[2], atm.aerosol.angstromSlope),
  ];
  const mieScaRgbPerM: [number, number, number] = [
    mieExtRgbPerM[0] * atm.aerosol.singleScatterAlbedo[0],
    mieExtRgbPerM[1] * atm.aerosol.singleScatterAlbedo[1],
    mieExtRgbPerM[2] * atm.aerosol.singleScatterAlbedo[2],
  ];

  const ozoneBase = (atm.ozoneDu / 300) * 1.9e-6 * Math.min(2, numberDensityOverEarth);
  const ch4Base = (atm.gases.ch4 ?? 0) * numberDensityOverEarth * 3.5e-6;
  const so2Base = (atm.gases.so2 ?? 0) * numberDensityOverEarth * 2.4e-5;
  const absRgbPerM: [number, number, number] = [
    ozoneBase * OZONE_RGB[0] + ch4Base * METHANE_ABS_RGB[0] + so2Base * SO2_ABS_RGB[0],
    ozoneBase * OZONE_RGB[1] + ch4Base * METHANE_ABS_RGB[1] + so2Base * SO2_ABS_RGB[1],
    ozoneBase * OZONE_RGB[2] + ch4Base * METHANE_ABS_RGB[2] + so2Base * SO2_ABS_RGB[2],
  ];

  return {
    rayleighRgbPerM,
    mieExtRgbPerM,
    mieScaRgbPerM,
    absRgbPerM,
    rayleighScaleM,
    mieScaleM,
    topAltitudeM: Math.max(rayleighScaleM * 8, atm.topAltitudeM),
    mieAsymmetryG: atm.aerosol.asymmetryG,
    fogDeckTopM: atm.aerosol.fogDeckTopM,
    fogExtPerM: atm.aerosol.fogExtinctionPerM,
    surfaceDensityKgM3,
  };
}
