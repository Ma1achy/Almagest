import { columnAt } from '../kinds/planet/living/column';
import { sub3 } from '../engine/body/system';
import { sunOver, tide } from '../engine/body/grown';
import { coreHeatWm2, fieldOf, windAt } from '../kinds/aurora/field';
import { A, N, LAKE, REACH, broad, large, readAt } from '../kinds/planet/living/globe';
import { magnetOf, hasPlants } from '../kinds/planet/living/of-body';
import { molar, nitrogen, wet, type Gases } from '../kinds/planet/living/record';
import { waterOf } from '../kinds/planet/living/water';
import { worldKind } from '../names/where';
import { AU, gravity, luminosity } from '../universe/systems/record';
import { entries, log, missing, share } from './field';
import type { FieldSite } from './field-site';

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
const magnetic = entries('planet', 'body', 'one body', 'one dynamo', 'magnetOf → aurora');
const globe = entries('planet', 'globe', N + ' cells per face', 'one terrain sample', 'large and broad → globe');
const climate = entries('planet', 'globe', A + ' cells per face', 'four nodes', 'globe → weather and ground');
const company = entries('planet', 'body', 'one planet', 'one formation record', 'satelliteChances → moons and rings');
const chances = (s: FieldSite) => s.birth.satellites.get(s.body()!.id);
const gasNames = { o2: 'Oxygen', co2: 'Carbon dioxide', ch4: 'Methane', h2: 'Hydrogen', he: 'Helium', so2: 'Sulphur dioxide' };
const gases = (s: FieldSite) => {
  const p = s.planet();
  return p && (p.pressure > 0 || p.giant) ? p.gases : undefined;
};
const water = (s: FieldSite) => {
  const p = s.planet();
  return p && wet(p) ? waterOf(p) : undefined;
};
function magnet(s: FieldSite) {
  const suns = s.suns()!, watts = suns.reduce((sum, b) => sum + luminosity(b), 0);
  const to = sub3(id => s.where()!.get(id)!, s.body()!, suns)!;
  return magnetOf(s.system()!, s.body()!, watts, Math.hypot(...to) / AU);
}
const climateRows = [
  ['warmth', 'Sea level temperature', 'K'], ['east', 'East wind', 'm/s'], ['north', 'North wind', 'm/s'],
  ['rain', 'Rain', 'm/yr'], ['moist', 'Relative humidity', 'ratio'], ['flows', 'Warming by currents', 'K'],
  ['heaps', 'Heaped cloud', 'share'], ['decks', 'Layered cloud', 'share'], ['high', 'High cloud', 'share'],
  ['inland', 'Nearby land', 'share'],
] as const;
export const planetFields = [
  body('physics', 'mass', 'Body mass', 'kg', s => s.body()!.mass, [], log),
  body('physics', 'radius', 'Body radius', 'm', s => s.body()!.radius, ['planet.mass', 'planet.iron', 'planet.water', 'planet.gas'], log),
  body('physics', 'day', 'Spin period', 's', s => Math.abs(s.body()!.day), [], log),
  body('physics', 'gravity', 'Surface gravity', 'm/s²', s => gravity(s.body()!), ['planet.mass', 'planet.radius'], log),
  body('physics', 'mean', 'Mean warmth', 'K', s => s.body()!.warmth, ['system.axis', 'system.eccentricity']),
  body('physics', 'pressure', 'Surface pressure in the system record', 'Pa', s => s.body()!.air, ['planet.gravity', 'planet.mean'], log),
  body('physics', 'light', 'Brightest sun at mean distance', 'W/m²', s => sunOver(s.system()!, s.body()!).flux, [], log),
  body('physics', 'tide', 'Tidal heating of a moon', 'W/m²', s => s.body()!.kind === 'moon' ? tide(s.system()!, s.body()!) : null,
    ['system.period', 'system.eccentricity', 'system.axis', 'system.host', 'planet.radius'], log),
  magnetic('physics', 'heat', 'Rocky core heat after losses', 'W/m²', s => {
    const w = magnet(s);
    return w.make === 'rock' ? coreHeatWm2(w) : null;
  }, ['planet.mass', 'system.age']),
  magnetic('physics', 'field', 'Dipole strength', 'T', s => fieldOf(magnet(s))?.surfaceT, ['planet.mass', 'planet.day', 'system.age'], log),
  magnetic('physics', 'wind', 'Stellar wind at planet', 'km/s', s => windAt(magnet(s)).speedKmS),
  magnetic('physics', 'windDensity', 'Wind protons', 'per cm³', s => windAt(magnet(s)).densityCm3, ['planet.wind', 'system.age'], log),
  magnetic('physics', 'windField', 'Magnetic field in the wind', 'nT', s => windAt(magnet(s)).fieldNt, ['planet.wind'], log),
  magnetic('physics', 'windPressure', 'Wind pressure', 'Pa', s => windAt(magnet(s)).pressurePa, ['planet.wind', 'planet.windDensity'], log),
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
  globe('generation', 'range', 'Mountain belt', 'weight', s => s.living() && large(s.planet()!, s.point.dir!).range),
  globe('physics', 'height', 'Broad height', 'm', s => {
    const l = s.living();
    return l && broad(large(l.planet, s.point.dir!), l.globe.shore, l.planet);
  }, ['planet.range', 'planet.gravity', 'planet.ocean']),
  ...climateRows.map(([key, name, unit]) => climate('physics', key, name, unit, s => {
    const l = s.living();
    return l && readAt(l.globe[key], A, s.point.dir!);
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
  ...missing('planet', 'globe', 'physics', 'No local catalogue reading', {
    plates: 'Plate motion', age: 'Crust age', stress: 'Crust stress', currents: 'Sea velocity', tides: 'Tide height',
    iceSheet: 'Ice thickness', cosmic: 'Cosmic rays', turbulence: 'Air turbulence',
  }),
];
