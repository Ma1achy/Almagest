import { exp } from '../../../../core/math/det';
import { airLevels, type AirFall, type AirLevel } from '../../../../core/physics/matter/weather/air-column';
import { gasScaleM } from '../../../../core/physics/matter/gas-scale';
import { airProperties } from '../../../../universe/systems/air/climate/record';
import { ozoneOf } from './gas';
import { airOf, molar, nitrogen, wet, type Planet } from './record';

// source: gas.takenAt, vapour column in kg/m² and scale height relative to well mixed dry air
export const vapourKgM2 = (p: Planet) => wet(p) ? 20 * exp(.062 * (Math.min(p.warmth, 330) - 288)) : 0;
export const vapourScaleM = (dryScaleM: number) => .27 * dryScaleM;

// source: Robinson and Catling 2014, table 1: what rises gives off the heat of its vapour and cools less than dry gas does, by .6 on the Earth and .77 on Titan; .87 is the mean of the four giants. R / cp: airProperties
export function fallOf(p: Planet): AirFall {
  const { gasConstantJKgK, heatCapacityJKgK } = airProperties(p.gases), methane = p.warmth < 130 && (p.gases.ch4 ?? 0) > .005 && !p.giant;
  return { fall: (wet(p) ? .6 : methane ? .77 : .87) * gasConstantJKgK / heatCapacityJKgK, ozone: p.gases.o2 ? ozoneOf(p) : 0 };
}

export interface AirColumn { readonly scaleM: number; at(heightM: number): AirLevel }
// source: OURS, the one column of an air over the level where its pressure and warmth are known: the light of the sky, its clouds and whoever asks for a height read this one
export function airColumn(p: Planet, { pressurePa, temperatureK, molarKg = molar(p.gases) }: { readonly pressurePa: number; readonly temperatureK: number; readonly molarKg?: number } = { pressurePa: p.pressure, temperatureK: p.warmth }): AirColumn {
  const scaleM = gasScaleM({ temperatureK, molarKg }, p.gravity);
  return { scaleM, at: airLevels(pressurePa, scaleM, fallOf({ ...p, pressure: pressurePa, warmth: temperatureK })) };
}

export function columnAt(p: Planet, heightM: number) {
  if (!airOf(p)) return;
  const { scaleM, at } = airColumn(p), { pressure, density } = at(heightM), waterM = vapourScaleM(scaleM);
  // source: H2O molar mass 0.018015 kg/mol
  const dry = p.pressure / (p.gravity * molar(p.gases) * scaleM);
  const water = vapourKgM2(p) / (.018015 * waterM);
  const ratio = water / dry * exp(-heightM / waterM) / density;
  const share = 1 / (1 + ratio);
  return { pressurePa: p.pressure * pressure, h2o: ratio * share, n2: nitrogen(p.gases) * share,
    o2: (p.gases.o2 ?? 0) * share, co2: (p.gases.co2 ?? 0) * share, ch4: (p.gases.ch4 ?? 0) * share,
    so2: (p.gases.so2 ?? 0) * share, h2: (p.gases.h2 ?? 0) * share, he: (p.gases.he ?? 0) * share };
}
