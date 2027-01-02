import { clampValue, vapourFraction } from '../math';
import { hadleyEdgeRad, specificGasConstant, spinDayS, starFluxWm2, type WeatherWorld } from '../records';
import { seasonalJetFactor } from '../sun';
import { iceSaturationVapourPressurePa } from '../../../../core/physics/matter/vapour';
import type { ColumnProfileInput } from './cloud-kinds';
import { readProfile } from './precip';

// source: weather vertical column, jet speed scaled by the fourth root of incident flux relative to Earth.
export const peakJetMS = (world: WeatherWorld) => 38 * clampValue((starFluxWm2(world) / 1361) ** 0.25, 0.3, 2.5);

// source: pressure-coordinate thermal wind integrated from the Hadley edge, f = 2Ω sin φ.
// source: ESTIMATE winter excess of the seasonal jet per log pressure interval (half to twice the tropospheric increment).
export function winterVortex(world: WeatherWorld, col: ColumnProfileInput) {
  const latitude = col.absLatDeg * Math.PI / 180;
  const edge = hadleyEdgeRad(world);
  const declination = col.hemisphereSinDeclination;
  if (world.sky.locked || declination === undefined || declination >= 0 || latitude <= edge) return { coolingK: 0, shearMS: 0 };
  const excessMS = peakJetMS(world) * (seasonalJetFactor(declination) - 1);
  const spinRadS = 2 * Math.PI / spinDayS(world);
  const coolingK = spinRadS * world.radiusM * excessMS * (Math.sin(latitude) ** 2 - Math.sin(edge) ** 2) / specificGasConstant(world);
  return { coolingK, shearMS: world.sky.spinWay * excessMS * Math.cos(latitude) };
}

export function waveAir(world: WeatherWorld, col: ColumnProfileInput, altitudeM: number) {
  const at = (values: Float64Array) => readProfile(col.heightsM, values, altitudeM);
  const aboveM = Math.max(0, altitudeM - col.heightsM.at(-1)!);
  const vortex = winterVortex(world, col);
  // source: ESTIMATE build the temperature gradient over the first pressure scale height (0.5–2).
  // source: hypsometric equation with temperature linear in log pressure, then isothermal.
  const topK = at(col.temperatureK);
  const heightK = aboveM * world.gravityMS2 / specificGasConstant(world);
  const coolingK = vortex.coolingK;
  const transitionK = topK - coolingK / 2;
  const rampK = Math.min(heightK, transitionK);
  const ramp = 2 * rampK / (topK + Math.sqrt(Math.max(0, topK ** 2 - 2 * coolingK * rampK)));
  const temperatureK = topK - coolingK * ramp;
  const beyond = Math.max(0, heightK - transitionK) / temperatureK;
  const pressurePa = at(col.pressurePa) * Math.exp(-ramp - beyond);
  const eastMS = at(col.windEastMS) + vortex.shearMS * (ramp ** 2 / 2 + beyond);
  return { temperatureK, pressurePa, eastMS, northMS: at(col.windNorthMS) };
}

// source: Brewer (1949), freeze drying at the minimum saturation mole fraction on ascent.
export function coldTrap(world: WeatherWorld, col: ColumnProfileInput) {
  const { vapour } = world;
  const supplied = readProfile(col.heightsM, col.mixingRatio, col.highBaseM);
  let fraction = Math.min(vapour.frost?.traceLimit ?? 1, vapourFraction(world, supplied), vapourFraction(world, col.mixingRatio[0]!));
  for (let i = 0; i < col.heightsM.length; i++) {
    if (col.heightsM[i]! > col.tropopauseM) break;
    const saturatedPa = iceSaturationVapourPressurePa(vapour, col.temperatureK[i]!);
    fraction = Math.min(fraction, saturatedPa / col.pressurePa[i]!);
  }
  return fraction;
}
