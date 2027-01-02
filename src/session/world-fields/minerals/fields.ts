import { broken, succeeded, unhandled } from '../../../core/result';
import { broadGroundM } from '../../../kinds/land/planet/living/ground/broad';
import { groundCauses } from '../../../kinds/land/planet/living/ground/changes';
import { doseHandoffAtPlace } from '../../../makers/cosmos/magnetism/face';
import { sampleClimateMonth } from '../../../makers/land/climate';
import { groundRelief, type World } from '../../../makers/land/planet-sites/land/ground/relief';
import type { CrustPlace } from '../../../makers/land/planet-sites/living/gives';
import { finerClimate } from '../../../makers/land/planet-sites/living/globe';
import { smooth } from '../../../makers/land/terrain/noise';
import {
  BODY_REGIMES,
  CHEMISTRY_STAGES,
  ICE_SPECIES,
  ORE_KINDS,
  buildWorldProfile,
  placeMatter,
  radiativeWarmthK,
  type GroundCauses,
  type PlaceMatterRecord,
  type WorldMineralProfile,
} from '../../../makers/land/minerals';
import type { Field, FieldValue, Limits } from '../../../search/field';
import { entries, log, share, withScience } from '../../../search/field';
import type { FieldSite } from '../../../search/field/site';
import type { Answer, PlaceAsked, Take } from '../../../universe/address/faces';
import type { Body } from '../../../universe/systems/record';
import type { Moment } from '../../../universe/time/clock';
import { crustFromGrid, hostMagnetismForBody, worldMagnetismFor } from './site-causes';

type Dir = readonly [number, number, number];

const profiles = new WeakMap<Body, { time: Moment; profile: WorldMineralProfile | undefined }>();
const placeCache = new WeakMap<FieldSite, PlaceMatterRecord>();
const heights = new WeakMap<World, (d: [number, number, number]) => number>();

function magnetData(site: FieldSite, dir: Dir): { readonly dipoleSurfaceT: number; readonly magneticLatRad?: number; readonly windDensityCm3: number } {
  const system = site.system(), body = site.body();
  if (!system || !body) return { dipoleSurfaceT: 0, windDensityCm3: 6.5 };
  const env = worldMagnetismFor(system, body, site.time);
  if (!env) return { dipoleSurfaceT: 0, windDensityCm3: 6.5 };
  const handoff = doseHandoffAtPlace(env.field, env.wind, [dir[0], dir[1], dir[2]]);
  return {
    dipoleSurfaceT: handoff.dipoleSurfaceT,
    magneticLatRad: handoff.magneticLatRad,
    windDensityCm3: handoff.windDensityCm3,
  };
}

function crustOf(site: FieldSite, dir: Dir): CrustPlace | undefined {
  const living = site.living(), body = site.body();
  if (!living?.globe.crust || !body) return undefined;
  return crustFromGrid(living.globe.crust, body.radius, dir);
}

function groundOf(site: FieldSite, dir: Dir): GroundCauses | undefined {
  const living = site.living();
  if (living) return groundCauses(living.planet, living.globe, dir);
  const world = site.world();
  if (!world) return undefined;
  const heightM = (heights.get(world) ?? heightOf(world))([...dir]);
  return { land: 1, low: smooth(1500, -1500, heightM), range: 0, dry: 1, ice: 0 };
}

function heightOf(world: World) {
  const made = groundRelief(world, 0);
  heights.set(world, made);
  return made;
}

function profileFor(site: FieldSite): WorldMineralProfile | undefined {
  const body = site.body(), system = site.system();
  if (!body || !system) return undefined;
  const kept = profiles.get(body);
  if (kept?.time === site.time) return kept.profile;
  const built = buildWorldProfile({
    system,
    body,
    moment: site.time,
    groundAt: dir => groundOf(site, dir),
    crustAt: dir => crustOf(site, dir),
    hostMagnetism: hostMagnetismForBody(system, body, site.time, site.where()),
  });
  const profile = built.ok ? built.value : notMadeYet(built.error);
  profiles.set(body, { time: site.time, profile });
  return profile;
}

function notMadeYet(fault: { kind: 'before-formation' }): undefined {
  switch (fault.kind) {
    case 'before-formation': return undefined;
    default: return unhandled(fault.kind);
  }
}

function placeFor(site: FieldSite, dir: Dir | undefined = site.point.dir): PlaceMatterRecord | undefined {
  const own = dir === site.point.dir, cached = own ? placeCache.get(site) : undefined;
  if (cached) return cached;
  const profile = dir && profileFor(site);
  if (!dir || !profile) return undefined;
  const living = site.living(), climate = site.climate();
  const heightM = living ? broadGroundM(living.planet, living.globe, [...dir]) : 0;
  const year = climate && sampleClimateMonth(climate, dir, heightM, 0, living && finerClimate(living.globe, [...dir]));
  const sampled = placeMatter(profile, {
    dir,
    ...magnetData(site, dir),
    ground: groundOf(site, dir),
    crust: crustOf(site, dir),
    elevationM: heightM,
    temperatureK: year?.annualMeanKelvin ?? radiativeWarmthK(profile.warmthK, dir),
    rainMYr: year?.annualRainMYr ?? 0,
    runoffMYr: year?.annualRunoffMYr ?? 0,
  });
  if (!sampled.ok) return broken(`a field asks the ground a proper direction, ${sampled.error.kind}`);
  if (own) placeCache.set(site, sampled.value);
  return sampled.value;
}

function planetFrom(read: (profile: WorldMineralProfile, equator: () => PlaceMatterRecord | undefined) => FieldValue | undefined): NonNullable<Field['from']> {
  return async (asked: PlaceAsked, take: Take): Promise<Answer<(site: FieldSite) => FieldValue | null | undefined>> => {
    const face = await take('minerals');
    if (!face.ok) return face;
    const world = await face.value.of(asked);
    if (!world.ok) return world;
    const value = read(world.value.profile, () => {
      const eq = world.value.at({ direction: [1, 0, 0], cellM: Math.max(10e3, world.value.radiusM / 64) });
      return eq.ok ? eq.value : undefined;
    });
    return succeeded(() => value);
  };
}

function groundFrom(read: (place: PlaceMatterRecord) => FieldValue | undefined): NonNullable<Field['from']> {
  return async (asked: PlaceAsked, take: Take): Promise<Answer<(site: FieldSite) => FieldValue | null | undefined>> => {
    const face = await take('minerals');
    if (!face.ok) return face;
    const world = await face.value.of(asked);
    if (!world.ok) return world;
    const cellM = Math.max(5e3, world.value.radiusM / 128);
    return succeeded(site => {
      const dir = site.point.dir;
      if (!dir) return undefined;
      const sampled = world.value.at({ direction: dir, cellM });
      return sampled.ok ? read(sampled.value) : undefined;
    });
  };
}

const bodyChem = entries('planet', 'body', 'one body at moment', 'one profile', 'buildWorldProfile → airSeaAtMoment');
const groundChem = entries('ground', 'ground', 'continuous on unit sphere', 'one place record', 'buildWorldProfile → placeMatter');
const PH_RANGE: Limits = [0, 14];
const ICE_LEGEND = ['none', ...ICE_SPECIES] as const;

const withPlanetFrom = (field: Field, read: (profile: WorldMineralProfile, equator: () => PlaceMatterRecord | undefined) => FieldValue | undefined): Field =>
  ({ ...field, from: planetFrom(read) });
const withGroundFrom = (field: Field, read: (place: PlaceMatterRecord) => FieldValue | undefined): Field =>
  ({ ...field, from: groundFrom(read) });

const ironOreGradeOf = (place: PlaceMatterRecord) =>
  place.ores.deposits.find(d => d.kind === 'iron-oxide')?.gradeShare ?? 0;

const LOCAL_ELEMENTS = [
  ['Fe', 'Iron'], ['Si', 'Silicon'], ['O', 'Oxygen'], ['Mg', 'Magnesium'], ['Al', 'Aluminium'],
  ['Ca', 'Calcium'], ['Na', 'Sodium'], ['S', 'Sulphur'], ['C', 'Carbon'], ['H', 'Hydrogen'], ['Cl', 'Chlorine'],
] as const;

const TRACE_ELEMENTS = [
  ['K', 'Potassium'], ['Ti', 'Titanium'], ['P', 'Phosphorus'], ['Th', 'Thorium'], ['U', 'Uranium'],
] as const;

export const planetMineralFields = withScience([
  withPlanetFrom(bodyChem('generation', 'bodyRegime', 'Surface compositional regime', 'kind',
    s => profileFor(s)?.regime, ['planet.mass', 'planet.mean', 'planet.pressure'], null, false, BODY_REGIMES), p => p.regime),
  withPlanetFrom(bodyChem('chemistry', 'chemistryStage', 'Air and sea chemical stage', 'kind',
    s => profileFor(s)?.airSea.stage, ['planet.mean', 'planet.pressure', 'system.age'], null, false, CHEMISTRY_STAGES), p => p.airSea.stage),
  withPlanetFrom(bodyChem('physics', 'cosmic', 'Ionizing radiation on its equator', 'Sv/yr', s => placeFor(s, [1, 0, 0])?.radiation.totalSvYr,
    ['planet.pressure', 'planet.gravity', 'planet.windDensity', 'system.age'], log), (_p, eq) => eq()?.radiation.totalSvYr),
  withPlanetFrom(bodyChem('chemistry', 'seaMagnesium', 'Dissolved magnesium', 'g/kg',
    s => profileFor(s)?.airSea.sea?.solution.magnesiumGKg, ['planet.crust', 'planet.salt', 'system.age'], log), p => p.airSea.sea?.solution.magnesiumGKg),
  withPlanetFrom(bodyChem('chemistry', 'seaSulphate', 'Dissolved sulphate', 'g/kg',
    s => profileFor(s)?.airSea.sea?.solution.sulphateGKg, ['planet.crust', 'planet.o2', 'system.age'], log), p => p.airSea.sea?.solution.sulphateGKg),
  withPlanetFrom(bodyChem('chemistry', 'seaCalcium', 'Dissolved calcium', 'g/kg',
    s => profileFor(s)?.airSea.sea?.solution.calciumGKg, ['planet.crust', 'planet.pressure', 'system.age'], log), p => p.airSea.sea?.solution.calciumGKg),
  withPlanetFrom(bodyChem('chemistry', 'seaIron', 'Dissolved iron', 'mg/kg',
    s => profileFor(s)?.airSea.sea?.solution.ironMgKg, ['planet.crust', 'planet.o2', 'system.age'], log), p => p.airSea.sea?.solution.ironMgKg),
  withPlanetFrom(bodyChem('physics', 'seaFreezing', 'Sea freezing temperature', 'K',
    s => profileFor(s)?.airSea.sea?.solution.freezesK, ['planet.salt', 'planet.seaMagnesium']), p => p.airSea.sea?.solution.freezesK),
], { geology: 'bodyRegime' });

export const groundMineralFields = withScience([
  withGroundFrom(groundChem('generation', 'rock', 'Primary rock kind', 'kind',
    s => placeFor(s)?.rock, ['planet.crust', 'planet.bodyRegime']), p => p.rock),
  ...LOCAL_ELEMENTS.map(([symbol, label]) =>
    withGroundFrom(groundChem('chemistry', 'local' + symbol, label + ' at this place', 'mass share',
      s => placeFor(s)?.elements[symbol], ['ground.rock'], share), p => p.elements[symbol])),
  ...TRACE_ELEMENTS.map(([symbol, label]) =>
    withGroundFrom(groundChem('chemistry', 'local' + symbol, label + ' at this place', 'mass share',
      s => placeFor(s)?.traces[symbol], ['ground.rock'], log), p => p.traces[symbol])),
  withGroundFrom(groundChem('generation', 'oreKind', 'Dominant ore kind', 'kind',
    s => placeFor(s)?.ores.primaryKind, ['ground.rock'], null, false, ORE_KINDS), p => p.ores.primaryKind),
  withGroundFrom(groundChem('chemistry', 'oreGrade', 'Dominant ore grade', 'mass share',
    s => placeFor(s)?.ores.gradeShare, ['ground.oreKind'], share), p => p.ores.gradeShare),
  withGroundFrom(groundChem('chemistry', 'ironOre', 'Iron-oxide ore grade', 'mass share',
    s => { const place = placeFor(s); return place ? ironOreGradeOf(place) : undefined; }, ['ground.localFe', 'ground.rock'], share), ironOreGradeOf),
  withGroundFrom(groundChem('generation', 'iceKind', 'Dominant surface ice species', 'kind',
    s => placeFor(s)?.ices.dominantKind, ['planet.mean', 'planet.pressure'], null, false, ICE_LEGEND), p => p.ices.dominantKind),
  withGroundFrom(groundChem('chemistry', 'iceShare', 'Surface ice mass share', 'mass share',
    s => placeFor(s)?.ices.totalShare, ['ground.iceKind'], share), p => p.ices.totalShare),
  withGroundFrom(groundChem('chemistry', 'fertility', 'Soil fertility for plants', 'index',
    s => placeFor(s)?.soil.fertility, ['ground.rock', 'ground.soilPh'], share), p => p.soil.fertility),
  withGroundFrom(groundChem('chemistry', 'soilPh', 'Soil acidity', 'pH',
    s => placeFor(s)?.soil.pH, ['ground.rock'], PH_RANGE), p => p.soil.pH),
  withGroundFrom(groundChem('chemistry', 'soilSalinity', 'Soil salinity', 'index',
    s => placeFor(s)?.soil.salinity, ['ground.rock'], share), p => p.soil.salinity),
  withGroundFrom(groundChem('chemistry', 'soilOrganic', 'Soil organic humus', 'mass share',
    s => placeFor(s)?.soil.organicShare, ['ground.fertility'], share), p => p.soil.organicShare),
  withGroundFrom(groundChem('chemistry', 'soilN', 'Available nitrogen for plants', 'relative rate',
    s => placeFor(s)?.soil.availableN, ['ground.soilOrganic'], log), p => p.soil.availableN),
  withGroundFrom(groundChem('chemistry', 'soilP', 'Available phosphorus for plants', 'relative rate',
    s => placeFor(s)?.soil.availableP, ['ground.localP'], log), p => p.soil.availableP),
  withGroundFrom(groundChem('chemistry', 'soilK', 'Available potassium for plants', 'relative rate',
    s => placeFor(s)?.soil.availableK, ['ground.localK'], log), p => p.soil.availableK),
  withGroundFrom(groundChem('physics', 'radiation', 'Ionizing radiation at ground', 'Sv/yr',
    s => placeFor(s)?.radiation.totalSvYr, ['planet.pressure', 'planet.gravity', 'ground.localTh', 'ground.localU'], log), p => p.radiation.totalSvYr),
  withGroundFrom(groundChem('physics', 'uv', 'Surface ultraviolet irradiance', 'W/m²',
    s => placeFor(s)?.radiation.uvWm2, ['planet.light', 'planet.pressure'], log), p => p.radiation.uvWm2),
  withGroundFrom(groundChem('physics', 'density', 'Surface rock density', 'kg/m³',
    s => placeFor(s)?.properties.densityKgM3, ['ground.rock']), p => p.properties.densityKgM3),
  withGroundFrom(groundChem('physics', 'strength', 'Relative rock strength', 'ratio',
    s => placeFor(s)?.properties.strengthRel, ['ground.rock']), p => p.properties.strengthRel),
  withGroundFrom(groundChem('physics', 'christiansen', 'Thermal-IR Christiansen feature', 'µm',
    s => placeFor(s)?.properties.christiansenUm, ['ground.rock']), p => p.properties.christiansenUm),
  withGroundFrom(groundChem('physics', 'neutronAbsorption', 'Thermal-neutron absorption', 'cm²/g',
    s => placeFor(s)?.properties.neutronAbsorptionCm2G, ['ground.rock']), p => p.properties.neutronAbsorptionCm2G),
  withGroundFrom(groundChem('physics', 'epithermal', 'Epithermal neutron counting rate', 'ratio',
    s => placeFor(s)?.properties.epithermalNeutrons, ['ground.localH'], share), p => p.properties.epithermalNeutrons),
  withGroundFrom(groundChem('physics', 'radarPermittivity', 'Radar dielectric permittivity', 'ratio',
    s => placeFor(s)?.properties.radar.permittivity, ['ground.rock']), p => p.properties.radar.permittivity),
  withGroundFrom(groundChem('physics', 'albedo750', 'Laboratory reflectance at 750 nm', 'ratio',
    s => placeFor(s)?.properties.albedo750, ['ground.rock'], share), p => p.properties.albedo750),
], { geology: 'rock oreKind oreGrade ironOre iceKind iceShare density strength christiansen radarPermittivity' });
