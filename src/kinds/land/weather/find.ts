import { eastNorthToTangent } from '../../../makers/land/weather/math';
import { CELLS } from '../../../core/math/geometry/cube';
import { across, add, cross, dot, scale, spin, TAU, unit, type Vector3 } from '../../../core/math/vec';
import { bandByName } from '../../../core/physics/light/spectrum/bands';
import { failed, succeeded } from '../../../core/result';
import { nextTurn } from '../../../core/workers/turn';
import { lightAnswer } from '../../../makers/shared/light/sources/answer';
import { weatherSurfaceM } from '../../../makers/shared/particles/cover';
import type { Answer } from '../../../universe/address/faces';
import type { BodyCandidate, FindMatch, FindReading, FindRequest } from '../../../universe/address/find';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { tileForDirection, tileSpot } from '../../../universe/address/tile-spot';
import { bodyOf } from '../../../universe/systems/record';
import { steps, validMoment } from '../../../universe/time/clock';
import { overRelief } from './columns/relief';

async function alongTerminator(ask: FindRequest, candidate: BodyCandidate, moment: bigint, probes: number): Promise<Answer<FindMatch | undefined>> {
  const { address, body, atPc } = candidate;
  const parts = placeParts(address);
  if (!parts.ok) return failed({ kind: 'outside-law', law: 'search', says: 'Give a world address.' });
  const place = { address, moment };
  const visible = lightAnswer(bandByName('visible'));
  if (!visible.ok) return visible;
  const light = await ask.at('light', place);
  if (!light.ok) return light;
  const lamps = light.value.sources(visible.value);
  if (!lamps.ok) return lamps;
  const weather = await ask.at('weather', place);
  if (!weather.ok) return weather;
  const localSky = light.value.sources(visible.value, { direction: [0, 0, 1], cellM: 32 });
  if (!localSky.ok) return localSky;
  const localLamps = [...localSky.value.strong, ...localSky.value.hidden];
  for (const lamp of lamps.value.strong) {
    if (lamp.isEcho || lamp.irradianceWm2 <= 0) continue;
    const localLamp = localLamps.find(source => source.id === lamp.id);
    if (!localLamp) return failed({ kind: 'part-not-in-yet', what: 'direction of ' + lamp.id + ' over ' + address });
    const sun: Vector3 = [...localLamp.direction];
    const start = across(sun);
    for (let i = 0; i < probes; i++) {
      if (i && i % 32 === 0) await nextTurn();
      const horizon = spin(start, sun, TAU * i / probes);
      const dir = unit(add(horizon, sun, -Math.tan(Math.PI / 180)));
      const ground = tileForDirection(dir, body.radius, 32 / CELLS);
      const site = tileSpot(ground, body.radius);
      if (!site.ok) return site;
      const spot = site.value;
      const air = weather.value.at({ ...spot, heightM: 0 }, 'sustained');
      if (!air.ok) return air;
      if (!air.value.sky.sheets.some(sheet => sheet.grains)) continue;
      const water = await ask.at('waters', place);
      if (!water.ok) return water;
      const bed = water.value.at(spot);
      if (!bed.ok) return bed;
      const surfaceM = weatherSurfaceM(bed.value);
      const local = overRelief(air.value, spot, water.value, surfaceM, weather.value);
      if (!local.ok) return local;
      for (const sheet of local.value.sky.sheets) {
        const field = sheet.grains;
        if (!field) continue;
        const { samples, width, stepM, crest } = field;
        let nearest = Infinity, alongM = 0, acrossM = 0, sample;
        for (const [index, grain] of samples.entries()) {
          if (grain.radiusUm < 1 || grain.radiusUm > 10 || grain.spread > 0.15 || grain.extinctionPerKm <= 0) continue;
          const x = index % width - (width - 1) / 2;
          const y = Math.floor(index / width) - (samples.length / width - 1) / 2;
          if (x * x + y * y >= nearest) continue;
          nearest = x * x + y * y;
          alongM = x * stepM;
          acrossM = y * stepM;
          sample = grain;
        }
        if (!sample) continue;
        const along = unit(eastNorthToTangent(spot.direction, crest.eastMS, crest.northMS));
        const point = add(scale(spot.direction, body.radius), along, alongM);
        const direction = unit(add(point, cross(spot.direction, along), acrossM));
        const target = tileForDirection(direction, body.radius, 32 / CELLS);
        const heightM = (sample.topM + sample.baseM) / 2;
        const here = light.value.sources(visible.value, { ...spot, direction, heightM: surfaceM + heightM });
        if (!here.ok) return here;
        const lit = [...here.value.strong, ...here.value.hidden].find(source => source.id === lamp.id);
        if (!lit || lit.hiddenBehind && lit.hiddenBehind !== 'observer-horizon') continue;
        // source: tangent ray to the planet from the height of the scattering grains.
        const sine = dot(direction, lit.direction);
        if (sine >= 0 || (body.radius + surfaceM + heightM) * Math.sqrt(1 - sine * sine) <= body.radius) continue;
        const opticalDepth = sample.extinctionPerKm * (sample.topM - sample.baseM) / 2000;
        const why = [sheet.kindName, 'lit by ' + lamp.id, Math.round(heightM) + ' m high', sample.radiusUm.toFixed(2) + ' μm grains',
          (100 * sample.spread).toFixed(1) + '% spread', 'vertical optical depth ' + opticalDepth.toPrecision(3)].join(', ');
        return succeeded({ address: placeKey({ ...parts.value, ground: target }), moment, atPc, size: 'ground',
          radiusM: spot.cellM / 2, name: 'Rainbow cloud', why });
      }
    }
  }
  return succeeded(undefined);
}

export async function findRainbowCloud(ask: FindRequest): Promise<Answer<FindReading>> {
  let found = false;
  const inspect = async (candidate: BodyCandidate): Promise<Answer<readonly FindMatch[]>> => {
    if (found || !(candidate.body.air > 0)) return succeeded([]);
    const hours = ask.parts.body ? Math.min(24, ask.budget) : 1;
    for (let hour = 0; hour < hours; hour++) {
      const moment = ask.moment + steps(3600 * hour);
      if (!validMoment(String(moment))) break;
      await nextTurn();
      const hit = await alongTerminator(ask, candidate, moment, ask.parts.body ? 256 : 64);
      if (!hit.ok) return hit;
      if (hit.value) {
        found = true;
        return succeeded([hit.value]);
      }
    }
    return succeeded([]);
  };
  if (!ask.parts.body) return ask.systems(inspect);
  const { galaxy, star } = ask.parts;
  const age = await ask.at('ages', { address: placeKey({ galaxy, star }), moment: ask.moment });
  if (!age.ok) return age;
  const system = age.value.system?.system;
  const body = system && bodyOf(system, ask.parts.body);
  if (!body || !system) return failed({ kind: 'nothing-there', address: ask.address, what: 'a world at this date' });
  const hit = await inspect({ address: placeKey({ galaxy, star, body: body.id }), moment: ask.moment, atPc: ask.centrePc, body, system });
  return hit.ok ? succeeded({ matches: hit.value, examined: 1, truncated: !found && ask.budget < 24 }) : hit;
}
