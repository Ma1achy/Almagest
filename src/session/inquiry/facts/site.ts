import { CELLS, direction, finestLevel, nodeAt, texelM } from '../../../core/math/geometry/cube';
import { failed, succeeded, type Result } from '../../../core/result';
import type { WorldPeopleRecord } from '../../../makers/built/settlements/people';
import type { AnswerFault, PlaceAsked, Spot, Take } from '../../../universe/address/faces';
import { placeKey, type PlaceParts } from '../../../universe/address/place-key';
import { YEAR_S, steps } from '../../../universe/time/clock';
import { askOf, missingStep, reading, step, type Before } from './step';
import type { MissingFact } from '../gives';

interface SiteFacts {
  readonly steps: readonly Before[];
  readonly nearby: readonly Before[];
  readonly unavailable?: readonly MissingFact[];
}

export async function siteFacts(take: Take, asked: PlaceAsked, parts: PlaceParts, radiusM: number,
  localName: (seed: number) => string): Promise<Result<SiteFacts, AnswerFault>> {
  const tile = parts.ground;
  const bodyAt = { ...asked, address: placeKey({ galaxy: parts.galaxy, star: parts.star, body: parts.body }) };
  if (!tile) {
    if (!parts.thing) return succeeded({ steps: [], nearby: [] });
    if (parts.thing !== 'people') return failed({ kind: 'nothing-there', address: asked.address, what: 'Choose a ground tile that holds this thing' });
    const found = await askOf(take, 'peoples', bodyAt);
    return found.ok ? succeeded({ steps: [peopleStep(asked, found.value.people, localName)], nearby: [] }) : found;
  }
  const { face, level, i, j } = tile, side = 2 ** level;
  if (face < 0 || face >= 6 || level < 0 || level > finestLevel(radiusM) || i < 0 || i >= side || j < 0 || j >= side) {
    return failed({ kind: 'outside-law', law: 'ground address', says: 'Choose a tile on the ground of this body' });
  }
  const spot: Spot = { direction: direction(face, nodeAt(level, (i + 0.5) * CELLS), nodeAt(level, (j + 0.5) * CELLS)), cellM: texelM(radiusM, level) * CELLS };
  const [ground, climate, waters, life, weather, peoples] = await Promise.all([
    askOf(take, 'ground', bodyAt), askOf(take, 'climate', bodyAt), askOf(take, 'waters', bodyAt),
    askOf(take, 'life', bodyAt), askOf(take, 'weather', bodyAt), askOf(take, 'peoples', bodyAt),
  ]);
  const surface = ground.ok ? ground.value.at(spot) : ground;
  const air = climate.ok ? climate.value.at(spot) : climate;
  const water = waters.ok ? waters.value.at(spot) : waters;
  const web = life.ok ? life.value.web(spot) : life;
  const sky = weather.ok ? weather.value.at(spot) : weather;
  const towns = peoples.ok ? peoples.value.sites(spot, spot.cellM, 1) : peoples;
  const tileAt = { ...asked, address: placeKey({ ...parts, thing: undefined }) };
  const thing = (id: string) => ({ ...asked, address: placeKey({ ...parts, thing: id }) });
  const under: Before[] = [];
  const nearby: Before[] = [];
  const unavailable: MissingFact[] = [];
  for (const [stage, result] of [['species', web], ['sea', water], ['storm', sky], ['people', peoples], ['town', towns]] as const) {
    if (!result.ok) unavailable.push({ address: tileAt.address, stage, fault: result.error });
  }
  const sea = water.ok ? water.value : undefined;
  if (sea?.bodyKind === 'sea') {
    const here = step(thing('sea'), 'sea', 'Sea', [reading('Depth', sea.depthM, 'm'), reading('Salt', sea.saltGKg, 'g/kg')], [sea.why]);
    nearby.push(here);
    under.push(here);
  } else if (!water.ok) under.push(missingStep(tileAt, 'sea', water.error));
  under.push(air.ok ? step(tileAt, 'climate', air.value.zoneName, [
    reading('Annual warmth', air.value.annualMeanKelvin, 'K'), reading('Annual rain', air.value.annualRainMYr, 'm/yr'),
  ]) : missingStep(tileAt, 'climate', air.error));
  under.push(surface.ok ? step(tileAt, 'ground', surface.value.rockId, [
    reading('Elevation', surface.value.heightM, 'm'),
    ...surface.value.incisionM === undefined ? [] : [reading('Channel incision', surface.value.incisionM, 'm')],
    ...surface.value.flowM3S === undefined ? [] : [reading('River discharge', surface.value.flowM3S, 'm³/s')],
  ]) : missingStep(tileAt, 'ground', surface.error));
  if (web.ok) for (const { record, densityPerKm2 } of web.value.species) {
    const origin = asked.moment - steps((web.value.ageGyr - record.divergedGyr) * 1e9 * YEAR_S);
    nearby.push(step({ ...thing(`species:${record.id}`), moment: origin }, 'species', record.name,
      [reading('Body mass', record.body.massKg.value, 'kg'), reading('Local density at observation', densityPerKm2, 'per km²')], record.causes));
  }
  if (peoples.ok) nearby.push(peopleStep(thing('people'), peoples.value.people, localName));
  if (towns.ok) for (const town of towns.value) {
    nearby.push(step({ ...thing(`town:${town.siteSeed}`), moment: town.foundedMoment }, 'town', localName(town.siteSeed),
      [reading('Population at observation', town.populationCount, 'people'), reading('Urban radius', town.urbanRadiusM, 'm')], [town.why]));
  }
  const storm = sky.ok ? sky.value.nearestStorm : null;
  if (storm) nearby.push(step({ ...thing(`storm:${storm.id}`), moment: storm.birthMoment }, 'storm', storm.name,
    [reading('Radius', storm.radiusM, 'm'), reading('Peak wind', storm.peakWindMS, 'm/s')], sky.ok ? sky.value.reasons : []));
  if (!parts.thing) return surface.ok ? succeeded({ steps: under.slice(-1), nearby, unavailable }) : surface;
  const named = nearby.find(entry => entry.address === asked.address);
  if (!named) {
    const kind = parts.thing.split(':')[0];
    const source = kind === 'species' ? web : kind === 'town' ? towns : kind === 'people' ? peoples : kind === 'storm' ? sky : kind === 'sea' ? water : undefined;
    return source && !source.ok ? source : failed({ kind: source ? 'nothing-there' : 'part-not-in-yet', address: asked.address, what: parts.thing });
  }
  const lifeStep = web.ok ? step(tileAt, 'life', web.value.stage, [reading('World age at observation', web.value.ageGyr, 'Gyr')]) : missingStep(tileAt, 'life', web.error);
  if (named.stage === 'species' || named.stage === 'town' || named.stage === 'people') under.unshift(lifeStep);
  if (named.stage === 'town' && peoples.ok) under.unshift(peopleStep(bodyAt, peoples.value.people, localName));
  return succeeded({ steps: [named, ...under.filter(entry => entry !== named)], nearby, unavailable });
}

function peopleStep(asked: PlaceAsked, record: WorldPeopleRecord,
  localName: (seed: number) => string) {
  return step({ ...asked, moment: record.originMoment }, 'people', localName(record.peopleSeed),
    [reading('Arable land', record.arableLandHa, 'ha')], [record.originReason]);
}
