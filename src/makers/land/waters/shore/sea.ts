import { clamp } from '../../terrain/noise';
import type { WaveReading } from '../sea/waves';

export interface ShoreSea { readonly heightM: number; readonly periodS: number; readonly directionRad: number; readonly windMS: number; readonly windRad: number }

const HEADINGS = 32, HEIGHTS = 4, PERIODS = 2, WIND_STEP_MS = 2;

// source: OURS, the greater of the wind's own sea and the swell, in steps, so that a shore is solved anew only when its sea has changed to the eye: a quarter of a doubling in height, half a second, a thirty-second of a turn
export function shoreSea(wave: WaveReading | undefined): ShoreSea | undefined {
  if (!wave || !(wave.significantHeightM > 0.1)) return undefined;
  const { significantHeightM, swellSignificantHeightM, peakPeriodS, windSea, swells } = wave;
  const swell = 2 * swellSignificantHeightM ** 2 > significantHeightM ** 2 && swells.length
    ? swells.reduce((a, b) => b.significantHeightM > a.significantHeightM ? b : a) : undefined;
  const turn = 2 * Math.PI / HEADINGS;
  return { heightM: 2 ** (Math.round(HEIGHTS * Math.log2(significantHeightM)) / HEIGHTS), periodS: clamp(Math.round(PERIODS * peakPeriodS) / PERIODS, 2, 20),
    directionRad: turn * Math.round((swell ?? windSea).directionRad / turn),
    windMS: WIND_STEP_MS * Math.round(windSea.shape.state.windSpeed10mMS / WIND_STEP_MS), windRad: turn * Math.round(windSea.directionRad / turn) };
}
