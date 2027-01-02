import { broken } from '../../../../core/result';
import { clamp, dot, fbm, noise, smooth } from '../../terrain/noise';
import type { CrustPlace } from '../../planet-sites/living/gives';
import { crustActivity } from '../metallogeny';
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
  crust?: CrustPlace,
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
  const tectonics = crust ? crustActivity(crust) : undefined;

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
    const chaos = clamp(smooth(0.1, 0.9, n2) + (tectonics ? 0.35 * (tectonics.edgeProximity + tectonics.vent) : 0), 0, 1);
    const frost = 0.45 * (1 - 0.5 * chaos) * (1 - 0.4 * trail);
    const coarse = 0.35 * (1 - 0.4 * chaos) + (tectonics ? 0.25 * tectonics.edgeProximity : 0);
    const sulphate = 0.25 * chaos * (1 - trail) + 0.06 + (tectonics ? 0.18 * tectonics.vent : 0);
    const acid = 0.25 * trail * (0.4 + 0.6 * chaos) + 0.04;
    const halite = 0.18 * chaos * (0.5 + 0.5 * trail) + 0.03;
    return normalizeWeights([frost, coarse, sulphate, acid, halite]);
  }

  if (regime === 'volcanic-sulphur') {
    const plume = clamp(smooth(0.15, 0.95, n1) + (tectonics ? 0.45 * tectonics.vent : 0), 0, 1);
    const flow = clamp(smooth(0.35, 1.05, n2) + (tectonics ? 0.35 * tectonics.vent + 0.20 * tectonics.spreading : 0), 0, 1);
    const pole = smooth(0.6, 0.92, lat + 0.12 * n3);
    const dark = 0.28 * flow;
    const red = 0.22 * plume * (1 - flow);
    const frost = 0.30 * (1 - pole) * (1 - flow) * (0.5 + 0.5 * smooth(-0.3, 0.6, n3));
    const plains = Math.max(0.1, 1 - dark - red - frost);
    return normalizeWeights([plains, frost, red, dark]);
  }

  if (regime === 'carbon-rock') {
    const belt = clamp(smooth(0.4, 1.1, Math.abs(n2)) + (tectonics ? 0.30 * tectonics.convergent : 0), 0, 1);
    const lava = clamp(smooth(0.25, 0.95, n1) + (tectonics ? 0.35 * (tectonics.vent + tectonics.spreading) : 0), 0, 1);
    const frost = 0.35 * smooth(0.55, 0.9, lat + 0.15 * n3);
    return normalizeWeights([0.25 * lava + 0.05, 0.55 * (1 - belt) * (1 - lava), 0.35 * belt + 0.08, 0.10 + frost]);
  }

  if (regime === 'metal-rock') {
    const lava = clamp(smooth(0.2, 0.9, n1) + (tectonics ? 0.35 * (tectonics.vent + tectonics.spreading) : 0), 0, 1);
    const remnant = smooth(0.25, 0.95, n2);
    return normalizeWeights([0.28 * lava + 0.06, 0.48 * (1 - lava) * (1 - 0.6 * remnant), 0.25 * (1 - lava), 0.22 * remnant + 0.04]);
  }

  if (regime === 'wet-world') {
    if (!ground && !crust) return broken('a wet world tells its land, ranges, dryness and ice before its rocks are asked for');
    const continent = ground ? ground.land : crust!.continental ? 1 : 0;
    const low = ground ? ground.low : 1 - (tectonics ? tectonics.convergent : 0);
    const range = ground ? ground.range : tectonics ? tectonics.convergent : 0;
    const dry = ground ? ground.dry : smooth(0.2, 0.7, 1 - lat) * smooth(0.1, 0.8, n3);
    const polar = ground ? ground.ice : smooth(0.82, 0.96, lat + 0.05 * n3);
    const basin = continent * low * smooth(-0.2, 0.7, n2);
    const mountain = clamp(continent * range + (tectonics ? 0.45 * tectonics.convergent : 0), 0, 1);
    const arid = continent * dry * low;
    const ridgeBoost = tectonics ? 0.45 * tectonics.spreading + 0.35 * tectonics.vent + 0.25 * tectonics.youngFloor * (1 - continent) : 0;
    const floorCover = tectonics ? 0.22 * tectonics.oldFloor * (1 - continent) : 0;
    const oceanic = ((1 - continent) + ridgeBoost) * (1 - 0.5 * polar);
    const granite = (continent * (0.35 + 0.55 * mountain) + (tectonics ? 0.30 * tectonics.convergent : 0)) * (1 - polar);
    const clastic = (basin * 0.48 + (tectonics ? 0.14 * continent * tectonics.oldFloor : 0)) * (1 - polar);
    const carbonate = ((1 - continent) * 0.22 + floorCover + basin * 0.24) * (1 - polar);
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
    const youngLava = tectonics ? 0.40 * tectonics.vent + 0.30 * tectonics.spreading + 0.25 * tectonics.youngFloor : 0;
    const oldHighland = tectonics ? 0.25 * tectonics.oldFloor : 0;
    return normalizeWeights([
      ((1 - low) * (1 - 0.5 * dust) + oldHighland) * (1 - polar),
      (low * (1 - 0.45 * dust) + youngLava) * (1 - polar),
      (0.28 + 0.42 * dust) * (1 - polar),
      (0.16 * clay + 0.03 + (tectonics ? 0.14 * tectonics.convergent : 0)) * (1 - polar),
      (0.14 * sulphate + 0.02) * (1 - polar),
      polar * 0.9,
    ]);
  }

  if (regime === 'dense-cloud') {
    const highland = clamp(smooth(0.1, 0.75, n1) + (tectonics ? 0.30 * tectonics.oldFloor : 0), 0, 1);
    const rift = clamp(smooth(0.35, 1.0, n2) + (tectonics ? 0.45 * (tectonics.vent + tectonics.spreading) : 0), 0, 1);
    return normalizeWeights([0.58 * (1 - highland) + 0.12, 0.42 * highland + 0.08, 0.22 * rift + 0.04]);
  }

  // source: planet-elements/worlds.ts (cloud/planet-elements 3ae538810) airless lunar/mercurian dichotomy and province weights
  const heat = ground ? 2 * ground.low - 1 + 0.28 * n1 : dot(dirVec, axisVec) + 0.28 * n1;
  const hot = smooth(0.2, 0.8, heat);
  const lava = clamp(
    smooth(0.1, 0.7, heat + 0.35 * n2) * 0.55 + (tectonics ? 0.30 * tectonics.vent + 0.22 * tectonics.spreading + 0.15 * tectonics.youngFloor : 0),
    0,
    0.88,
  );
  const ti = smooth(0.15, 0.85, n3);
  const highland = Math.max(0.05, 1 - lava + (tectonics ? 0.20 * tectonics.oldFloor : 0));
  return normalizeWeights([
    lava * (1 - 0.5 * ti) + 0.02,
    lava * 0.5 * ti + 0.01,
    highland * (1 - 0.25 * hot),
    highland * 0.18 * (0.4 + 0.6 * hot),
    0.04 + 0.14 * hot,
  ]);
}
