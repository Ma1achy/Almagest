import { conductiveIceM } from '../../../../core/physics/matter/lid';
import { carbonDioxideIce, constantHeatK } from '../../../../core/physics/matter/vapour';
import { ROCK_CONDUCTIVITY_WMK } from '../heat';

export interface RingSample {
  readonly kelvin: number;
  readonly warmestMonthKelvin: number;
  readonly coldestMonthKelvin: number;
  readonly rainMYr: number;
  readonly towardStarMS: number;
  readonly sea: boolean;
  readonly seaIce: number;
  readonly snowCover: number;
}

export type Side = 'day' | 'strip' | 'night';

export interface Band {
  readonly fromSubstellarDeg: number;
  readonly starHeightDeg: number;
  readonly kelvin: number;
  readonly coldestKelvin: number;
  readonly warmestKelvin: number;
  readonly rainMYr: number;
  readonly towardStarMS: number;
  readonly seaShare: number;
  readonly iceShare: number;
  readonly liquidShare: number;
  readonly lidM: number;
  readonly lidIsIce: boolean;
}

// source: water is liquid at the surface between its freezing and, under a mild air, about 340 K. ESTIMATE of where leaves and films can live.
const LIQUID_FROM_K = 273.15, LIQUID_TO_K = 340;
// source: a lid flows below about 1600 K (Turcotte & Schubert 2002). THEORY for other worlds.
const FLOWS_K = 1600;

const mean = (all: readonly number[]) => all.reduce((sum, x) => sum + x, 0) / all.length;

export function bandOf(fromSubstellarDeg: number, samples: readonly RingSample[], heatWm2: number, icy: boolean): Band {
  const kelvin = mean(samples.map(s => s.kelvin));
  const liquid = (s: RingSample) => s.kelvin > LIQUID_FROM_K && s.kelvin < LIQUID_TO_K && (s.sea || s.rainMYr > 0.1);
  return {
    fromSubstellarDeg, starHeightDeg: 90 - fromSubstellarDeg, kelvin,
    coldestKelvin: Math.min(...samples.map(s => s.coldestMonthKelvin)), warmestKelvin: Math.max(...samples.map(s => s.warmestMonthKelvin)),
    rainMYr: mean(samples.map(s => s.rainMYr)), towardStarMS: mean(samples.map(s => s.towardStarMS)),
    seaShare: mean(samples.map(s => Number(s.sea))), iceShare: mean(samples.map(s => Math.max(s.seaIce, s.snowCover))),
    liquidShare: mean(samples.map(s => Number(liquid(s)))),
    lidM: icy ? conductiveIceM(kelvin, heatWm2) : heatWm2 > 0 ? ROCK_CONDUCTIVITY_WMK * Math.max(0, FLOWS_K - kelvin) / heatWm2 : 0,
    lidIsIce: icy,
  };
}

export function sideOf(band: Band, stripFromDeg: number, stripToDeg: number): Side {
  return band.fromSubstellarDeg < stripFromDeg ? 'day' : band.fromSubstellarDeg > stripToDeg ? 'night' : 'strip';
}

// source: the triple point of carbon dioxide, 216.58 K at 5.18e5 Pa, and its heat of sublimation 571 kJ/kg over its gas constant 188.9 J/kgK (CRC Handbook).
export function carbonDioxideFrostK(pressurePa: number) {
  const { triplePressurePa, triplePointK, latentHeatJKg, gasConstantJKgK } = carbonDioxideIce;
  return constantHeatK(pressurePa, triplePressurePa, triplePointK, latentHeatJKg / gasConstantJKgK);
}

export interface Strip { readonly fromDeg: number; readonly toDeg: number }

export function stripOf(bands: readonly Band[]): Strip | null {
  const living = bands.filter(band => band.liquidShare > 0);
  return living.length ? { fromDeg: living[0]!.fromSubstellarDeg, toDeg: living[living.length - 1]!.fromSubstellarDeg } : null;
}
