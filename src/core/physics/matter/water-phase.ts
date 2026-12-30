import { exp, pow } from '../../math/det.ts';
import { criticalWaterK, waterPressurePa, WATER_VAPOUR } from './vapour.ts';

// source: IAPWS R14-08(2011), eq. 1, ice Ih melting pressure from 251.165 K to the triple point.
function iceOneMeltingPressurePa(temperatureK: number): number {
  const ratio = temperatureK / WATER_VAPOUR.triplePointK;
  return WATER_VAPOUR.triplePressurePa * (1
    + 1195393.37 * (1 - pow(ratio, 3))
    + 80818.3159 * (1 - pow(ratio, 25.75))
    + 3338.2686 * (1 - pow(ratio, 103.75)));
}

// source: IAPWS R14-08(2011), eqs. 2–5, high-pressure ice III, V, VI and VII melting curves.
function highPressureMeltingPa(temperatureK: number): number {
  if (temperatureK < 256.164) return 208.566e6 * (1 + 0.299948 * (pow(temperatureK / 251.165, 60) - 1));
  if (temperatureK < 273.31) return 350.1e6 * (1 + 1.18721 * (pow(temperatureK / 256.164, 8) - 1));
  if (temperatureK < 355) return 632.4e6 * (1 + 1.07476 * (pow(temperatureK / 273.31, 4.6) - 1));
  const ratio = temperatureK / 355;
  return 2216e6 * exp(1.73683 * (1 - 1 / ratio) - 0.0544606 * (1 - pow(ratio, 5))
    + 8.06106e-8 * (1 - pow(ratio, 22)));
}

export function pureWaterCanBeLiquid(temperatureK: number, pressurePa: number): boolean {
  if (temperatureK < 251.165 || temperatureK >= criticalWaterK) return false;
  const { triplePointK, triplePressurePa } = WATER_VAPOUR;
  const lowPa = temperatureK < triplePointK ? iceOneMeltingPressurePa(temperatureK)
    : temperatureK === triplePointK ? triplePressurePa : waterPressurePa(temperatureK);
  return pressurePa >= lowPa && pressurePa <= highPressureMeltingPa(temperatureK);
}
