import { childOf, draw } from '../../../core/random/chain';
import { failed, succeeded, type Result } from '../../../core/result';
import type { Moment } from '../../../universe/time/clock';
import { atomicMassU, emptyInventory, inventory, totalMass, type Inventory } from '../../../universe/elements';
import { solar } from '../../../universe/time/solar';
import { dryGas } from '../../../universe/systems/air/atmosphere';
import { condensation } from '../../../universe/systems/orbits/condensation';
import { EARTH_KG, SUN_K, SUN_KG, bodyOf, gravity, luminosity, ownSeed, starsUnder, worldSeed, type Body, type StarSystem } from '../../../universe/systems/record';
import { unit } from '../terrain/noise';
import type { CrustPlace } from '../planet-sites/living/gives';
import { inventoryOfMix, type MineralMix } from './catalogue';
import { airSeaAtMoment, type AirSeaState, type ChemistryTimeError } from './chemistry-time';
import type { SoilOptics } from './optics';
import { balanceUnitInventories, buildRawBlueprints, mineralizeUnit } from './profile/blueprints';
import { rawProvinceWeights } from './profile/provinces';
import type { SurfacePast } from '../../cosmos/interiors/past/surface';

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
export type CrustAt = (dir: readonly [number, number, number]) => CrustPlace | undefined;
export interface HostMagnetism {
  readonly dipoleSurfaceT: number;
  readonly orbitRadii: number;
  readonly beltDoseSvYr?: number;
}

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
  readonly hostBeltDoseSvYr?: number;
  readonly liquidHistory?: { readonly today: boolean; readonly lastEndedGyrAgo?: number };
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

export interface ProfileAsk {
  readonly system: StarSystem;
  readonly body: Body;
  readonly moment: Moment;
  readonly groundAt?: GroundAt;
  readonly crustAt?: CrustAt;
  readonly hostMagnetism?: HostMagnetism;
  readonly past?: SurfacePast;
}

export function buildWorldProfile({ system, body, moment, groundAt, crustAt, hostMagnetism, past }: ProfileAsk): Result<WorldMineralProfile, ChemistryTimeError> {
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
  }, moment, past?.now);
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
    const weights = rawProvinceWeights(regime, seed, heatAxis, dir, depth, groundAt?.(dir), crustAt?.(dir));
    for (let u = 0; u < areaShares.length; u++) areaShares[u] = areaShares[u]! + weights[u]! / SPHERE_QUADRATURE.length;
  });
  const balanced = balanceUnitInventories(blueprints.map(bp => inventoryOfMix(bp.template)), areaShares, crust);
  const units: LithologyUnit[] = blueprints.map(({ template, mode, ...bp }, index) => ({
    ...bp,
    minerals: mineralizeUnit(normalizeInventory(balanced[index]!), template, airSea.ageGyr, mode),
    elements: balanced[index]!,
    areaShare: areaShares[index]!,
  }));

  const giant = body !== host && (host.make === 'giant' || host.make === 'neptune');
  const lastSea = past?.formerSeas.at(-1);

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
    ...past && { liquidHistory: { today: past.now.sea === 'liquid', lastEndedGyrAgo: lastSea && past.now.ageGyr - lastSea.toGyr } },
    heatAxis,
    hostGiantDipoleT: hostMagnetism?.dipoleSurfaceT ?? 0,
    hostOrbitRadii: hostMagnetism?.orbitRadii ?? (giant && body.orbit ? body.orbit.a / host.radius : 0),
    ...hostMagnetism?.beltDoseSvYr !== undefined && { hostBeltDoseSvYr: hostMagnetism.beltDoseSvYr },
  });
}
