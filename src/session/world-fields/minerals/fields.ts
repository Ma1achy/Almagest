import { sub3 } from '../../star-systems/scene';
import { fieldOf, windAt } from '../../../kinds/cosmos/aurora/magnetism';
import { broken, unhandled } from '../../../core/result';
import { broadGroundM } from '../../../kinds/land/planet/living/ground/broad';
import { finerClimate } from '../../../makers/land/planet-sites/living/globe';
import { groundCauses } from '../../../kinds/land/planet/living/ground/changes';
import { magnetOf } from '../../../makers/land/planet-sites/living/of-body';
import { groundHeight, type World } from '../../../makers/land/planet-sites/land/ground/relief';
import { sampleClimateMonth } from '../../../makers/land/terrain-processes/climate';
import { smooth } from '../../../makers/land/terrain-processes/noise';
import type { Moment } from '../../../universe/time/clock';
import {
  BODY_REGIMES,
  CHEMISTRY_STAGES,
  ICE_SPECIES,
  ORE_KINDS,
  buildWorldProfile,
  placeMatter,
  type GroundCauses,
  type PlaceMatterRecord,
  type WorldMineralProfile,
} from '../../../makers/land/terrain-processes/minerals';
import { AU, luminosity, type Body } from '../../../universe/systems/record';
import { entries, log, share, withScience, type Limits } from '../../../search/field';
import type { FieldSite } from '../../../search/field/site';

const profiles = new WeakMap<Body, { time: Moment; profile: WorldMineralProfile | undefined }>();
const placeCache = new WeakMap<FieldSite, PlaceMatterRecord>();

function magnetData(site: FieldSite): { readonly dipoleSurfaceT: number; readonly windDensityCm3: number } {
  const system = site.system();
  const body = site.body();
  const suns = site.suns();
  const where = site.where();
  if (!system || !body || !suns || !where) return { dipoleSurfaceT: 0, windDensityCm3: 0 };
  const watts = suns.reduce((sum, star) => sum + luminosity(star), 0);
  const offset = sub3(id => where.get(id)!, body, suns);
  if (!offset) return { dipoleSurfaceT: 0, windDensityCm3: 0 };
  const magnet = magnetOf(system, body, watts, Math.hypot(...offset) / AU);
  return {
    dipoleSurfaceT: fieldOf(magnet)?.surfaceT ?? 0,
    windDensityCm3: windAt(magnet).densityCm3,
  };
}

type Dir = readonly [number, number, number];

function groundOf(site: FieldSite, dir: Dir): GroundCauses | undefined {
  const living = site.living();
  if (living) return groundCauses(living.planet, living.globe, dir);
  const world = site.world();
  if (!world) return undefined;
  const heightM = (heights.get(world) ?? heightOf(world))([...dir]);
  return { land: 1, low: smooth(1500, -1500, heightM), range: 0, dry: 1, ice: 0 };
}
const heights = new WeakMap<World, (d: [number, number, number]) => number>();
function heightOf(world: World) {
  const made = groundHeight(world, 0);
  heights.set(world, made);
  return made;
}

function profileFor(site: FieldSite): WorldMineralProfile | undefined {
  const body = site.body(), system = site.system();
  if (!body || !system) return undefined;
  const kept = profiles.get(body);
  if (kept?.time === site.time) return kept.profile;
  const built = buildWorldProfile({ system, body, moment: site.time, groundAt: dir => groundOf(site, dir) });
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

// source: warmth of ground in balance with the mean sun of its latitude, no air to share it
const airlessK = (warmthK: number, dir: Dir) => warmthK * (4 / Math.PI * Math.sqrt(Math.max(1 - dir[2] * dir[2], 1e-4))) ** 0.25;

function placeFor(site: FieldSite, dir: Dir | undefined = site.point.dir): PlaceMatterRecord | undefined {
  const own = dir === site.point.dir, cached = own ? placeCache.get(site) : undefined;
  if (cached) return cached;
  const profile = dir && profileFor(site);
  if (!dir || !profile) return undefined;
  const living = site.living(), climate = site.climate();
  const heightM = living ? broadGroundM(living.planet, living.globe, [...dir]) : 0;
  const year = climate && sampleClimateMonth(climate, dir, heightM, 0, living && finerClimate(living.globe, [...dir]));
  const sampled = placeMatter(profile, {
    dir, ...magnetData(site), ground: groundOf(site, dir),
    temperatureK: year?.annualMeanKelvin ?? airlessK(profile.warmthK, dir),
    rainMYr: year?.annualRainMYr ?? 0, runoffMYr: year?.annualRunoffMYr ?? 0,
  });
  if (!sampled.ok) return broken(`a field asks the ground a proper direction, ${sampled.error.kind}`);
  if (own) placeCache.set(site, sampled.value);
  return sampled.value;
}

const bodyChem = entries('planet', 'body', 'one body at moment', 'one profile', 'buildWorldProfile → airSeaAtMoment');
const groundChem = entries('ground', 'ground', 'continuous on unit sphere', 'one place record', 'buildWorldProfile → placeMatter');
const PH_RANGE: Limits = [0, 14];
const ICE_LEGEND = ['none', ...ICE_SPECIES] as const;

const LOCAL_ELEMENTS = [
  ['Fe', 'Iron'], ['Si', 'Silicon'], ['O', 'Oxygen'], ['Mg', 'Magnesium'], ['Al', 'Aluminium'],
  ['Ca', 'Calcium'], ['Na', 'Sodium'], ['S', 'Sulphur'], ['C', 'Carbon'], ['H', 'Hydrogen'], ['Cl', 'Chlorine'],
] as const;

const TRACE_ELEMENTS = [
  ['K', 'Potassium'], ['Ti', 'Titanium'], ['P', 'Phosphorus'], ['Th', 'Thorium'], ['U', 'Uranium'],
] as const;

export const planetMineralFields = withScience([
  bodyChem('generation', 'bodyRegime', 'Surface compositional regime', 'kind',
    s => profileFor(s)?.regime, ['planet.mass', 'planet.mean', 'planet.pressure'], null, false, BODY_REGIMES),
  bodyChem('chemistry', 'chemistryStage', 'Air and sea chemical stage', 'kind',
    s => profileFor(s)?.airSea.stage, ['planet.mean', 'planet.pressure', 'system.age'], null, false, CHEMISTRY_STAGES),
  bodyChem('physics', 'cosmic', 'Ionizing radiation on its equator', 'Sv/yr', s => placeFor(s, [1, 0, 0])?.radiation.totalSvYr,
    ['planet.pressure', 'planet.gravity', 'planet.windDensity', 'system.age'], log),
  bodyChem('chemistry', 'seaMagnesium', 'Dissolved magnesium', 'g/kg',
    s => profileFor(s)?.airSea.sea?.solution.magnesiumGKg, ['planet.crust', 'planet.salt', 'system.age'], log),
  bodyChem('chemistry', 'seaSulphate', 'Dissolved sulphate', 'g/kg',
    s => profileFor(s)?.airSea.sea?.solution.sulphateGKg, ['planet.crust', 'planet.o2', 'system.age'], log),
  bodyChem('chemistry', 'seaCalcium', 'Dissolved calcium', 'g/kg',
    s => profileFor(s)?.airSea.sea?.solution.calciumGKg, ['planet.crust', 'planet.pressure', 'system.age'], log),
  bodyChem('chemistry', 'seaIron', 'Dissolved iron', 'mg/kg',
    s => profileFor(s)?.airSea.sea?.solution.ironMgKg, ['planet.crust', 'planet.o2', 'system.age'], log),
  bodyChem('physics', 'seaFreezing', 'Sea freezing temperature', 'K',
    s => profileFor(s)?.airSea.sea?.solution.freezesK, ['planet.salt', 'planet.seaMagnesium']),
], { geology: 'bodyRegime' });

export const groundMineralFields = withScience([
  groundChem('generation', 'rock', 'Primary rock kind', 'kind',
    s => placeFor(s)?.rock, ['planet.crust', 'planet.bodyRegime']),
  ...LOCAL_ELEMENTS.map(([symbol, label]) =>
    groundChem('chemistry', 'local' + symbol, label + ' at this place', 'mass share',
      s => placeFor(s)?.elements[symbol], ['ground.rock'], share)),
  ...TRACE_ELEMENTS.map(([symbol, label]) =>
    groundChem('chemistry', 'local' + symbol, label + ' at this place', 'mass share',
      s => placeFor(s)?.traces[symbol], ['ground.rock'], log)),
  groundChem('generation', 'oreKind', 'Dominant ore kind', 'kind',
    s => placeFor(s)?.ores.primaryKind, ['ground.rock'], null, false, ORE_KINDS),
  groundChem('chemistry', 'oreGrade', 'Dominant ore grade', 'mass share',
    s => placeFor(s)?.ores.gradeShare, ['ground.oreKind'], share),
  groundChem('generation', 'iceKind', 'Dominant surface ice species', 'kind',
    s => placeFor(s)?.ices.dominantKind, ['planet.mean', 'planet.pressure'], null, false, ICE_LEGEND),
  groundChem('chemistry', 'iceShare', 'Surface ice mass share', 'mass share',
    s => placeFor(s)?.ices.totalShare, ['ground.iceKind'], share),
  groundChem('chemistry', 'fertility', 'Soil fertility for plants', 'index',
    s => placeFor(s)?.soil.fertility, ['ground.rock', 'ground.soilPh'], share),
  groundChem('chemistry', 'soilPh', 'Soil acidity', 'pH',
    s => placeFor(s)?.soil.pH, ['ground.rock'], PH_RANGE),
  groundChem('chemistry', 'soilSalinity', 'Soil salinity', 'index',
    s => placeFor(s)?.soil.salinity, ['ground.rock'], share),
  groundChem('chemistry', 'soilOrganic', 'Soil organic humus', 'mass share',
    s => placeFor(s)?.soil.organicShare, ['ground.fertility'], share),
  groundChem('chemistry', 'soilN', 'Available nitrogen for plants', 'relative rate',
    s => placeFor(s)?.soil.availableN, ['ground.soilOrganic'], log),
  groundChem('chemistry', 'soilP', 'Available phosphorus for plants', 'relative rate',
    s => placeFor(s)?.soil.availableP, ['ground.localP'], log),
  groundChem('chemistry', 'soilK', 'Available potassium for plants', 'relative rate',
    s => placeFor(s)?.soil.availableK, ['ground.localK'], log),
  groundChem('physics', 'radiation', 'Ionizing radiation at ground', 'Sv/yr',
    s => placeFor(s)?.radiation.totalSvYr, ['planet.pressure', 'planet.gravity', 'ground.localTh', 'ground.localU'], log),
  groundChem('physics', 'uv', 'Surface ultraviolet irradiance', 'W/m²',
    s => placeFor(s)?.radiation.uvWm2, ['planet.light', 'planet.pressure'], log),
  groundChem('physics', 'density', 'Surface rock density', 'kg/m³',
    s => placeFor(s)?.properties.densityKgM3, ['ground.rock']),
  groundChem('physics', 'strength', 'Relative rock strength', 'ratio',
    s => placeFor(s)?.properties.strengthRel, ['ground.rock']),
  groundChem('physics', 'christiansen', 'Thermal-IR Christiansen feature', 'µm',
    s => placeFor(s)?.properties.christiansenUm, ['ground.rock']),
  groundChem('physics', 'neutronAbsorption', 'Thermal-neutron absorption', 'cm²/g',
    s => placeFor(s)?.properties.neutronAbsorptionCm2G, ['ground.rock']),
  groundChem('physics', 'epithermal', 'Epithermal neutron counting rate', 'ratio',
    s => placeFor(s)?.properties.epithermalNeutrons, ['ground.localH'], share),
  groundChem('physics', 'radarPermittivity', 'Radar dielectric permittivity', 'ratio',
    s => placeFor(s)?.properties.radar.permittivity, ['ground.rock']),
  groundChem('physics', 'albedo750', 'Laboratory reflectance at 750 nm', 'ratio',
    s => placeFor(s)?.properties.albedo750, ['ground.rock'], share),
], { geology: 'rock oreKind oreGrade iceKind iceShare density strength christiansen radarPermittivity' });
