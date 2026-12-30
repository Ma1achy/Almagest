import { boltzmannJK } from '../../../../core/physics/constants';
import { phaseCs } from '../../../../core/physics/light/phase.twin';
import { gasScaleM } from '../../../../core/physics/matter/gas-scale';
import { channelsOf, dustAt, type Air } from '../../../../makers/land/planet-sites/air';
import { takenAt } from '../../../../makers/land/planet-sites/living/gas';
import { airOf, type Planet } from '../../../../makers/land/planet-sites/living/record';
import { phaseAnglesRad, skyBandsUm, skyRgb } from '../../light/sky/bands';

export interface Boundary {
  radiusM: number;
  radiusRad: number;
  fluxWm2Um: readonly number[];
  albedo: readonly number[];
  oxygenCdM2: number;
}

export function airMaterial(world: Planet,
  pressurePa = world.giant && !(world.pressure > 0) ? 1e5 : world.pressure, temperatureK = world.warmth): Air | undefined {
  if (!(pressurePa > 0 && temperatureK > 0)) return undefined;
  const base = airOf(world) ?? airOf({ ...world, giant: false, pressure: Math.max(pressurePa, 1000) });
  return base ? { ...base, pressurePa, temperatureK } : undefined;
}

function refractivity(gasPerM: number, air: Air, um: number, gases: Planet['gases']): number {
  // source: Bodhaine et al. 1999 (F_air = 1.0488, F_CO2 = 1.15); Penndorf 1957 (F_H2 = 1.02, F_He = 1, F_CH4 = 1).
  const co2 = gases.co2 ?? 0, he = gases.he ?? 0, h2 = gases.h2 ?? 0, ch4 = gases.ch4 ?? 0;
  const rest = Math.max(0, 1 - co2 - he - h2 - ch4);
  const king = 1.0488 * rest + 1.15 * co2 + he + ch4 + 1.02 * h2;
  const densityM3 = air.pressurePa / (boltzmannJK * air.temperatureK);
  const lam = um * 1e-6, lam2 = lam * lam;
  const ratio = Math.min(0.5, Math.sqrt(gasPerM * densityM3 * lam2 * lam2 / (24 * Math.PI * Math.PI * Math.PI * king)));
  return Math.sqrt((1 + 2 * ratio) / (1 - ratio)) - 1;
}

// source: planet-sites/air.ts integrates to twelve scale heights.
export const airTopM = (scaleM: number, radiusM: number): number => Math.min(12 * scaleM, 2 * radiusM);

export function skyProfile(world: Planet, air: Air, light: Boundary): Float32Array {
  const scaleM = gasScaleM(air, world.gravity);
  // source: planet-air/air.py uses 512 samples and 44 (or 80 for deep) levels.
  const topM = airTopM(scaleM, light.radiusM);
  const heights = (count: number) => Array.from({ length: count }, (_, i) => {
    const u = i / (count - 1);
    return topM * u * u;
  });
  const levelCount = air.pressurePa > 5e5 || world.giant ? 80 : 44;
  const zM = heights(512), levelsM = heights(levelCount);
  const density = zM.map(h => Math.exp(-h / scaleM));
  const channels = channelsOf(air, world.gravity, { channels: skyBandsUm.map(um => [[um, 1]]), z: 0 });
  const gas = channels.map(c => c.gas);
  const refr = skyBandsUm.map((um, i) => refractivity(gas[i]!, air, um, world.gases));
  const words = [0, 0, 0, 0, 0, 0, light.radiusM, topM, light.radiusRad, light.oxygenCdM2,
    ...skyBandsUm, ...light.fluxWm2Um, ...light.albedo, ...refr, ...density, ...levelsM, ...skyRgb.flat()];
  for (const um of skyBandsUm) {
    words.push(...zM.map(h => takenAt(world, scaleM, h, um)), ...skyBandsUm.map(other => Number(um === other)));
  }
  words.push(...density, ...gas, 0, 0, 0, 0);
  for (const theta of phaseAnglesRad) {
    const value = phaseCs(Math.cos(theta), 0) * 4 * Math.PI;
    words.push(value, value, value, value);
  }
  const dust = air.dust.depth > 0;
  if (dust) {
    words.push(...zM.map(h => dustAt(h, scaleM)), ...channels.map(c => c.scatter), ...channels.map(c => c.dust - c.scatter));
    for (let i = 0; i < phaseAnglesRad.length; i++) for (const { phase } of channels) {
      const at = i * (phase.length - 1) / (phaseAnglesRad.length - 1);
      const low = Math.floor(at), high = Math.ceil(at);
      words.push(4 * Math.PI * (phase[low]! + (at - low) * (phase[high]! - phase[low]!)));
    }
  }
  const data = Float32Array.from(words);
  new Uint32Array(data.buffer, 0, 6).set([skyBandsUm.length, zM.length, phaseAnglesRad.length, dust ? 2 : 1, skyBandsUm.length, levelsM.length]);
  return data;
}
