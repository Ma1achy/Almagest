import { texelM } from '../../../../core/math/geometry/cube';
import { scale, unit } from '../../../../core/math/vec';
import { bandByName } from '../../../../core/physics/light/spectrum/bands';
import { failed, succeeded, unhandled } from '../../../../core/result';
import type { Answer, AnswerFault, PlaceAsked, Spot, Take } from '../../../../universe/address/faces';
import { placeKey, placeParts } from '../../../../universe/address/place-key';
import { bodyOf, ownSeed } from '../../../../universe/systems/record';
import { livingLightEmittersAt } from '../../../life/light';
import { isEmitterRecord, type EmitterRecord } from '../adapters/emit';
import { crustEmittersAt, glowFieldSample, type PlacedEmitter } from '../feeds';
import { lightAnswer } from '../sources/answer';

interface Site {
  point: { dir?: Spot['direction']; altitudeM?: number; groundLevel?: number };
}

function say(fault: AnswerFault): string {
  switch (fault.kind) {
    case 'outside-law': return fault.says;
    case 'nothing-there': return 'No ' + fault.what + ' at ' + fault.address;
    case 'part-not-in-yet': return 'Not in yet — ' + fault.what;
    case 'not-in-yet': return 'Not in yet — ' + fault.face;
    case 'not-loaded': return fault.face + ' could not load. ' + fault.why;
    case 'off': return fault.giver + ' is off';
    case 'circle': return 'Light depends on itself through ' + fault.path.join(' / ');
    default: return unhandled(fault);
  }
}

export async function arrivingField(asked: PlaceAsked, take: Take):
  Promise<Answer<(site: Site) => number | string | undefined>> {
  const visible = lightAnswer(bandByName('visible'));
  if (!visible.ok) return visible;
  const face = await take('light');
  if (!face.ok) return face;
  const light = await face.value.of(asked);
  if (!light.ok) return light;
  const ground = await take('ground');
  if (!ground.ok) return ground;
  const surface = await ground.value.of(asked);
  if (!surface.ok) return surface;
  return succeeded(site => {
    const { dir, groundLevel, altitudeM } = site.point;
    if (!dir || groundLevel === undefined) return;
    const cellM = texelM(surface.value.radiusM, groundLevel);
    const spot = { direction: dir, cellM };
    const here = surface.value.at(spot);
    if (!here.ok) return say(here.error);
    const reading = light.value.sources(visible.value, { ...spot, heightM: altitudeM ?? here.value.reliefM }, {});
    return reading.ok ? reading.value.totalIrradianceWm2 : say(reading.error);
  });
}

export async function glowField(asked: PlaceAsked, take: Take):
  Promise<Answer<(site: Site) => number | string | undefined>> {
  const visible = lightAnswer(bandByName('visible'));
  if (!visible.ok) return visible;
  const parsed = placeParts(asked.address);
  if (!parsed.ok || !parsed.value.body) {
    return failed({ kind: 'outside-law', law: 'Light', says: 'Give a world address for local emitted flux.' });
  }
  const parts = parsed.value;
  const bodyId = parsed.value.body;
  const ground = await take('ground');
  if (!ground.ok) return ground;
  const surface = await ground.value.of(asked);
  if (!surface.ok) return surface;

  let worldSeed = 1;
  let o2Share = 0;
  let co2Share = 0;
  const agesFace = await take('ages');
  if (agesFace.ok) {
    const dated = await agesFace.value.of({ address: placeKey({ galaxy: parts.galaxy, star: parts.star }), moment: asked.moment });
    if (dated.ok && dated.value.system) {
      const body = bodyOf(dated.value.system.system, bodyId);
      if (body) {
        worldSeed = ownSeed(dated.value.system.system, body);
        o2Share = body.mix?.gases.o2 ?? 0;
        co2Share = body.mix?.gases.co2 ?? 0;
      }
    }
  }

  const crustFace = await take('crust');
  const crust = crustFace.ok ? await crustFace.value.of(asked) : undefined;
  const weatherFace = await take('weather');
  const weather = weatherFace.ok ? await weatherFace.value.of(asked) : undefined;
  const lifeFace = await take('life');
  const life = lifeFace.ok ? await lifeFace.value.of(asked) : undefined;
  const magFace = await take('magnetism');
  const mag = magFace.ok ? await magFace.value.of(asked) : undefined;
  const oval = mag?.ok && mag.value.kind === 'world' ? mag.value.oval : undefined;

  return succeeded(site => {
    const { dir, groundLevel, altitudeM } = site.point;
    if (!dir || groundLevel === undefined) return;
    const cellM = texelM(surface.value.radiusM, groundLevel);
    const cellAreaM2 = Math.max(1, cellM * cellM);
    const spot: Spot = { direction: dir, cellM };
    const here = surface.value.at(spot);
    if (!here.ok) return say(here.error);

    const heightM = altitudeM ?? here.value.reliefM;
    const normal = [...here.value.normal] as [number, number, number];
    const unitDir = unit(dir);
    const surfacePos = scale(unitDir, surface.value.radiusM + here.value.figureRiseM + heightM);
    const emitters: (EmitterRecord | PlacedEmitter)[] = [];

    const air = weather?.ok ? weather.value.at({ ...spot, heightM: Math.max(0, heightM) }) : undefined;
    const ambientK = air?.ok ? air.value.surfaceTemperatureK : 288;
    const solarDeg = air?.ok ? air.value.solarElevationDeg : -15;
    const windMS = air?.ok ? air.value.wind.speed10mMS : 3;

    if (weather?.ok && weather.value.lamps) {
      const lamps = weather.value.lamps({ ...spot, heightM: Math.max(0, heightM) }, { seed: worldSeed, o2Share, co2Share, oval });
      if (lamps.ok) {
        for (const lamp of lamps.value) {
          if (typeof lamp.address !== 'string' && isEmitterRecord(lamp.address)) emitters.push(lamp.address);
        }
      }
    }

    if (crust?.ok) {
      const cAt = crust.value.at(spot);
      if (cAt.ok) {
        const fromCrust = crustEmittersAt({
          parts,
          seed: worldSeed,
          direction: unitDir,
          normal,
          surfacePos,
          heightM,
          cellAreaM2,
          moment: asked.moment,
          ambientK,
          o2Share,
          nearVent: cAt.value.nearVent,
          heatWm2: cAt.value.heatWm2,
          edge: cAt.value.edge,
        });
        emitters.push(...fromCrust.emitters);
      }
    }

    if (life?.ok) {
      const web = life.value.web(spot);
      if (web.ok) {
        emitters.push(...livingLightEmittersAt({
          address: asked.address,
          seed: worldSeed,
          web: web.value,
          areaM2: cellAreaM2,
          windMS,
          solarElevationDeg: solarDeg,
          temperatureK: ambientK,
          imaginedEnabled: false,
          normal,
        }));
      }
    }

    const reading = glowFieldSample(emitters, cellAreaM2, asked.moment, visible.value);
    const answer = lightAnswer(reading);
    return answer.ok ? answer.value.fluxWm2 : say(answer.error);
  });
}
