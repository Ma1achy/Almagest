import { nitrogen, type Gases } from '../../../universe/systems/air/sea';
import { diatomicHeatRatio, gasSoundMS, pressurePerDensityM2S2 } from '../../../core/physics/matter/gas-scale';
import { bandsOf, BAND_HZ } from '../../../makers/shared/sound/wave/bands';
import type { SoundMedium } from '../../../makers/shared/sound/wave/medium';
import { ATM, denseCo2, denseCo2Loss } from './dense-co2';
import type { Metres, Vec3Mps } from '../room/faces';

export interface LayeredMedium extends SoundMedium { readonly up: Vec3Mps; readonly windMps: Vec3Mps; readonly shearPerS: Vec3Mps; readonly warmerPerM: number }
export interface Weather { readonly up?: Vec3Mps; readonly windMps?: Vec3Mps; readonly shearPerS?: Vec3Mps; readonly warmerPerM?: number }
export interface GasPlace extends Weather { readonly pressurePa: number; readonly temperatureK: number; readonly molarKg: number; readonly humidity?: number; readonly gases?: Gases }
export interface WaterPlace extends Weather { readonly temperatureK?: number; readonly saltPerMille?: number; readonly depthM?: Metres }
const STILL: Vec3Mps = [0, 0, 0], layered = ({ up = [0, 0, 1], windMps = STILL, shearPerS = STILL, warmerPerM = 0 }: Weather) => ({ up, windMps, shearPerS, warmerPerM });

// source: ISO 9613-1:1993, loss in amplitude, 1/m; without a humidity one part in a hundred of the molecules is water.
export function airLoss(freqHz: number, { temperatureK, pressurePa, humidity, gases }: GasPlace): number {
  const atm = pressurePa / ATM, warm = temperatureK / 293.15, f2 = freqHz * freqHz;
  const wet = humidity === undefined ? 1 / atm : 100 * humidity * 10 ** (4.6151 - 6.8346 * (273.16 / temperatureK) ** 1.261) / atm;
  const oxygen = atm * (24 + 4.04e4 * wet * (0.02 + wet) / (0.391 + wet)), nitrogenHz = atm * warm ** -0.5 * (9 + 280 * wet * Math.exp(-4.17 * (warm ** (-1 / 3) - 1)));
  const oxygenLoss = 0.01275 * Math.exp(-2239.1 / temperatureK) / (oxygen + f2 / oxygen);
  const nitrogenLoss = 0.1068 * Math.exp(-3352 / temperatureK) / (nitrogenHz + f2 / nitrogenHz);
  if (!gases) return f2 * (1.84e-11 / atm * Math.sqrt(warm) + warm ** -2.5 * (oxygenLoss + nitrogenLoss));
  // source: ESTIMATE, dilute independent absorbers scaled by mole fraction relative to dry air (ISO 2533), ignoring cross-relaxation.
  return f2 * warm ** -2.5 * (oxygenLoss * (gases.o2 ?? 0) / 0.2095 + nitrogenLoss * Math.max(0, nitrogen(gases)) / 0.7808);
}

export interface GasLaw { readonly densityKgM3: number; readonly soundMps: number; readonly heatRatio: number; readonly viscosityPaS: number; lossPerM(freqHz: number): number }

export function gasLaw(place: GasPlace): GasLaw | null {
  const { pressurePa, temperatureK, molarKg, gases } = place;
  if (!(pressurePa > 0)) return null;
  const carbon = gases?.co2 ?? 0, co2 = carbon > 0 ? denseCo2(temperatureK, pressurePa) : undefined;
  if (carbon === 1 && co2) return { densityKgM3: co2.rho, soundMps: co2.sound, heatRatio: co2.gamma, viscosityPaS: co2.visc, lossPerM: f => denseCo2Loss(co2, f) };
  const helium = gases?.he ?? 0, hydrogen = gases?.h2 ?? 0, methane = gases?.ch4 ?? 0, sulphur = gases?.so2 ?? 0;
  // source: equipartition, Cv/R of monatomic, linear and nonlinear molecules with frozen vibrations.
  const heatRatio = gases ? 1 + 1 / (2.5 - helium + 0.5 * (methane + sulphur)) : diatomicHeatRatio;
  // source: ESTIMATE, mole-weighted dilute viscosities in microPa s at 293 K (CRC Handbook gas viscosity tables, rounded), T exponent 0.7 between 200 and 500 K.
  const oxygen = gases?.o2 ?? 0;
  const microPaS = gases ? 19.6 * helium + 8.8 * hydrogen + 11 * methane + 12.5 * sulphur + 20.3 * oxygen + 17.6 * Math.max(0, nitrogen(gases)) : 18.1;
  const viscosityPaS = microPaS * 1e-6 * (temperatureK / 293.15) ** 0.7 + carbon * (co2?.visc ?? 0);
  const gas = pressurePerDensityM2S2(temperatureK, molarKg), densityKgM3 = pressurePa / gas, soundMps = gasSoundMS(heatRatio, gas);
  // source: Chapman and Cowling, viscosity mean free path. Eucken conductivity k = mu (Cv + 9R/4), Stokes-Kirchhoff amplitude loss in terms of Kn = mean free path / wavelength.
  const freeM = viscosityPaS / pressurePa * Math.sqrt(Math.PI * gas / 2);
  const inversePrandtl = (1 + 2.25 * (heatRatio - 1)) / heatRatio;
  const transport = 4 / 3 + (heatRatio - 1) * inversePrandtl;
  function lossPerM(freqHz: number): number {
    if (!gases) return airLoss(freqHz, place);
    const cyclesPerM = freqHz / soundMps, kn = freeM * cyclesPerM;
    const classical = 2 * Math.PI ** 2 * cyclesPerM * kn * transport / Math.sqrt(Math.PI * heatRatio / 2);
    return (1 - carbon) * classical + airLoss(freqHz, place) + (co2 ? carbon * denseCo2Loss(co2, freqHz) : 0);
  }
  return { densityKgM3, soundMps, heatRatio, viscosityPaS, lossPerM };
}
export function gasMedium(place: GasPlace): LayeredMedium | null {
  const law = gasLaw(place);
  return law && { ...layered(place), kind: 'gas', pressurePa: place.pressurePa, temperatureK: place.temperatureK, densityKgM3: law.densityKgM3, soundMps: law.soundMps, heatRatio: law.heatRatio, viscosityPaS: law.viscosityPaS, lossPerM: bandsOf(b => law.lossPerM(BAND_HZ[b]!)) };
}

// source: Mackenzie 1981, JASA 70, 807.
export function waterSpeed(t: number, salt: number, depthM: Metres): number {
  return 1448.96 + 4.591 * t - 5.304e-2 * t * t + 2.374e-4 * t ** 3 + 1.340 * (salt - 35) + 1.630e-2 * depthM + 1.675e-7 * depthM * depthM - 1.025e-2 * t * (salt - 35) - 7.139e-13 * t * depthM ** 3;
}
const NEPERS_PER_DB_KM = Math.LN10 / 20000;
// source: Ainslie and McColm 1998, JASA 103, 1671, at pH 8: boron, magnesium sulphate and the water itself.
export function waterLoss(freqHz: number, t: number, salt: number, depthM: Metres): number {
  const f2 = (freqHz / 1000) ** 2, share = salt / 35, km = depthM / 1000, boron = 0.78 * Math.sqrt(share) * Math.exp(t / 26), sulphate = 42 * Math.exp(t / 17);
  const db = (share > 0 ? 0.106 * boron * f2 / (f2 + boron ** 2) : 0) + 0.52 * (1 + t / 43) * share * sulphate * f2 / (f2 + sulphate ** 2) * Math.exp(-km / 6) + 0.00049 * f2 * Math.exp(-(t / 27 + km / 17));
  return db * NEPERS_PER_DB_KM;
}
export function waterMedium(place: WaterPlace = {}): LayeredMedium {
  const { temperatureK = 288.15, saltPerMille: salt = 35, depthM = 10 } = place, t = temperatureK - 273.15;
  // source: density of sea water made straight about 15 C and 35 per mille (UNESCO 1981); viscosity 1.08e-3 Pa s at 20 C (Kinsler and others).
  const densityKgM3 = 999.84 + 0.8 * salt - 0.07 * Math.max(0, t - 4) + 4.5e-3 * depthM;
  return { ...layered(place), kind: 'liquid', pressurePa: ATM + densityKgM3 * 9.81 * depthM, temperatureK, densityKgM3, soundMps: waterSpeed(t, salt, depthM), heatRatio: 1, viscosityPaS: 1.08e-3, lossPerM: bandsOf(b => waterLoss(BAND_HZ[b]!, t, salt, depthM)) };
}

// source: Pierce 1981, chapter 8, and Ostashev and Wilson 2015: a way bends by (dc/dz + du/dz) / c, dc/dT = c / (2 T) in gas and some 3.2 m/s a kelvin in water.
export function bendPerM(m: LayeredMedium, along: Vec3Mps): number {
  const shear = m.shearPerS[0] * along[0] + m.shearPerS[1] * along[1] + m.shearPerS[2] * along[2];
  return ((m.kind === 'liquid' ? 3.2 : m.soundMps / (2 * m.temperatureK)) * m.warmerPerM + shear) / m.soundMps;
}
export const keeps = (m: SoundMedium, band: number, wayM: Metres): number => Math.exp(-2 * m.lossPerM[band]! * wayM);
