import { childOf, draw } from '../../../core/chain';
import { broken, failed, succeeded, type Result } from '../../../core/result';
import type { Moment } from '../../../universe/time/clock';
import { atomicMassU, elements, emptyInventory, inventory, totalMass, type Inventory } from '../../../universe/elements';
import { solar } from '../../../universe/time/solar';
import { dryGas } from '../../../universe/systems/air/atmosphere';
import { condensation } from '../../../universe/systems/orbits/condensation';
import { EARTH_KG, SUN_K, SUN_KG, bodyOf, gravity, luminosity, ownSeed, starsUnder, worldSeed, type Body, type StarSystem } from '../../../universe/systems/record';
import { clamp, dot, fbm, noise, smooth, unit } from '../noise';
import { MINERAL_CONTENT, blendMixes, elementIndexOf, inventoryOfMix, normalizeMix, type MineralMix, type MineralName } from './catalogue';
import { airSeaAtMoment, type AirSeaState, type ChemistryTimeError } from './chemistry-time';
import { differentiateCrust, normativeMinerals, oxidesFromInventory } from './norm';
import { LUNAR_SOIL_OPTICS, type SoilOptics } from './optics';

export type BodyRegime =
  | 'airless-rock'
  | 'arid-rock'
  | 'wet-world'
  | 'dense-cloud'
  | 'icy-world'
  | 'volcanic-sulphur'
  | 'carbon-rock'
  | 'metal-rock'
  | 'small-body'
  | 'comet'
  | 'ice-giant'
  | 'gas-giant';

export const BODY_REGIMES: readonly BodyRegime[] = [
  'airless-rock', 'arid-rock', 'wet-world', 'dense-cloud', 'icy-world', 'volcanic-sulphur',
  'carbon-rock', 'metal-rock', 'small-body', 'comet', 'ice-giant', 'gas-giant',
];

export interface GroundCauses {
  readonly land: number;
  readonly low: number;
  readonly range: number;
  readonly dry: number;
  readonly ice: number;
}
export type GroundAt = (dir: readonly [number, number, number]) => GroundCauses | undefined;

export interface LithologyUnit {
  readonly id: string;
  readonly rockName: string;
  readonly stratum: 'lava' | 'sediment' | 'upper' | 'lower' | 'mantle' | 'ice' | 'envelope' | 'core';
  readonly meltFraction: number;
  readonly minerals: MineralMix;
  readonly elements: Inventory;
  readonly soilOptics: SoilOptics;
  readonly areaShare: number;
  readonly matterBase: string;
  readonly why: string;
}

export interface WorldMineralProfile {
  readonly bodyId: string;
  readonly seed: number;
  readonly regime: BodyRegime;
  readonly massKg: number;
  readonly radiusM: number;
  readonly gravityMs2: number;
  readonly ageGyr: number;
  readonly warmthK: number;
  readonly pressurePa: number;
  readonly fluxWm2: number;
  readonly starTemperatureK: number;
  readonly tideWm2: number;
  readonly firstCrust: 'plagioclase' | 'graphite' | 'none';
  readonly anorthiteNumber: number;
  readonly crust: Inventory;
  readonly units: readonly LithologyUnit[];
  readonly airSea: AirSeaState;
  readonly heatAxis: readonly [number, number, number];
  readonly hostGiantDipoleT: number;
  readonly hostOrbitRadii: number;
}

// source: total solar irradiance, IAU 2015 resolution B3, W/m^2
const SUN_AT_EARTH_WM2 = 1361;

// source: Fibonacci sphere, equal areas (Gonzalez 2010)
const QUADRATURE_COUNT = 512;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const SPHERE_QUADRATURE: readonly (readonly [number, number, number])[] = Array.from(
  { length: QUADRATURE_COUNT },
  (_, i) => {
    const z = 1 - (2 * i + 1) / QUADRATURE_COUNT;
    const radius = Math.sqrt(Math.max(0, 1 - z * z));
    const phi = i * GOLDEN_ANGLE;
    return [radius * Math.cos(phi), radius * Math.sin(phi), z] as const;
  },
);

function normalizeInventory(inv: Inventory): Inventory {
  const sum = totalMass(inv);
  if (!(sum > 0)) return emptyInventory();
  return inventory(e => Math.max(0, inv[e]) / sum);
}

// source: shares of rock and ice as universe/systems/make.ts `company` gives moons, for bodies with no record of their making (prior)
function inventoriesWithoutMix(
  body: Body,
  systemElements: Inventory,
): { readonly bulk: Inventory; readonly crust: Inventory; readonly mantle: Inventory; readonly sea: Inventory; readonly air: Inventory; readonly gasShare: number; readonly waterShare: number } {
  const cond = condensation(systemElements);
  const dry = inventory(e => cond.rock[e] + cond.sulphide[e] + cond.soot[e]);
  const dryNorm = normalizeInventory(dry);
  const waterNorm = normalizeInventory(cond.water);
  const volIce = normalizeInventory(inventory(e =>
    cond.water[e] + (body.warmth < 150 ? cond.co2[e] + cond.ammonia[e] : 0)
    + (body.warmth < 60 ? cond.methane[e] + cond.co[e] + cond.nitrogen[e] : 0),
  ));

  if (body.make === 'giant' || body.make === 'neptune') {
    const heavyShare = body.make === 'giant' ? 0.08 : 0.72;
    const bulk = normalizeInventory(inventory(e => (1 - heavyShare) * systemElements[e] + heavyShare * volIce[e]));
    const air = normalizeInventory(systemElements);
    const mantle = normalizeInventory(inventory(e => 0.7 * volIce[e] + 0.3 * dryNorm[e]));
    const crust = air;
    return { bulk, crust, mantle, sea: emptyInventory(), air, gasShare: 1 - heavyShare, waterShare: heavyShare * 0.5 };
  }

  if (body.kind === 'comet') {
    const bulk = normalizeInventory(inventory(e => 0.45 * dryNorm[e] + 0.55 * volIce[e]));
    return { bulk, crust: bulk, mantle: bulk, sea: emptyInventory(), air: emptyInventory(), gasShare: 0, waterShare: 0.45 };
  }

  if (body.make === 'ice') {
    const bulk = normalizeInventory(inventory(e => 0.45 * dryNorm[e] + 0.55 * volIce[e]));
    const crust = normalizeInventory(inventory(e => 0.15 * dryNorm[e] + 0.85 * volIce[e]));
    return { bulk, crust, mantle: bulk, sea: emptyInventory(), air: emptyInventory(), gasShare: 0, waterShare: 0.5 };
  }

  if (body.make === 'soot') {
    const bulk = normalizeInventory(inventory(e => 0.78 * dryNorm[e] + 0.14 * normalizeInventory(cond.soot)[e] + 0.08 * waterNorm[e]));
    return { bulk, crust: bulk, mantle: bulk, sea: emptyInventory(), air: emptyInventory(), gasShare: 0, waterShare: 0.08 };
  }

  // source: silicate crust enrichment relative to bulk rock matching src/universe/systems/orbits/partition.ts
  const crust = normalizeInventory(inventory(e => {
    const boost = e === 'Al' ? 2.8 : e === 'Ca' ? 2.2 : e === 'Na' ? 3.5 : e === 'Si' ? 1.5
      : e === 'Cl' ? 4.0 : e === 'Fe' ? 0.45 : e === 'Mg' ? 0.45 : e === 'Ni' ? 0.05 : 1;
    return dryNorm[e] * boost;
  }));
  const waterShare = body.make === 'sea' ? 0.002 : 0.0002;
  const sea = body.make === 'sea' ? inventory(e => waterNorm[e] * waterShare) : emptyInventory();
  return { bulk: dryNorm, crust, mantle: dryNorm, sea, air: emptyInventory(), gasShare: 0, waterShare };
}

function classifyRegime(body: Body, surface: Inventory): BodyRegime {
  if (body.make === 'giant') return 'gas-giant';
  if (body.make === 'neptune') return 'ice-giant';
  if (body.kind === 'comet') return 'comet';
  if (body.make === 'ice') return 'icy-world';
  if ((body.tide ?? 0) > 0.5) return 'volcanic-sulphur';
  if (body.kind === 'dwarf' || body.make === 'soot' || body.mass < 5e19) return 'small-body';

  const cMol = surface.C / atomicMassU.C;
  const oMol = Math.max(surface.O / atomicMassU.O, 1e-9);
  if (cMol / oMol > 0.8 && surface.C > 0.08) return 'carbon-rock';

  const feShare = surface.Fe + surface.Ni;
  const silShare = surface.Si + surface.Mg + surface.Al + surface.Ca;
  if (feShare > 0.55 && feShare > 1.8 * Math.max(silShare, 1e-6)) return 'metal-rock';

  if (body.make === 'cloud' || body.air > 5e5) return 'dense-cloud';
  if (body.make === 'sea') return 'wet-world';
  if (body.air > 50) return 'arid-rock';
  return 'airless-rock';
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

const SINKHORN_ROUNDS = 64;

// source: iterative proportional fitting (Sinkhorn 1967): what all units hold together is the crust, element by element
function balanceUnitInventories(
  rawUnits: readonly Inventory[],
  areaShares: readonly number[],
  target: Inventory,
): Inventory[] {
  const unitCount = rawUnits.length;
  const matrix = rawUnits.map(unitInv => {
    const row = emptyInventory();
    for (const el of elements) row[el] = target[el] > 0 ? Math.max(unitInv[el], target[el] * 1e-4) : 0;
    return row;
  });

  const columns = () => {
    for (const el of elements) {
      let colSum = 0;
      for (let u = 0; u < unitCount; u++) colSum += areaShares[u]! * matrix[u]![el];
      if (colSum > 0 && target[el] > 0) {
        const scale = target[el] / colSum;
        for (let u = 0; u < unitCount; u++) matrix[u]![el] *= scale;
      } else {
        for (let u = 0; u < unitCount; u++) matrix[u]![el] = 0;
      }
    }
  };
  for (let iter = 0; iter < SINKHORN_ROUNDS; iter++) {
    columns();
    for (let u = 0; u < unitCount; u++) {
      const rowSum = totalMass(matrix[u]!);
      if (rowSum > 0) {
        for (const el of elements) matrix[u]![el] /= rowSum;
      }
    }
  }
  columns();
  return matrix;
}

function consumeStoichiometric(
  left: Inventory,
  mineral: MineralName,
  targetMass: number,
): number {
  if (!(targetMass > 0)) return 0;
  const content = MINERAL_CONTENT[mineral];
  let maxMass = targetMass;
  for (const el of elements) {
    if (el === 'rest') continue;
    const share = content[elementIndexOf(el)]!;
    if (share > 0) maxMass = Math.min(maxMass, left[el] / share);
  }
  const restShare = content[elementIndexOf('K')]! + content[elementIndexOf('Ti')]!
    + content[elementIndexOf('P')]! + content[elementIndexOf('Th')]! + content[elementIndexOf('U')]!;
  if (restShare > 0) maxMass = Math.min(maxMass, left.rest / restShare);
  if (!(maxMass > 1e-9)) return 0;
  for (const el of elements) {
    if (el === 'rest') continue;
    const share = content[elementIndexOf(el)]!;
    if (share > 0) left[el] = Math.max(0, left[el] - maxMass * share);
  }
  if (restShare > 0) left.rest = Math.max(0, left.rest - maxMass * restShare);
  return maxMass;
}

function mineralizeUnit(
  balancedInv: Inventory,
  templateMix: MineralMix,
  ageGyr: number,
  mode: 'igneous' | 'weathered' | 'sediment' | 'evaporite' | 'ice' | 'carbon' | 'metal' | 'sulphur' | 'envelope',
): MineralMix {
  if (mode === 'envelope') return normalizeMix(templateMix);

  const left: Inventory = { ...balancedInv };
  const built: MineralMix = {};
  const take = (mineral: MineralName, target: number) => {
    const mass = consumeStoichiometric(left, mineral, target);
    if (mass > 0) built[mineral] = (built[mineral] ?? 0) + mass;
  };

  if (mode === 'ice') {
    take('waterIce', 0.95);
    take('co2Ice', 0.35);
    take('so2Ice', 0.35);
    take('nh3Ice', 0.25);
    take('ch4Ice', 0.25);
    take('coIce', 0.25);
    take('n2Ice', 0.25);
  } else if (mode === 'evaporite') {
    take('halite', 0.55);
    take('gypsum', 0.35);
    take('kieserite', 0.30);
    take('epsomite', 0.35);
    take('natrite', 0.20);
  } else if (mode === 'weathered') {
    take('haematite', 0.08);
    take('goethite', 0.10);
    take('nontronite', 0.22);
    take('kaolinite', 0.25);
    take('illite', 0.20);
    take('saponite', 0.20);
    take('serpentine', 0.15);
  } else if (mode === 'sediment') {
    take('calcite', 0.65);
    take('dolomite', 0.25);
    take('illite', 0.25);
    take('kaolinite', 0.15);
    take('goethite', 0.06);
  } else if (mode === 'carbon') {
    take('carbide', 0.35);
    take('diamond', 0.25);
    take('graphite', 0.70);
    take('tar', 0.35);
    take('tholin', 0.25);
  } else if (mode === 'metal') {
    take('troilite', 0.45);
    take('kamacite', 0.90);
  } else if (mode === 'sulphur') {
    take('so2Ice', 0.45);
    take('sulphur', 0.55);
    take('redSulphur', 0.20);
    take('acidHydrate', 0.45);
  }

  const remainingMass = totalMass(left);
  if (remainingMass > 1e-6) {
    const parsed = oxidesFromInventory(left, ageGyr);
    if (parsed.ok) {
      const remainderNorm = normativeMinerals(parsed.value.rock);
      for (const key in remainderNorm) {
        const name = key as MineralName;
        built[name] = (built[name] ?? 0) + remainingMass * remainderNorm[name]!;
      }
    }
  }

  const builtTotal = Object.values(built).reduce((sum, value) => sum + (value ?? 0), 0);
  return builtTotal > 0 ? normalizeMix(built) : normalizeMix(templateMix);
}

interface RawUnitBlueprint {
  readonly id: string;
  readonly rockName: string;
  readonly stratum: LithologyUnit['stratum'];
  readonly meltFraction: number;
  readonly template: MineralMix;
  readonly mode: Parameters<typeof mineralizeUnit>[3];
  readonly soilOptics: SoilOptics;
  readonly matterBase: string;
  readonly why: string;
}

function buildRawBlueprints(
  regime: BodyRegime,
  massEarth: number,
  surface: Inventory,
  ageGyr: number,
  waterShare: number,
): { readonly blueprints: RawUnitBlueprint[]; readonly firstCrust: 'plagioclase' | 'graphite' | 'none'; readonly anorthiteNumber: number } {
  const parsed = oxidesFromInventory(surface, ageGyr);
  const ox = parsed.ok ? parsed.value : {
    rock: { SiO2: 50, Al2O3: 12, FeO: 10, MgO: 12, CaO: 10, Na2O: 3, K2O: 1, TiO2: 1, P2O5: 0.2, S: 0.5 },
    waterShare: 0, carbonShare: 0, metalShare: 0, haliteShare: 0, sulphurShare: 0, redoxRatio: 1,
  };
  const lith = differentiateCrust({
    massEarth,
    silicate: ox.rock,
    metalShare: ox.metalShare,
    carbonShare: ox.carbonShare,
    waterShare,
  });
  const wetOptics: SoilOptics = { grainSizeUm: 180, nanophaseIronPerFeO: 0, impactGlassShare: 0 };
  const dustOptics: SoilOptics = { grainSizeUm: 34, nanophaseIronPerFeO: 0, impactGlassShare: 0 };
  const iceOptics: SoilOptics = { grainSizeUm: 240, nanophaseIronPerFeO: 0, impactGlassShare: 0 };
  const metalOptics: SoilOptics = { grainSizeUm: 65, nanophaseIronPerFeO: 0.002, impactGlassShare: 0.1 };

  if (regime === 'gas-giant' || regime === 'ice-giant') {
    const isIce = regime === 'ice-giant';
    return {
      firstCrust: 'none',
      anorthiteNumber: lith.anorthiteNumber,
      blueprints: [
        { id: 'upper-cloud', rockName: isIce ? 'methane-ammonia cloud deck' : 'ammonia cloud deck', stratum: 'envelope', meltFraction: 0, template: isIce ? { ch4Ice: 0.55, nh3Ice: 0.30, waterIce: 0.15 } : { nh3Ice: 0.55, waterIce: 0.35, sulphur: 0.10 }, mode: 'envelope', soilOptics: iceOptics, matterBase: 'snow', why: 'Condensed volatile cloud tops floating in a hydrogen-helium atmosphere' },
        { id: 'deep-envelope', rockName: 'deep molecular gas envelope', stratum: 'envelope', meltFraction: 0, template: { waterIce: 0.50, ch4Ice: 0.30, nh3Ice: 0.20 }, mode: 'envelope', soilOptics: iceOptics, matterBase: 'snow', why: 'High-pressure molecular hydrogen, helium and dissolved ices below the cloud tops' },
        { id: 'mantle', rockName: isIce ? 'superionic water-ammonia mantle' : 'metallic hydrogen mantle', stratum: 'mantle', meltFraction: 0, template: isIce ? { waterIce: 0.65, nh3Ice: 0.20, ch4Ice: 0.15 } : { waterIce: 0.55, forsterite: 0.25, kamacite: 0.20 }, mode: 'envelope', soilOptics: iceOptics, matterBase: 'blue ice', why: isIce ? 'Megabar water, ammonia and methane compressed into a conducting superionic ice mantle' : 'Megabar pressure ionised hydrogen into a conducting metallic fluid' },
        { id: 'core', rockName: 'high-pressure rock-iron core', stratum: 'core', meltFraction: 0, template: blendMixes([lith.mantle, 0.55], [{ kamacite: 0.85, troilite: 0.15 }, 0.45]), mode: 'igneous', soilOptics: metalOptics, matterBase: 'basalt', why: 'Dense refractory silicate and iron-nickel core accreted before envelope capture' },
      ],
    };
  }

  if (regime === 'comet') {
    return {
      firstCrust: 'none',
      anorthiteNumber: lith.anorthiteNumber,
      blueprints: [
        { id: 'comet-ice', rockName: 'water ice and chondritic dust', stratum: 'ice', meltFraction: 0, template: blendMixes([{ waterIce: 0.65, co2Ice: 0.15, nh3Ice: 0.05 }, 0.65], [lith.mantle, 0.25], [{ tar: 0.7, tholin: 0.3 }, 0.10]), mode: 'ice', soilOptics: dustOptics, matterBase: 'old ice', why: 'Primitive outer-disc ices and unmelted silicate grains preserved in low gravity' },
        { id: 'comet-hyper', rockName: 'hypervolatile frost pocket', stratum: 'ice', meltFraction: 0, template: { coIce: 0.35, co2Ice: 0.30, ch4Ice: 0.20, n2Ice: 0.15 }, mode: 'ice', soilOptics: iceOptics, matterBase: 'dry ice', why: 'Cold-trapped CO, CO2, methane and nitrogen ices below sublimation temperature' },
        { id: 'comet-crust', rockName: 'sublimated organic lag crust', stratum: 'upper', meltFraction: 0, template: blendMixes([{ tar: 0.55, tholin: 0.25, serpentine: 0.20 }, 0.6], [lith.mantle, 0.4]), mode: 'carbon', soilOptics: dustOptics, matterBase: 'dark sand', why: 'Solar heating sublimated surface ices, leaving a dark organic and dust lag' },
      ],
    };
  }

  if (regime === 'small-body') {
    const wetCarb = blendMixes([{ serpentine: 0.55, cronstedtite: 0.45 }, 0.5], [lith.mantle, 0.35], [{ tar: 0.6, magnetite: 0.25, troilite: 0.15 }, 0.15]);
    return {
      firstCrust: lith.firstCrust,
      anorthiteNumber: lith.anorthiteNumber,
      blueprints: [
        { id: 'chondrite', rockName: 'undifferentiated chondrite regolith', stratum: 'upper', meltFraction: 0, template: blendMixes([lith.mantle, 0.85], [{ kamacite: 0.55, troilite: 0.45 }, 0.15]), mode: 'igneous', soilOptics: { grainSizeUm: 75, nanophaseIronPerFeO: 0.001, impactGlassShare: 0.06 }, matterBase: 'gravel', why: 'Low-gravity rubble never melted fully, keeping primitive silicate, metal and sulphide' },
        { id: 'carbonaceous', rockName: 'hydrated carbonaceous rock', stratum: 'upper', meltFraction: 0, template: wetCarb, mode: 'weathered', soilOptics: dustOptics, matterBase: 'stained soil', why: 'Early aqueous alteration turned primitive silicates into phyllosilicates and organics' },
        { id: 'excavated-interior', rockName: 'excavated interior rock', stratum: 'lower', meltFraction: 0.05, template: lith.basaltLow, mode: 'igneous', soilOptics: { grainSizeUm: 95, nanophaseIronPerFeO: 0.0004, impactGlassShare: 0.03 }, matterBase: 'fresh rock', why: 'Impact excavation exposed fresher interior rock from beneath the regolith' },
      ],
    };
  }

  if (regime === 'icy-world') {
    return {
      firstCrust: 'none',
      anorthiteNumber: lith.anorthiteNumber,
      blueprints: [
        { id: 'water-frost', rockName: 'fine water ice frost', stratum: 'ice', meltFraction: 0, template: { waterIce: 0.96, co2Ice: 0.04 }, mode: 'ice', soilOptics: { grainSizeUm: 120, nanophaseIronPerFeO: 0, impactGlassShare: 0 }, matterBase: 'snow', why: 'Fresh fine-grained water frost deposited on a cold icy shell' },
        { id: 'coarse-ice', rockName: 'tectonic coarse water ice', stratum: 'ice', meltFraction: 0, template: { waterIce: 0.94, epsomite: 0.04, nh3Ice: 0.02 }, mode: 'ice', soilOptics: { grainSizeUm: 800, nanophaseIronPerFeO: 0, impactGlassShare: 0 }, matterBase: 'blue ice', why: 'Annealed and fractured ice crust exposed along tectonic bands and ridges' },
        { id: 'brine-sulphate', rockName: 'magnesium sulphate brine crust', stratum: 'sediment', meltFraction: 0, template: { epsomite: 0.58, waterIce: 0.36, tholin: 0.06 }, mode: 'evaporite', soilOptics: iceOptics, matterBase: 'ice stain', why: 'Subsurface ocean brine welled up through fractures and froze into hydrated sulphate' },
        { id: 'radiolytic-acid', rockName: 'irradiated acid hydrate and sulphur', stratum: 'sediment', meltFraction: 0, template: { acidHydrate: 0.56, waterIce: 0.26, redSulphur: 0.09, sulphur: 0.03, tholin: 0.06 }, mode: 'sulphur', soilOptics: iceOptics, matterBase: 'first ice stain', why: 'Magnetospheric particle irradiation converted surface ice and sulphur into acid hydrate' },
        { id: 'irradiated-salt', rockName: 'irradiated chloride salt chaos', stratum: 'sediment', meltFraction: 0, template: { halite: 0.50, waterIce: 0.40, redSulphur: 0.05, tholin: 0.05 }, mode: 'evaporite', soilOptics: iceOptics, matterBase: 'ice stain', why: 'Upwelled chloride salts discoloured by energetic particle colour centres' },
      ],
    };
  }

  if (regime === 'volcanic-sulphur') {
    return {
      firstCrust: 'none',
      anorthiteNumber: lith.anorthiteNumber,
      blueprints: [
        { id: 'sulphur-plains', rockName: 'sulphur plains', stratum: 'sediment', meltFraction: 0, template: { sulphur: 0.38, so2Ice: 0.46, redSulphur: 0.08, enstatite: 0.08 }, mode: 'sulphur', soilOptics: { grainSizeUm: 60, nanophaseIronPerFeO: 0, impactGlassShare: 0 }, matterBase: 'sulphur ash', why: 'Tidal volcanism mantled the surface with condensed elemental sulphur and SO2 frost' },
        { id: 'so2-frost', rockName: 'sulphur dioxide frost', stratum: 'ice', meltFraction: 0, template: { so2Ice: 0.92, sulphur: 0.08 }, mode: 'ice', soilOptics: iceOptics, matterBase: 'dry ice', why: 'Volcanic SO2 gas condensed as bright frost across cool plains' },
        { id: 'red-sulphur', rockName: 'short-chain red sulphur pyroclastics', stratum: 'sediment', meltFraction: 0, template: { redSulphur: 0.58, sulphur: 0.32, so2Ice: 0.10 }, mode: 'sulphur', soilOptics: dustOptics, matterBase: 'sulphur ash', why: 'Plume fallout trapped unstable red sulphur chains around active vents' },
        { id: 'silicate-lava', rockName: 'ultramafic silicate lava', stratum: 'lava', meltFraction: 0.25, template: blendMixes([lith.basaltHigh, 0.88], [{ troilite: 0.04, magnetite: 0.08 }, 0.12]), mode: 'igneous', soilOptics: wetOptics, matterBase: 'lava rock', why: 'High-temperature tidal melting erupted dark magnesium-rich silicate lava flows' },
      ],
    };
  }

  if (regime === 'carbon-rock') {
    return {
      firstCrust: 'graphite',
      anorthiteNumber: lith.anorthiteNumber,
      blueprints: [
        { id: 'tar-plain', rockName: 'frozen hydrocarbon plain', stratum: 'lava', meltFraction: 0.08, template: { tar: 0.68, tholin: 0.24, graphite: 0.08 }, mode: 'carbon', soilOptics: dustOptics, matterBase: 'dark sand', why: 'Low basins collected dark refractory organic tar and irradiated tholins' },
        { id: 'graphite-crust', rockName: 'floated graphite crust', stratum: 'upper', meltFraction: 0.10, template: { graphite: 0.82, carbide: 0.12, tar: 0.06 }, mode: 'carbon', soilOptics: LUNAR_SOIL_OPTICS, matterBase: 'basalt', why: 'Excess carbon floated above a reduced magma ocean to build a primary graphite crust' },
        { id: 'diamond-carbide', rockName: 'diamond and silicon carbide lower crust', stratum: 'lower', meltFraction: 0.15, template: { diamond: 0.42, carbide: 0.36, enstatite: 0.22 }, mode: 'carbon', soilOptics: wetOptics, matterBase: 'fresh rock', why: 'High-pressure carbon-rich crust formed diamond and silicon carbide exposed by rifts or impacts' },
        { id: 'organic-frost', rockName: 'polar organic frost', stratum: 'ice', meltFraction: 0, template: { tholin: 0.72, tar: 0.18, ch4Ice: 0.10 }, mode: 'carbon', soilOptics: dustOptics, matterBase: 'stained soil', why: 'Cold latitudes trapped polymerized tholin and organic frost' },
      ],
    };
  }

  if (regime === 'metal-rock') {
    return {
      firstCrust: 'none',
      anorthiteNumber: lith.anorthiteNumber,
      blueprints: [
        { id: 'sulphide-lava', rockName: 'ferrovolcanic sulphide lava', stratum: 'lava', meltFraction: 0.15, template: { troilite: 0.64, kamacite: 0.36 }, mode: 'metal', soilOptics: metalOptics, matterBase: 'lava rock', why: 'Late-freezing iron-sulphide melt broke through the solid metallic shell' },
        { id: 'metal-regolith', rockName: 'metallic iron-nickel regolith', stratum: 'upper', meltFraction: 0, template: blendMixes([{ kamacite: 0.88, troilite: 0.06 }, 0.94], [lith.mantle, 0.06]), mode: 'metal', soilOptics: metalOptics, matterBase: 'gravel', why: 'Exposed core metal shattered by micrometeorites and dusted with silicate slag' },
        { id: 'solid-metal', rockName: 'solid kamacite bedrock', stratum: 'lower', meltFraction: 0, template: { kamacite: 0.96, troilite: 0.04 }, mode: 'metal', soilOptics: metalOptics, matterBase: 'fresh rock', why: 'Intact crystalline iron-nickel metal exposed on steep walls and crater floors' },
        { id: 'mantle-remnant', rockName: 'silicate mantle slag', stratum: 'mantle', meltFraction: 0.05, template: blendMixes([lith.mantle, 0.80], [{ kamacite: 1 }, 0.20]), mode: 'igneous', soilOptics: metalOptics, matterBase: 'basalt', why: 'Surviving patch of silicate mantle left after a stripping giant impact' },
      ],
    };
  }

  if (regime === 'wet-world') {
    return {
      firstCrust: lith.firstCrust,
      anorthiteNumber: lith.anorthiteNumber,
      blueprints: [
        { id: 'oceanic-basalt', rockName: 'oceanic basalt', stratum: 'lava', meltFraction: 0.14, template: lith.basaltHigh, mode: 'igneous', soilOptics: wetOptics, matterBase: 'basalt', why: 'Decompression partial melting of mantle rock along spreading ridges built mafic oceanic crust' },
        { id: 'continental-granite', rockName: 'continental granite', stratum: 'upper', meltFraction: 0.08, template: blendMixes([lith.felsic, 0.85], [{ biotite: 0.10, apatite: 0.05 }, 0.15]), mode: 'igneous', soilOptics: wetOptics, matterBase: 'sandstone', why: 'Hydrous remelting above subduction zones evolved silica-rich buoyant continental crust' },
        { id: 'clastic-sediment', rockName: 'sandstone and shale', stratum: 'sediment', meltFraction: 0, template: { quartz: 0.52, illite: 0.24, kaolinite: 0.12, goethite: 0.07, orthoclase: 0.05 }, mode: 'sediment', soilOptics: wetOptics, matterBase: 'sandstone', why: 'Rivers eroded upland silicates and deposited sorted quartz sand and clay beds in basins' },
        { id: 'carbonate-rock', rockName: 'marine limestone and dolomite', stratum: 'sediment', meltFraction: 0, template: { calcite: 0.72, dolomite: 0.16, illite: 0.08, quartz: 0.04 }, mode: 'sediment', soilOptics: wetOptics, matterBase: 'shale', why: 'Dissolved calcium, magnesium and atmospheric CO2 precipitated into marine carbonate strata' },
        { id: 'evaporite-basin', rockName: 'evaporite salt flat', stratum: 'sediment', meltFraction: 0, template: { halite: 0.48, gypsum: 0.32, natrite: 0.10, quartz: 0.10 }, mode: 'evaporite', soilOptics: wetOptics, matterBase: 'dark sand', why: 'Arid closed drainage evaporated mineral brine into halite and gypsum beds' },
        { id: 'polar-ice', rockName: 'glacial water ice', stratum: 'ice', meltFraction: 0, template: { waterIce: 0.96, illite: 0.04 }, mode: 'ice', soilOptics: iceOptics, matterBase: 'snow', why: 'Persistent sub-freezing temperatures compacted snowfall into glacial ice' },
      ],
    };
  }

  if (regime === 'arid-rock') {
    const stain = (m: MineralMix, rustShare: number) => blendMixes([m, 1 - rustShare], [{ rust: 0.75, magnetite: 0.25 }, rustShare]);
    return {
      firstCrust: lith.firstCrust,
      anorthiteNumber: lith.anorthiteNumber,
      blueprints: [
        { id: 'old-basalt', rockName: 'ancient highland basalt', stratum: 'upper', meltFraction: 0.13, template: stain(lith.basaltHigh, 0.03), mode: 'igneous', soilOptics: wetOptics, matterBase: 'basalt', why: 'Early high-fraction mantle melts formed cratered iron-bearing highland basalt' },
        { id: 'young-basalt', rockName: 'younger volcanic plains basalt', stratum: 'lava', meltFraction: 0.08, template: stain(lith.basaltLow, 0.03), mode: 'igneous', soilOptics: wetOptics, matterBase: 'lava rock', why: 'Later lower-fraction volcanic floods resurfaced low basins' },
        { id: 'iron-dust', rockName: 'oxidised ferric dust', stratum: 'sediment', meltFraction: 0, template: blendMixes([lith.basaltHigh, 0.56], [{ nontronite: 0.12, rust: 0.10, gypsum: 0.08, halite: 0.04, haematite: 0.04, quartz: 0.06 }, 0.44]), mode: 'weathered', soilOptics: dustOptics, matterBase: 'dust', why: 'Windborne basaltic fines oxidised into ferric iron dust and salt-bearing soil' },
        { id: 'ancient-clay', rockName: 'phyllosilicate clay bedrock', stratum: 'sediment', meltFraction: 0, template: blendMixes([lith.basaltHigh, 0.58], [{ nontronite: 0.22, saponite: 0.16, magnesite: 0.04 }, 0.42]), mode: 'weathered', soilOptics: wetOptics, matterBase: 'stained soil', why: 'Ancient liquid water altered basalt into iron-magnesium clays before the climate dried' },
        { id: 'sulphate-bed', rockName: 'layered sulphate deposits', stratum: 'sediment', meltFraction: 0, template: blendMixes([lith.basaltHigh, 0.45], [{ kieserite: 0.28, gypsum: 0.20, quartz: 0.07 }, 0.55]), mode: 'evaporite', soilOptics: wetOptics, matterBase: 'sandstone', why: 'Acidic evaporative groundwater precipitated magnesium and calcium sulphates' },
        { id: 'polar-frost', rockName: 'polar CO2 and water frost', stratum: 'ice', meltFraction: 0, template: { waterIce: 0.65, co2Ice: 0.30, saponite: 0.05 }, mode: 'ice', soilOptics: iceOptics, matterBase: 'dry ice', why: 'Cold polar traps condensed atmospheric CO2 and water vapour into layered frost' },
      ],
    };
  }

  if (regime === 'dense-cloud') {
    return {
      firstCrust: 'none',
      anorthiteNumber: lith.anorthiteNumber,
      blueprints: [
        { id: 'volcanic-plain', rockName: 'flood basalt plain', stratum: 'lava', meltFraction: 0.14, template: blendMixes([lith.basaltHigh, 0.90], [{ pyrite: 0.05, magnetite: 0.05 }, 0.10]), mode: 'igneous', soilOptics: wetOptics, matterBase: 'basalt', why: 'Global volcanic resurfacing flooded the plains under hot dense CO2-SO2 air' },
        { id: 'tessera-highland', rockName: 'deformed metamorphic highland', stratum: 'upper', meltFraction: 0.08, template: blendMixes([lith.basaltLow, 0.80], [{ quartz: 0.12, pyrite: 0.08 }, 0.20]), mode: 'igneous', soilOptics: wetOptics, matterBase: 'grey-red rock', why: 'Thick folded ancient crust altered by hot sulphur-bearing gases at high elevation' },
        { id: 'rift-lava', rockName: 'fresh rift basalt and sulphide', stratum: 'lava', meltFraction: 0.10, template: blendMixes([lith.basaltLow, 0.86], [{ pyrite: 0.08, haematite: 0.06 }, 0.14]), mode: 'igneous', soilOptics: wetOptics, matterBase: 'lava rock', why: 'Active rifting erupted fresh lava interacting with hot sulphur gases' },
      ],
    };
  }

  // source: planet-elements/worlds.ts (cloud/planet-elements 3ae538810) airless rocky differentiation (mare, highland, lower crust, KREEP)
  const highTiMare = blendMixes([lith.basaltLow, 0.82], [{ ilmenite: 1 }, 0.18]);
  return {
    firstCrust: lith.firstCrust,
    anorthiteNumber: lith.anorthiteNumber,
    blueprints: [
      { id: 'mare-low-ti', rockName: 'low-titanium mare basalt', stratum: 'lava', meltFraction: 0.09, template: lith.basaltLow, mode: 'igneous', soilOptics: LUNAR_SOIL_OPTICS, matterBase: 'lunar plain', why: 'Partial melting of deep mantle filled impact basins with dark basaltic lava' },
      { id: 'mare-high-ti', rockName: 'high-titanium mare basalt', stratum: 'lava', meltFraction: 0.07, template: highTiMare, mode: 'igneous', soilOptics: LUNAR_SOIL_OPTICS, matterBase: 'lava rock', why: 'Late-stage ilmenite-bearing cumulate melts flooded low basins with titanium-rich basalt' },
      { id: 'highland', rockName: lith.firstCrust === 'plagioclase' ? 'anorthositic highland crust' : lith.firstCrust === 'graphite' ? 'graphite-bearing primary crust' : 'primary basaltic highlands', stratum: 'upper', meltFraction: 0.10, template: lith.upperCrust, mode: 'igneous', soilOptics: LUNAR_SOIL_OPTICS, matterBase: 'highland', why: lith.firstCrust === 'plagioclase' ? 'Buoyant plagioclase floated atop an early magma ocean to form bright highlands' : lith.firstCrust === 'graphite' ? 'Graphite floated atop a reduced iron-poor magma ocean' : 'Solidified primary crust preserved on cratered uplands' },
      { id: 'lower-crust', rockName: 'mafic lower crust', stratum: 'lower', meltFraction: 0.18, template: lith.lowerCrust, mode: 'igneous', soilOptics: LUNAR_SOIL_OPTICS, matterBase: 'fresh rock', why: 'Deeper pyroxene-rich crust excavated by large impacts' },
      { id: 'kreep-mantle', rockName: 'incompatible-enriched residual rock', stratum: 'mantle', meltFraction: 0.03, template: blendMixes([lith.lowerCrust, 0.65], [lith.mantle, 0.35]), mode: 'igneous', soilOptics: LUNAR_SOIL_OPTICS, matterBase: 'grey-red rock', why: 'Final liquid dregs of the magma ocean concentrated potassium, phosphorus, thorium and uranium' },
    ],
  };
}

export interface ProfileAsk {
  readonly system: StarSystem;
  readonly body: Body;
  readonly moment: Moment;
  readonly groundAt?: GroundAt;
}

export function buildWorldProfile({ system, body, moment, groundAt }: ProfileAsk): Result<WorldMineralProfile, ChemistryTimeError> {
  const seed = ownSeed(system, body), chain = worldSeed(system, body), recordAgeGyr = system.spec.age;
  const { mix } = body, made = inventoriesWithoutMix(body, system.spec.elements ?? solar);
  const crustNow = mix?.layers.crust ?? made.crust, mantle = mix?.layers.mantle ?? made.mantle, waterShare = mix?.water ?? made.waterShare;

  const host = body.kind === 'moon' && body.about ? bodyOf(system, body.about) ?? body : body;
  const suns = host.about ? starsUnder(system, host.about).filter(s => s.temperature > 0) : [];
  const lead = suns.reduce<Body | undefined>((best, sun) => !best || luminosity(sun) > luminosity(best) ? sun : best, undefined);
  const watts = suns.reduce((sum, sun) => sum + luminosity(sun), 0);
  const fluxEarth = host.orbit ? watts / (4 * Math.PI * host.orbit.a ** 2) / SUN_AT_EARTH_WM2 : 0;

  const chemistry = airSeaAtMoment({
    worldSeed: chain,
    make: body.make,
    massKg: body.mass,
    radiusM: body.radius,
    recordAgeGyr,
    recordWarmthK: body.warmth,
    recordPressurePa: body.air,
    recordFluxEarth: fluxEarth,
    hostMassSuns: lead ? lead.mass / SUN_KG : 1,
    gases: mix?.gases ?? dryGas(mantle, body.warmth),
    crust: crustNow,
    mantle,
    sea: mix?.layers.sea ?? made.sea,
  }, moment);
  if (!chemistry.ok) return failed(chemistry.error);
  const airSea = chemistry.value;

  const envelope = body.make === 'giant' || body.make === 'neptune';
  const icy = (e: string) => e === 'H' ? waterShare * 0.1119 : e === 'O' ? waterShare * 0.8881 : 0;
  const crust = normalizeInventory(body.make === 'ice' ? inventory(e => airSea.crust[e] + icy(e)) : envelope ? mix?.elements ?? made.bulk : airSea.crust);
  const regime = classifyRegime(body, crust);

  const axisSeed = childOf(chain, 'land', 9);
  const theta = 2 * Math.PI * draw(axisSeed, 'minerals.phi');
  const cosZ = 2 * draw(axisSeed, 'minerals.z') - 1;
  const sinZ = Math.sqrt(Math.max(0, 1 - cosZ * cosZ));
  const heatAxis = unit([sinZ * Math.cos(theta), sinZ * Math.sin(theta), cosZ]);
  const { blueprints, firstCrust, anorthiteNumber } = buildRawBlueprints(regime, body.mass / EARTH_KG, crust, airSea.ageGyr, waterShare);

  const areaShares = new Array<number>(blueprints.length).fill(0);
  SPHERE_QUADRATURE.forEach((dir, i) => {
    const depth = envelope ? (i + 0.5) / SPHERE_QUADRATURE.length : 0;
    const weights = rawProvinceWeights(regime, seed, heatAxis, dir, depth, groundAt?.(dir));
    for (let u = 0; u < areaShares.length; u++) areaShares[u] = areaShares[u]! + weights[u]! / SPHERE_QUADRATURE.length;
  });
  const balanced = balanceUnitInventories(blueprints.map(bp => inventoryOfMix(bp.template)), areaShares, crust);
  const units: LithologyUnit[] = blueprints.map(({ template, mode, ...bp }, index) => ({
    ...bp,
    minerals: mineralizeUnit(normalizeInventory(balanced[index]!), template, airSea.ageGyr, mode),
    elements: balanced[index]!,
    areaShare: areaShares[index]!,
  }));

  // source: surface dipole of Jupiter, 4.2e-4 T, growing as the root of mass (prior), and of Neptune, 3.5e-5 T (Connerney 1993)
  const giant = body !== host && (host.make === 'giant' || host.make === 'neptune');
  const hostGiantDipoleT = !giant ? 0 : host.make === 'giant' ? 4.2e-4 * Math.sqrt(host.mass / 1.898e27) : 3.5e-5;

  return succeeded({
    bodyId: body.id,
    seed,
    regime,
    massKg: body.mass,
    radiusM: body.radius,
    gravityMs2: gravity(body),
    ageGyr: airSea.ageGyr,
    warmthK: airSea.temperatureK,
    pressurePa: airSea.pressurePa,
    fluxWm2: airSea.fluxEarth * SUN_AT_EARTH_WM2,
    starTemperatureK: lead?.temperature ?? SUN_K,
    tideWm2: body.tide ?? 0,
    firstCrust,
    anorthiteNumber,
    crust,
    units,
    airSea,
    heatAxis,
    hostGiantDipoleT,
    hostOrbitRadii: giant ? body.orbit!.a / host.radius : 0,
  });
}
