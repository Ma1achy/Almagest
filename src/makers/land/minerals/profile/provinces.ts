import { broken } from '../../../../core/result';
import { clamp, dot, fbm, noise, smooth } from '../../terrain/noise';
import type { BodyRegime, GroundCauses } from '../world-profile';

function normalizeWeights(values: number[]): number[] {
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    values[i] = Math.max(0, values[i]!);
    sum += values[i]!;
  }
  if (!(sum > 0)) return values.map(() => 1 / values.length);
  for (let i = 0; i < values.length; i++) values[i] = values[i]! / sum;
  return values;
}

// source: deterministic 3D province weights on the unit sphere, seamless across all directions
export function rawProvinceWeights(
  regime: BodyRegime,
  seed: number,
  heatAxis: readonly [number, number, number],
  dir: readonly [number, number, number],
  depthShare = 0,
  ground?: GroundCauses,
): number[] {
  const dirVec: [number, number, number] = [dir[0], dir[1], dir[2]];
  const axisVec: [number, number, number] = [heatAxis[0], heatAxis[1], heatAxis[2]];
  const x = dirVec[0];
  const y = dirVec[1];
  const z = dirVec[2];
  const lat = Math.abs(z);
  const n1 = fbm(dirVec, 1.1, 1, 0.8, 0.02, seed + 11, 0.02);
  const n2 = fbm(dirVec, 0.55, 1, 0.75, 0.02, seed + 29, 0.02);
  const n3 = noise(x * 3.7, y * 3.7, z * 3.7, seed + 47);

  if (regime === 'gas-giant' || regime === 'ice-giant') {
    const band = smooth(-0.6, 0.7, Math.cos(z * 14) + 0.35 * n1);
    const d = clamp(depthShare, 0, 1);
    const cloud = smooth(0.22, 0.04, d);
    const deepEnv = smooth(0.04, 0.20, d) * smooth(0.55, 0.35, d);
    const mantle = smooth(0.35, 0.58, d) * smooth(0.88, 0.72, d);
    const core = smooth(0.72, 0.90, d);
    return normalizeWeights([cloud * (0.45 + 0.55 * band), cloud * (0.55 - 0.55 * band) + deepEnv, mantle, core]);
  }

  if (regime === 'comet') {
    const frost = smooth(-0.2, 0.8, n1 + 0.4 * lat);
    const hyper = smooth(0.2, 1.1, n2);
    return normalizeWeights([0.45 + 0.35 * frost, 0.15 + 0.25 * hyper, 0.25 + 0.35 * (1 - frost)]);
  }

  if (regime === 'small-body') {
    const regolith = smooth(-0.5, 0.6, n1);
    const deep = smooth(0.35, 1.1, n2);
    return normalizeWeights([0.55 * regolith + 0.15, 0.55 * (1 - regolith) + 0.15, 0.25 * deep]);
  }

  if (regime === 'icy-world') {
    const trail = smooth(-0.45, 0.85, dot(dirVec, axisVec) + 0.25 * n1);
    const chaos = smooth(0.1, 0.9, n2);
    const frost = 0.45 * (1 - 0.5 * chaos) * (1 - 0.4 * trail);
    const coarse = 0.35 * (1 - 0.4 * chaos);
    const sulphate = 0.25 * chaos * (1 - trail) + 0.06;
    const acid = 0.25 * trail * (0.4 + 0.6 * chaos) + 0.04;
    const halite = 0.18 * chaos * (0.5 + 0.5 * trail) + 0.03;
    return normalizeWeights([frost, coarse, sulphate, acid, halite]);
  }

  if (regime === 'volcanic-sulphur') {
    const plume = smooth(0.15, 0.95, n1);
    const flow = smooth(0.35, 1.05, n2);
    const pole = smooth(0.6, 0.92, lat + 0.12 * n3);
    const dark = 0.28 * flow;
    const red = 0.22 * plume * (1 - flow);
    const frost = 0.30 * (1 - pole) * (1 - flow) * (0.5 + 0.5 * smooth(-0.3, 0.6, n3));
    const plains = Math.max(0.1, 1 - dark - red - frost);
    return normalizeWeights([plains, frost, red, dark]);
  }

  if (regime === 'carbon-rock') {
    const belt = smooth(0.4, 1.1, Math.abs(n2));
    const lava = smooth(0.25, 0.95, n1);
    const frost = 0.35 * smooth(0.55, 0.9, lat + 0.15 * n3);
    return normalizeWeights([0.25 * lava + 0.05, 0.55 * (1 - belt) * (1 - lava), 0.35 * belt + 0.08, 0.10 + frost]);
  }

  if (regime === 'metal-rock') {
    const lava = smooth(0.2, 0.9, n1);
    const remnant = smooth(0.25, 0.95, n2);
    return normalizeWeights([0.28 * lava + 0.06, 0.48 * (1 - lava) * (1 - 0.6 * remnant), 0.25 * (1 - lava), 0.22 * remnant + 0.04]);
  }

  if (regime === 'wet-world') {
    if (!ground) return broken('a wet world tells its land, ranges, dryness and ice before its rocks are asked for');
    const continent = ground.land;
    const basin = continent * ground.low * smooth(-0.2, 0.7, n2);
    const mountain = continent * ground.range;
    const arid = continent * ground.dry * ground.low;
    const polar = ground.ice;
    const oceanic = (1 - continent) * (1 - 0.5 * polar);
    const granite = continent * (0.35 + 0.55 * mountain) * (1 - polar);
    const clastic = basin * 0.48 * (1 - polar);
    const carbonate = (1 - continent) * 0.22 + basin * 0.24 * (1 - polar);
    const evaporite = arid * 0.25 * (1 - polar);
    const ice = polar * 0.85;
    return normalizeWeights([oceanic, granite, clastic, carbonate, evaporite, ice]);
  }

  if (regime === 'arid-rock') {
    const low = ground ? ground.low : smooth(-0.15, 0.45, dot(dirVec, axisVec) + 0.3 * n1);
    const dust = smooth(-0.25, 0.65, n2);
    const clay = (1 - low) * smooth(0.2, 0.95, n3);
    const sulphate = smooth(0.3, 1.0, -n3) * (0.3 + 0.7 * low);
    const polar = smooth(0.84, 0.96, lat + 0.05 * n3);
    return normalizeWeights([
      (1 - low) * (1 - 0.5 * dust) * (1 - polar),
      low * (1 - 0.45 * dust) * (1 - polar),
      (0.28 + 0.42 * dust) * (1 - polar),
      (0.16 * clay + 0.03) * (1 - polar),
      (0.14 * sulphate + 0.02) * (1 - polar),
      polar * 0.9,
    ]);
  }

  if (regime === 'dense-cloud') {
    const highland = smooth(0.1, 0.75, n1);
    const rift = smooth(0.35, 1.0, n2);
    return normalizeWeights([0.58 * (1 - highland) + 0.12, 0.42 * highland + 0.08, 0.22 * rift + 0.04]);
  }

  // source: planet-elements/worlds.ts (cloud/planet-elements 3ae538810) airless lunar/mercurian dichotomy and province weights
  const heat = ground ? 2 * ground.low - 1 + 0.28 * n1 : dot(dirVec, axisVec) + 0.28 * n1;
  const hot = smooth(0.2, 0.8, heat);
  const lava = smooth(0.1, 0.7, heat + 0.35 * n2) * 0.55;
  const ti = smooth(0.15, 0.85, n3);
  const highland = Math.max(0.05, 1 - lava);
  return normalizeWeights([
    lava * (1 - 0.5 * ti) + 0.02,
    lava * 0.5 * ti + 0.01,
    highland * (1 - 0.25 * hot),
    highland * 0.18 * (0.4 + 0.6 * hot),
    0.04 + 0.14 * hot,
  ]);
}
