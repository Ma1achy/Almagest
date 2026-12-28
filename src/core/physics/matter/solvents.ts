import { gasConstantJMolK } from '../constants.ts';
import { AMMONIA_VAPOUR, METHANE_VAPOUR, saturationTemperatureK, constantHeatK, constantHeatPa, criticalWaterK, criticalWaterPa, waterTemperatureK, WATER_VAPOUR } from './vapour.ts';

export interface Solvent {
  readonly id: string;
  readonly melt: number;
  readonly boil: number;
  readonly vap: number;
  readonly critT: number;
  readonly critP: number;
  readonly tripleP?: number;
}

// source: NIST Chemistry WebBook, K and J/mol at 1 atm. Critical and triple pressures in bar.
// source: Almagest atlas estimates for mixtures, silicone, peroxide, rock, soda and tar.
export const solvents = {
  water: { id: 'water', melt: 273.15, boil: waterTemperatureK(101325), vap: 40660,
    critT: criticalWaterK, critP: criticalWaterPa / 1e5, tripleP: WATER_VAPOUR.triplePressurePa / 1e5 },
  ammonia: { id: 'ammonia', melt: AMMONIA_VAPOUR.triplePointK, boil: AMMONIA_VAPOUR.normalBoilingK, vap: 23350, critT: 405.4, critP: 113.5, tripleP: AMMONIA_VAPOUR.triplePressurePa / 1e5 },
  methane: { id: 'methane', melt: METHANE_VAPOUR.triplePointK, boil: METHANE_VAPOUR.normalBoilingK, vap: 8170, critT: 190.56, critP: 45.99, tripleP: METHANE_VAPOUR.triplePressurePa / 1e5 },
  silicone: { id: 'silicone', melt: 223, boil: 760, vap: 75000, critT: 900, critP: 12 },
  sulphur: { id: 'sulphur', melt: 388, boil: 718, vap: 45000, critT: 1314, critP: 207 },
  brine: { id: 'brine', melt: 252, boil: 381, vap: 40660, critT: 670, critP: 250 },
  carbonic: { id: 'carbonic', melt: 217, boil: 195, vap: 15300, critT: 304, critP: 74, tripleP: 5.2 },
  nitrogen: { id: 'nitrogen', melt: 63, boil: 77, vap: 5570, critT: 126, critP: 34 },
  acid: { id: 'acid', melt: 283, boil: 610, vap: 56000, critT: 925, critP: 64 },
  peroxide: { id: 'peroxide', melt: 217, boil: 390, vap: 43000, critT: 680, critP: 220 },
  'ammonia-water': { id: 'ammonia-water', melt: 190, boil: 330, vap: 31000, critT: 500, critP: 200 },
  rock: { id: 'rock', melt: 1400, boil: 3200, vap: 400000, critT: 6000, critP: 5000 },
  soda: { id: 'soda', melt: 770, boil: 1700, vap: 200000, critT: 3000, critP: 500 },
  lead: { id: 'lead', melt: 600, boil: 2022, vap: 179000, critT: 5000, critP: 1000 },
  tar: { id: 'tar', melt: 230, boil: 620, vap: 60000, critT: 800, critP: 15 },
  hydrogen: { id: 'hydrogen', melt: 14, boil: 20.3, vap: 900, critT: 33, critP: 13 },
  helium: { id: 'helium', melt: 0, boil: 4.2, vap: 83, critT: 5.2, critP: 2.3 },
  iron: { id: 'iron', melt: 1811, boil: 3134, vap: 340000, critT: 9000, critP: 5000 },
} satisfies Record<string, Solvent>;

// source: Integrated Clausius–Clapeyron for constant molar heat of vaporisation, referenced to one atmosphere.
export function boilingK(liquid: Pick<Solvent, 'id' | 'boil' | 'vap'>, pressurePa: number) {
  if (liquid.id === 'water') return waterTemperatureK(pressurePa);
  if (liquid.id === 'methane') return saturationTemperatureK(METHANE_VAPOUR, pressurePa);
  if (liquid.id === 'ammonia') return saturationTemperatureK(AMMONIA_VAPOUR, pressurePa);
  return constantHeatK(pressurePa, 101325, liquid.boil, liquid.vap / gasConstantJMolK);
}

export function liquidSpanK(s: Solvent, pressureBar: number): [number, number] | null {
  if (s.tripleP && pressureBar < s.tripleP) return null;
  const high = pressureBar >= s.critP ? s.critT : Math.min(s.critT, boilingK(s, pressureBar * 1e5));
  return high > s.melt ? [s.melt, high] : null;
}

// source: Schaefer & Fegley 2009, equilibrium vapour at a molten planetary surface. Bulk melt with constant molar enthalpy.
export function meltVapourPa(melt: Solvent, temperatureK: number): number {
  if (temperatureK < melt.melt) return 0;
  return constantHeatPa(temperatureK, 101325, melt.boil, melt.vap / gasConstantJMolK, false);
}
