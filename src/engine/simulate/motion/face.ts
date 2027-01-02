import { atan2 } from '../../../core/math/det';
import { dot, scale } from '../../../core/math/vec';
import { failed, succeeded } from '../../../core/result';
import { eastNorthAt } from '../../../makers/land/waters/compass';
import type { BodyAsked } from '../../../makers/life/creatures/gives';
import type { Motion, MotionInAir, MotionOnGround } from '../../../makers/shared/motion/gives';
import { compileBody } from '../../../makers/shared/motion/record';
import type { MotionWay } from '../../../makers/shared/motion/way';
import type { Answer, Face, Take, UniverseAsked } from '../../../universe/address/faces';
import { placeParts } from '../../../universe/address/place-key';
import { atPlace } from '../../run/fields/addressed';
import { airDensityAtKgM3 } from '../creatures/habitat';
import { contactGround } from './contact-ground';

export function openMotion(take: Take, { seed }: UniverseAsked): Face<Motion> {
  return { async of(asked): Promise<Answer<Motion>> {
    const [bodies, ground, planet, weather, minds] = await Promise.all([
      atPlace(take, 'bodies', asked), atPlace(take, 'ground', asked),
      atPlace(take, 'planet', asked), atPlace(take, 'weather', asked), atPlace(take, 'minds', asked),
    ]);
    const parts = placeParts(asked.address);
    if (!parts.ok) return failed({ kind: 'outside-law', law: 'motion', says: 'Give the address of a world or of an animal census tile.' });
    const herds = !minds.ok ? minds : minds.value.herds && parts.value.ground ? await minds.value.herds() : undefined;
    if (!bodies.ok) return bodies;
    if (!ground.ok) return ground;
    if (!planet.ok) return planet;
    if (!weather.ok) return weather;
    const inAir = (askedBody: BodyAsked, way: MotionWay): Answer<MotionInAir> => {
      const grown = bodies.value.grown(askedBody);
      if (!grown.ok) return grown;
      if (way.kind === 'still' && !grown.value.living.ways.land.can) {
        return failed({ kind: 'outside-law', law: 'standing on land', says: 'This body cannot stand on land.' });
      }
      const compiled = compileBody(grown.value);
      if (!compiled.ok) return failed({ kind: 'outside-law', law: compiled.error.kind, says: `Cannot move ${compiled.error.body}.` });
      const body = compiled.value;
      const spot = askedBody.spot;
      const surface = ground.value.at(spot);
      if (!surface.ok) return surface;
      const air = weather.value.at({ ...spot, heightM: Math.max(0, surface.value.reliefM + body.hipHeightM) });
      if (!air.ok) return air;
      const { pressurePa, temperatureK, wind } = air.value;
      const { airShares, gravityMS2 } = planet.value;
      const up = spot.direction, [east, north] = eastNorthAt(up);
      const frame = { originM: scale(up, ground.value.radiusM), axes: [east, north, up] as const };
      const windMps: [number, number, number] = [dot(wind.velocityMS, east), dot(wind.velocityMS, north), dot(wind.velocityMS, up)];
      return succeeded({
        body, way, frame,
        environment: { gravityMps2: gravityMS2, airDensityKgM3: airDensityAtKgM3(airShares, pressurePa, temperatureK), seed },
        wind: { meanMps: windMps, speedMps: Math.hypot(...windMps), yawRad: atan2(windMps[1], windMps[0]),
          roughness: wind.roughnessM, canopyHeightM: body.heightM, seed, waves: [] },
      });
    };
    // source: OURS, what a foot may meet is every kind of thing that lies on a ground; a herd plans its ways without it
    const at = async (askedBody: BodyAsked, way: MotionWay): Promise<Answer<MotionOnGround>> => {
      const moving = inAir(askedBody, way);
      if (!moving.ok) return moving;
      const contact = await atPlace(take, 'contact', asked);
      if (!contact.ok) return contact;
      const { body, frame } = moving.value;
      return succeeded({ ...moving.value, heightAt: contactGround(ground.value, contact.value, asked.address, frame,
        Math.min(askedBody.spot.cellM, body.heightM), body.heightM) });
    };
    const followed = <T>(id: string, tell: (individual: BodyAsked, way: MotionWay) => T): T | Extract<Answer<never>, { ok: false }> => {
      const move = herds?.ok ? herds.value.movement(id) : herds;
      if (!move) return failed({ kind: 'part-not-in-yet', what: 'daily routes for live herds' });
      return move.ok ? tell(move.value.individual, move.value.way) : move;
    };
    return succeeded({ of: id => followed(id, inAir), at, posed: async id => followed(id, at) });
  } };
}
