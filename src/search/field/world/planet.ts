import { columnAt } from '../../../makers/land/planet-sites/living/column';
import { tide } from '../../../engine/simulate/worlds/grown';
import { solveBodyEnvironment } from '../../../makers/cosmos/magnetism/face';
import { DEFAULT_DEPTH_BAR, gasAt } from '../../../kinds/land/planet/giants/profile';
import { CELLS_ACROSS, plateMotionMmYr, plateNode, plateVelocityMmYr } from '../../../makers/land/planet-sites/living/crust';
import { CLIMATE_SIDE, GLOBE_SIDE, LAKE, REACH, rainAt, readAt, readKnownAt } from '../../../makers/land/planet-sites/living/globe';
import { broadGroundM, mountainsAt } from '../../../kinds/land/planet/living/ground/broad';
import { hasPlants } from '../../../makers/land/planet-sites/living/of-body';
import { molar, nitrogen, wet, type Gases } from '../../../makers/land/planet-sites/living/record';
import { waterOf } from '../../../makers/land/planet-sites/living/water';
import { worldKind } from '../../../names/place/where';
import { gravity } from '../../../universe/systems/record';
import { entries, log, missing, share, withScience } from '../../field.ts';
import type { FieldSite } from '../site';

const body = entries('planet', 'body', 'one body', 'one record', 'formSystem → body scene');
const birth = entries('planet', 'body', 'one planet', 'one formation record', 'ingredients → radiusOf and ground');
const air = entries('planet', 'body', 'well mixed', 'one mixture', 'livingPlanet → airOf');
const sea = entries('planet', 'body', 'open sea', 'one mixture', 'waterOf → sea optics');
const column = entries('planet', 'body', 'height above surface', 'one hydrostatic column', 'columnAt and vapourKgM2 → takenAt');
const solution = entries('planet', 'body', 'open sea', 'one equilibrium', 'seawater → dissolved inventory');
const above = (s: FieldSite) => {
  const p = s.planet();
  return p && columnAt(p, s.point.altitudeM ?? 0);
};
const magnetic = entries('planet', 'body', 'one body', 'one dynamo', 'solveBodyEnvironment → dynamo and stellar wind');
const globe = entries('planet', 'globe', GLOBE_SIDE + ' cells per face', 'one terrain sample', 'large and broad → globe');
const tectonic = entries('planet', 'globe', CELLS_ACROSS + ' cells per face', 'one crust node', 'crustOf → plates and history');
const gasLayer = entries('planet', 'globe', 'selectable pressure depth', 'one atmospheric profile', 'gasAt → bands, wind, warmth and clouds');
const climate = entries('planet', 'globe', CLIMATE_SIDE + ' cells per face', 'four nodes', 'globe → weather and ground');
const crustAt = (s: FieldSite) => s.living()?.globe.crust;
const gasSample = (s: FieldSite) => {
  const p = s.planet();
  return p?.giant && s.point.dir ? gasAt(p, s.point.dir, s.point.depthBar ?? DEFAULT_DEPTH_BAR) : undefined;
};
const plateFlow = (s: FieldSite) => {
  const c = crustAt(s), b = s.body();
  return c && b ? plateVelocityMmYr(c, b.radius, s.point.dir!) : null;
};
const BOUNDARIES = ['none', 'parting', 'meeting', 'sliding'] as const;
const company = entries('planet', 'body', 'one planet', 'one formation record', 'satelliteChances → moons and rings');
const chances = (s: FieldSite) => s.birth.satellites.get(s.body()!.id);
const gasNames = { o2: 'Oxygen', co2: 'Carbon dioxide', ch4: 'Methane', h2: 'Hydrogen', he: 'Helium', so2: 'Sulphur dioxide', ar: 'Argon', co: 'Carbon monoxide' };
const gases = (s: FieldSite) => {
  const p = s.planet();
  return p && (p.pressure > 0 || p.giant) ? p.gases : undefined;
};
const water = (s: FieldSite) => {
  const p = s.planet();
  return p && wet(p) ? waterOf(p) : undefined;
};
const environments = new WeakMap<FieldSite, ReturnType<typeof solveBodyEnvironment>>();
function environmentAt(site: FieldSite) {
  const system = site.system();
  const body = site.body();
  if (!system || !body) return;
  const environment = environments.get(site) ?? solveBodyEnvironment(system, body.id, site.time);
  environments.set(site, environment);
  return environment.ok && environment.value.kind === 'world' ? environment.value : undefined;
}
const climateRows = [
  ['warmth', 'Sea level temperature', 'K'], ['east', 'East wind', 'm/s'], ['north', 'North wind', 'm/s'],
  ['rain', 'Rain', 'm/yr'], ['moist', 'Relative humidity', 'ratio'], ['flows', 'Warming by currents', 'K'],
  ['heaps', 'Heaped cloud', 'share'], ['decks', 'Layered cloud', 'share'], ['high', 'High cloud', 'share'],
  ['inland', 'Nearby land', 'share'],
] as const;
export const planetFields = withScience([
  body('physics', 'mass', 'Body mass', 'kg', s => s.body()!.mass, [], log),
  body('physics', 'radius', 'Body radius', 'm', s => s.body()!.radius, ['planet.mass', 'planet.iron', 'planet.water', 'planet.gas'], log),
  body('physics', 'day', 'Spin period', 's', s => Math.abs(s.body()!.day), [], log),
  body('physics', 'gravity', 'Surface gravity', 'm/s²', s => gravity(s.body()!), ['planet.mass', 'planet.radius'], log),
  body('physics', 'mean', 'Mean warmth', 'K', s => s.body()!.warmth, ['system.axis', 'system.eccentricity']),
  body('physics', 'pressure', 'Surface pressure in the system record', 'Pa', s => s.body()!.air, ['planet.gravity', 'planet.mean'], log),
  magnetic('physics', 'light', 'Starlight at the planet', 'W/m²', s => environmentAt(s)?.insolationWm2 ?? null, ['system.axis'], log),
  body('physics', 'tide', 'Tidal heating of a moon', 'W/m²', s => s.body()!.kind === 'moon' ? tide(s.system()!, s.body()!) : null,
    ['system.period', 'system.eccentricity', 'system.axis', 'system.host', 'planet.radius'], log),
  magnetic('physics', 'heat', 'Core buoyancy heat flux', 'W/m²',
    s => environmentAt(s)?.inside.heat.coreBuoyancyFluxWm2 ?? null, ['planet.mass', 'system.age']),
  magnetic('physics', 'field', 'Dipole strength', 'T', s => environmentAt(s)?.field.surfaceEquatorialDipoleT ?? null,
    ['planet.mass', 'planet.day', 'system.age'], log),
  magnetic('physics', 'wind', 'Stellar wind at planet', 'km/s', s => environmentAt(s)?.wind.speedKmS ?? null),
  magnetic('physics', 'windDensity', 'Wind protons', 'per cm³', s => environmentAt(s)?.wind.protonDensityCm3 ?? null, ['planet.wind', 'system.age'], log),
  magnetic('physics', 'windField', 'Magnetic field in the wind', 'nT', s => environmentAt(s)?.wind.fieldMagnitudeNt ?? null, ['planet.wind'], log),
  magnetic('physics', 'windPressure', 'Wind pressure', 'Pa', s => environmentAt(s)?.wind.dynamicPressurePa ?? null, ['planet.wind', 'planet.windDensity'], log),
  birth('generation', 'family', 'Formation family', 'kind', s => s.mix()?.sort),
  birth('chemistry', 'iron', 'Iron in the solid part', 'solid mass share', s => s.mix()?.iron, ['planet.formed', 'system.solidFe', 'planet.delivery'], share),
  birth('chemistry', 'water', 'Water in the solid part', 'solid mass share', s => s.mix()?.water, ['planet.formed', 'system.waterLine', 'planet.delivery', 'system.solidO'], share),
  birth('chemistry', 'gas', 'Retained gas from the disc', 'body mass share', s => s.mix()?.gas, ['planet.family', 'planet.formed', 'planet.loss'], share),
  body('generation', 'kind', 'World kind', 'kind', s => worldKind(s.body()!), ['planet.mean', 'planet.gas']),
  company('generation', 'moonDisc', 'Moons from a disc allowed', 'yes/no', s => {
    const c = chances(s);
    return c && Number(c.disc);
  }, ['planet.mass', 'planet.kind'], share),
  company('generation', 'impact', 'Impact moon chance before orbital cuts', 'share', s => chances(s)?.impact,
    ['planet.mass', 'planet.kind'], share),
  company('generation', 'capture', 'Capture chance if there was no impact', 'share', s => chances(s)?.capture,
    ['planet.kind'], share),
  company('generation', 'ringAllowed', 'Rings allowed before size check', 'yes/no', s => {
    const c = chances(s);
    return c && Number(c.rings);
  }, ['planet.kind', 'planet.mean'], share),
  company('generation', 'bright', 'Chance a ring is bright', 'share', s => {
    const c = chances(s);
    return c?.rings ? c.bright : null;
  }, ['planet.ringAllowed'], share),
  body('generation', 'moons', 'Moons', 'count', s => s.system()!.bodies.filter(b => b.about === s.body()!.id && b.kind === 'moon').length, ['planet.moonDisc', 'planet.impact', 'planet.capture']),
  body('generation', 'ring', 'Has rings', 'yes/no', s => Number(!!s.body()!.ring), ['planet.ringAllowed'], share),
  body('physics', 'depth', 'Ring optical depth', 'ratio', s => s.body()!.ring?.depth, ['planet.ring'], log),
  body('chemistry', 'ice', 'Ring ice', 'share', s => s.body()!.ring?.ice, ['planet.ring', 'planet.mean'], share),
  air('physics', 'haze', 'Haze optical depth', 'at 0.55 µm', s => s.planet()?.haze),
  ...(Object.keys(gasNames) as (keyof Gases)[]).map(k =>
    air('chemistry', k, gasNames[k] + ' in dry air', 'molecule share', s => {
      const g = gases(s);
      return g && (g[k] ?? 0);
    }, ['planet.mean', 'planet.air', 'system.age', 'planet.light'], share)),
  air('chemistry', 'n2', 'Nitrogen in dry air', 'molecule share', s => gases(s) && nitrogen(gases(s)!),
    Object.keys(gasNames).map(k => 'planet.' + k), share),
  air('chemistry', 'molar', 'Molar mass of air', 'kg/mol', s => gases(s) && molar(gases(s)!), ['planet.n2']),
  sea('chemistry', 'chl', 'Open sea chlorophyll', 'mg/m³', s => water(s)?.chl, ['planet.mean', 'planet.o2']),
  sea('chemistry', 'cdom', 'Dissolved matter absorption', '1/m at 440 nm', s => water(s)?.cdom, ['planet.mean', 'planet.o2']),
  sea('chemistry', 'silt', 'Open sea silt', 'g/m³', s => water(s)?.silt, ['planet.haze']),
  body('generation', 'ocean', 'Target sea cover', 'share', s => {
    const p = s.planet();
    return p && !p.giant ? p.water : null;
  }, ['planet.water', 'planet.kind'], share),
  body('generation', 'plants', 'Air and sea allow plants', 'yes/no', s => s.planet() && Number(hasPlants(s.planet()!)),
    ['planet.pressure', 'planet.o2', 'planet.mean'], share),
  body('generation', 'rivers', 'River reaches', 'count', s => s.living() && s.living()!.globe.rivers.length / REACH),
  body('generation', 'lakes', 'Lakes', 'count', s => s.living() && s.living()!.globe.lakes.length / LAKE),
  body('generation', 'volcanoes', 'Dry shield volcanoes', 'count', s => s.world()?.inside?.shields.length),
  body('generation', 'basins', 'Large impact basins', 'count', s => s.world()?.basins?.length),
  globe('generation', 'range', 'Mountain belt', 'weight', s => { const l = s.living(); return l && mountainsAt(l.planet, l.globe, s.point.dir!); }),
  globe('physics', 'height', 'Broad height', 'm', s => {
    const l = s.living();
    return l && broadGroundM(l.planet, l.globe, s.point.dir!);
  }, ['planet.range', 'planet.gravity', 'planet.ocean']),
  ...climateRows.map(([key, name, unit]) => climate('physics', key, name, unit, s => {
    const l = s.living();
    return l && (key === 'rain' ? rainAt(l.globe, s.point.dir!) : readAt(l.globe[key], CLIMATE_SIDE, s.point.dir!));
  }, ['planet.mean', 'planet.day', 'planet.height'])),
  solution('chemistry', 'salt', 'Dissolved sodium chloride', 'g/kg', s => s.mix()?.solution?.saltGKg,
    ['planet.crustNa', 'planet.crustCl', 'planet.water', 'system.age', 'planet.mean'], log),
  solution('chemistry', 'acid', 'Acidity at calcite equilibrium', 'pH', s => s.mix()?.solution?.pH,
    ['planet.co2', 'planet.pressure', 'planet.mean', 'planet.crustCa'], null, true),
  solution('chemistry', 'oxygen', 'Oxygen at air saturation', 'mg/kg', s => s.mix()?.solution?.oxygenMgKg,
    ['planet.o2', 'planet.pressure', 'planet.mean'], log, true),
  column('physics', 'altitude', 'Height above the surface', 'm', s => above(s) && (s.point.altitudeM ?? 0)),
  column('physics', 'column', 'Dry pressure at height', 'Pa', s => above(s)?.pressurePa,
    ['planet.altitude', 'planet.gravity', 'planet.molar', 'planet.pressure', 'planet.mean'], log),
  column('chemistry', 'profile', 'Water vapour at height', 'molecule share', s => above(s)?.h2o,
    ['planet.column', 'planet.ocean', 'planet.mean'], log),
  ...(['n2', 'o2', 'co2', 'ch4', 'h2', 'he', 'so2'] as const).map(g => column('chemistry', 'profile' + g,
    (g === 'n2' ? 'Nitrogen' : gasNames[g]) + ' at height', 'molecule share', s => above(s)?.[g],
    ['planet.profile', 'planet.' + g], log, true)),
  { ...tectonic('generation', 'plate', 'Tectonic plate', 'id', s => {
    const c = crustAt(s);
    return c ? c.plate[plateNode(c.n, s.point.dir!)] : null;
  }, ['planet.heat', 'planet.gravity', 'planet.ocean']), kinds: true, flow: plateFlow },
  { ...tectonic('physics', 'plates', 'Plate motion speed', 'mm/yr', s => {
    const c = crustAt(s), b = s.body();
    if (!c || !b) return null;
    const [e, n] = plateMotionMmYr(c, b.radius, s.point.dir!);
    return Math.hypot(e, n);
  }, ['planet.plate']), flow: plateFlow },
  tectonic('physics', 'plateEast', 'Plate east velocity', 'mm/yr', s => {
    const c = crustAt(s), b = s.body();
    return c && b ? plateMotionMmYr(c, b.radius, s.point.dir!)[0] : null;
  }, ['planet.plate']),
  tectonic('physics', 'plateNorth', 'Plate north velocity', 'mm/yr', s => {
    const c = crustAt(s), b = s.body();
    return c && b ? plateMotionMmYr(c, b.radius, s.point.dir!)[1] : null;
  }, ['planet.plate']),
  tectonic('physics', 'age', 'Sea floor age', 'Myr', s => {
    const c = crustAt(s);
    if (!c) return null;
    const i = plateNode(c.n, s.point.dir!);
    return c.floorAge[i]! >= 0 ? readKnownAt(c.floorAge, c.n, s.point.dir!) : null;
  }, ['planet.plate']),
  tectonic('physics', 'folded', 'Time since land was folded', 'Myr', s => {
    const c = crustAt(s);
    if (!c) return null;
    const i = plateNode(c.n, s.point.dir!);
    return c.floorAge[i]! < 0 ? readAt(c.built, c.n, s.point.dir!) : null;
  }, ['planet.plate']),
  tectonic('physics', 'crustThick', 'Crust thickness', 'km', s => {
    const c = crustAt(s);
    if (!c) return null;
    const i = plateNode(c.n, s.point.dir!);
    return readAt(c.thickKm, c.n, s.point.dir!) + 7 * Number(c.floorAge[i]! >= 0);
  }, ['planet.plate']),
  tectonic('physics', 'crustHeat', 'Surface geothermal heat flow', 'W/m²', s => {
    const c = crustAt(s);
    return c ? readAt(c.heat, c.n, s.point.dir!) : null;
  }, ['planet.plate', 'planet.heat']),
  tectonic('physics', 'quakes', 'Earthquakes M5+ per 10⁴ km²', 'per yr', s => {
    const c = crustAt(s);
    return c ? readAt(c.quakes, c.n, s.point.dir!) : null;
  }, ['planet.plate'], log),
  tectonic('generation', 'boundary', 'Nearest plate boundary', 'kind', s => {
    const c = crustAt(s);
    return c ? BOUNDARIES[c.edge[plateNode(c.n, s.point.dir!)]!] : null;
  }, ['planet.plate']),
  tectonic('physics', 'boundarySpeed', 'Boundary relative speed', 'mm/yr', s => {
    const c = crustAt(s);
    return c ? c.speed[plateNode(c.n, s.point.dir!)] : null;
  }, ['planet.boundary']),
  gasLayer('physics', 'depthBar', 'Sampled pressure depth', 'bar', s => gasSample(s)?.depthBar, ['planet.kind'], log),
  gasLayer('generation', 'bands', 'Gas cloud band cover', 'share', s => gasSample(s)?.bands,
    ['planet.mean', 'planet.day', 'planet.depthBar'], share),
  { ...gasLayer('physics', 'gasWind', 'Zonal wind at depth', 'm/s', s => gasSample(s)?.windEastMS,
    ['planet.day', 'planet.gravity', 'planet.depthBar']), flow: (s: FieldSite) => gasSample(s)?.windVecMS },
  gasLayer('physics', 'gasWarmth', 'Gas temperature at depth', 'K', s => gasSample(s)?.warmthK,
    ['planet.mean', 'planet.depthBar']),
  gasLayer('physics', 'cloudHeight', 'Cloud top height over depth', 'km', s => gasSample(s)?.cloudHeightKm,
    ['planet.mean', 'planet.gravity', 'planet.molar', 'planet.depthBar']),
  ...missing('planet', 'globe', 'physics', 'No local catalogue reading', {
    stress: 'Crust stress',
  }),
], {
  geology: 'volcanoes basins height range high inland plates age stress',
  climate: 'wind windDensity windField windPressure warmth rain moist decks heaps haze column east north rivers lakes flows',
  life: 'plants chl',
});
