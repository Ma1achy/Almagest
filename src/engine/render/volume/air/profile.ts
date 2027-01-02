import { boltzmannJK } from '../../../../core/physics/constants';
import type { UnitInterval } from '../../../../core/units';
import { airColumn } from '../../../../makers/land/planet-sites/living/column';
import { channelSteps, dustAt, type Air, type Channel } from '../../../../makers/land/planet-sites/air';
import { atOnce } from '../../../../makers/cosmos/galaxy/slices';
import { takenAt } from '../../../../makers/land/planet-sites/living/gas';
import { desertDust, hazeOver } from '../../../../makers/land/planet-sites/living/haze';
import { airOf, HAZE, type Planet } from '../../../../makers/land/planet-sites/living/record';
import { phaseAnglesRad, skyBandsUm, skyRgb } from '../../light/sky/bands';

export interface Boundary {
  radiusM: number;
  radiusRad: number;
  fluxWm2Um: readonly number[];
  albedo: readonly number[];
  oxygenCdM2: number;
  inland?: UnitInterval;
  ozone?: number;
  dry?: UnitInterval;
  dust?: { opticalDepth: number; mixedDepthM: number };
}

export function airMaterial(world: Planet,
  pressurePa = world.giant && !(world.pressure > 0) ? 1e5 : world.pressure, temperatureK = world.warmth): Air | undefined {
  if (!(pressurePa > 0 && temperatureK > 0)) return undefined;
  const base = airOf(world) ?? airOf({ ...world, giant: false, pressure: Math.max(pressurePa, 1000) });
  return base ? { ...base, pressurePa, temperatureK } : undefined;
}

function kingFactor(gases: Planet['gases']): number {
  // source: Bodhaine et al. 1999 (F_air = 1.0488, F_CO2 = 1.15); Penndorf 1957 (F_H2 = 1.02, F_He = 1, F_CH4 = 1).
  const co2 = gases.co2 ?? 0, he = gases.he ?? 0, h2 = gases.h2 ?? 0, ch4 = gases.ch4 ?? 0;
  const rest = Math.max(0, 1 - co2 - he - h2 - ch4);
  return 1.0488 * rest + 1.15 * co2 + he + ch4 + 1.02 * h2;
}

function refractivity(gasPerM: number, air: Air, um: number, king: number): number {
  const densityM3 = air.pressurePa / (boltzmannJK * air.temperatureK);
  const lam = um * 1e-6, lam2 = lam * lam;
  const ratio = Math.min(0.5, Math.sqrt(gasPerM * densityM3 * lam2 * lam2 / (24 * Math.PI * Math.PI * Math.PI * king)));
  return Math.sqrt((1 + 2 * ratio) / (1 - ratio)) - 1;
}

// source: planet-atmospheres/optics.py, Rayleigh phase with Chandrasekhar King depolarization factor F.
function rayleighPhase(mu: number, king: number): number {
  const d = 6 * (king - 1) / (3 + 7 * king);
  const g = d / (2 - d);
  return 3 / (4 * (1 + 2 * g)) * (1 + 3 * g + (1 - g) * mu * mu);
}

// source: planet-air/air.py and planet-atmospheres/worlds.py, vertical aerosol regimes normalized to Conrath column.
function hazeProfile(world: Planet, scaleM: number, zM: readonly number[]): number[] {
  const raw = zM.map(h => {
    if (world.warmth < 150 && world.hazeKind === 'tar') {
      const kneeM = 3.8 * scaleM;
      return h < kneeM ? 1 : Math.exp(-(h - kneeM) / (3.1 * scaleM));
    }
    if (world.water > 0 && world.warmth >= 200 && world.pressure < 3e5 && world.hazeKind !== 'sulphur') {
      const pblM = (world.hazeKind === 'dust' ? 0.30 : 0.18) * scaleM;
      return Math.exp(-h / pblM) + 0.05 * Math.exp(-h / (0.72 * scaleM));
    }
    return dustAt(h, scaleM);
  });
  return normalizedAerosol(zM, scaleM, raw);
}

// source: planet-air/air.py export, normalize by trapezoidal column before applying channel extinction.
function normalizedAerosol(zM: readonly number[], scaleM: number, raw: readonly number[]): number[] {
  let baseCol = 0, rawCol = 0;
  for (let i = 1; i < zM.length; i++) {
    const dz = zM[i]! - zM[i - 1]!;
    baseCol += 0.5 * dz * (dustAt(zM[i - 1]!, scaleM) + dustAt(zM[i]!, scaleM));
    rawCol += 0.5 * dz * (raw[i - 1]! + raw[i]!);
  }
  const scale = rawCol > 0 ? baseCol / rawCol : 1;
  return raw.map(v => v * scale);
}

function appendScatterer(words: number[], profile: readonly number[], channels: readonly Pick<Channel, 'scatter' | 'dust' | 'phase'>[]) {
  words.push(...profile, ...channels.map(c => c.scatter), ...channels.map(c => c.dust - c.scatter));
  for (let i = 0; i < phaseAnglesRad.length; i++) for (const { phase } of channels) {
    const at = i * (phase.length - 1) / (phaseAnglesRad.length - 1);
    const low = Math.floor(at), high = Math.ceil(at);
    words.push(4 * Math.PI * (phase[low]! + (at - low) * (phase[high]! - phase[low]!)));
  }
}

// source: planet-sites/air.ts integrates to twelve scale heights.
export const airTopM = (scaleM: number, radiusM: number): number => Math.min(12 * scaleM, 2 * radiusM);

type Scatterer = Pick<Channel, 'scatter' | 'dust' | 'phase'>;
// source: grains of many kinds in one air add up, and each throws light about by its own share of it
function together(kinds: readonly (readonly Channel[])[]): Scatterer[] {
  return kinds[0]!.map((first, band) => {
    const all = kinds.map(channels => channels[band]!), scatter = all.reduce((sum, one) => sum + one.scatter, 0);
    return { scatter, dust: all.reduce((sum, one) => sum + one.dust, 0), phase: first.phase.map((_, angle) => all.reduce((sum, one) => sum + one.scatter * one.phase[angle]!, 0) / Math.max(scatter, 1e-30)) };
  });
}

export const skyProfile = (world: Planet, air: Air, light: Boundary): Float32Array => atOnce(skyProfileSteps(world, air, light));

export function* skyProfileSteps(world: Planet, air: Air, light: Boundary): Generator<void, Float32Array> {
  const { scaleM, at } = airColumn(world, air);
  // source: planet-air/air.py uses 512 samples and 44 (or 80 for deep) levels.
  const topM = airTopM(scaleM, light.radiusM);
  const heights = (count: number) => Array.from({ length: count }, (_, i) => {
    const u = i / (count - 1);
    return topM * u * u;
  });
  const levelCount = air.pressurePa > 5e5 || world.giant ? 80 : 44;
  const zM = heights(512), levelsM = heights(levelCount);
  const levels = zM.map(at), density = levels.map(level => level.density);
  const bandList = skyBandsUm.map(um => [[um, 1]] as [number, number][]);
  const channels = yield* channelSteps(air, world.gravity, { channels: bandList, z: 0 });
  const gas = channels.map(c => c.gas);
  const king = kingFactor(world.gases);
  const refr = skyBandsUm.map((um, i) => refractivity(gas[i]!, air, um, king));
  const words = [0, 0, 0, 0, 0, 0, light.radiusM, topM, light.radiusRad, light.oxygenCdM2,
    ...skyBandsUm, ...light.fluxWm2Um, ...light.albedo, ...refr, ...density, ...levelsM, ...skyRgb.flat()];
  for (const um of skyBandsUm) {
    words.push(...zM.map((h, i) => takenAt(world, scaleM, h, levels[i]!, um, light.ozone)), ...skyBandsUm.map(other => Number(um === other)));
  }
  words.push(...density, ...gas, 0, 0, 0, 0);
  for (const theta of phaseAnglesRad) {
    const value = rayleighPhase(Math.cos(theta), king);
    words.push(value, value, value, value);
  }
  const dust = air.dust.depth > 0;
  const junge = dust && world.water > 0 && (world.gases.o2 ?? 0) > 0 && world.warmth >= 200 && world.pressure < 3e5 && world.hazeKind !== 'sulphur';
  // source: OURS, a living world has the haze of its land and of its sea; what lies under another haze keeps that one everywhere
  let placed: readonly Scatterer[] = channels;
  if (dust && world.hazeKind === 'salt' && light.inland !== undefined) {
    const kinds: Channel[][] = [];
    for (const grains of hazeOver(air.dust.depth, light.inland, light.dry)) kinds.push(yield* channelSteps({ ...air, dust: grains }, world.gravity, { channels: bandList, z: 0 }));
    placed = kinds.length ? together(kinds) : channels.map(channel => ({ ...channel, scatter: 0, dust: 0 }));
  }
  if (dust) appendScatterer(words, hazeProfile(world, scaleM, zM), placed);
  if (junge) {
    // source: planet-air/air.py, stratospheric acid (Junge) layer at ~20 km (tau 0.005, r_eff 0.22 um, v_eff 0.25, n 1.43).
    const acidAir: Air = { ...air, dust: { depth: 0.005, radiusUm: 0.22, variance: 0.25, index: 1.43, absorbs: [[0.3, 0], [3, 0]] } };
    const acidChannels = yield* channelSteps(acidAir, world.gravity, { channels: bandList, z: 0 });
    const peakM = 2.4 * scaleM, widthM = 0.38 * scaleM;
    const raw = zM.map(h => Math.exp(-0.5 * ((h - peakM) / widthM) ** 2));
    appendScatterer(words, normalizedAerosol(zM, scaleM, raw), acidChannels);
  }
  const { grains: sand, at: sandAt } = desertDust(light.dry ?? 0);
  if (sand.length) {
    const kinds: Channel[][] = [];
    for (const grains of sand) kinds.push(yield* channelSteps({ ...air, dust: grains }, world.gravity, { channels: bandList, z: 0 }));
    appendScatterer(words, normalizedAerosol(zM, scaleM, zM.map(sandAt)), together(kinds));
  }
  const storm = light.dust;
  const airborne = storm !== undefined && storm.opticalDepth > 0 && storm.mixedDepthM > 0;
  if (airborne) {
    // source: weather/columns/condensate.ts, airborne dust mixed uniformly to the boundary layer top.
    const grains = { ...HAZE.dust, depth: storm.opticalDepth };
    const mineral = yield* channelSteps({ ...air, dust: grains }, world.gravity, { channels: bandList, z: 0 });
    const mixed = zM.map(h => Number(h < storm.mixedDepthM));
    appendScatterer(words, normalizedAerosol(zM, scaleM, mixed), mineral);
  }
  const data = Float32Array.from(words);
  new Uint32Array(data.buffer, 0, 6).set([skyBandsUm.length, zM.length, phaseAnglesRad.length, 1 + Number(dust) + Number(junge) + Number(!!sand.length) + Number(airborne), skyBandsUm.length, levelsM.length]);
  return data;
}
