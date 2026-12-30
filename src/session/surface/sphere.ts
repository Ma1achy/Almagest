import { sub } from '../../core/math/vec';
import { failed, succeeded } from '../../core/result';
import { designPlace } from '../../engine/render/level/system';
import type { Sphere } from '../../engine/simulate/worlds/scene';
import type { DesignSky } from '../../makers/shared/light/sources/design';
import { siteOf } from '../../makers/land/planet-sites/site-place';
import { WORLDS } from '../../makers/land/planet-sites/living/record';
import { LAND_VIEWS, landScene } from '../../kinds/land/planet/land/views';
import { placeKey, type PlaceParts } from '../../universe/address/place-key';
import type { Answer, PlaceAsked, Take } from '../../universe/address/faces';
import { systemWithAge } from '../../universe/systems/dated';
import { surfaceOf } from '../star-systems/surface';
import { landAtDate } from '../star-systems/terrain';

export async function pictureSphere(take: Take, asked: PlaceAsked, parts: PlaceParts): Promise<Answer<{ sphere: Pick<Sphere, 'land' | 'radiusM' | 'air'>; design?: DesignSky }>> {
  const { address } = asked;
  const view = LAND_VIEWS.find(view => view.id === parts.galaxy);
  if (view) {
    const scene = landScene(view);
    const sphere = scene.spheres.find(body => body.id === parts.body);
    const place = sphere && designPlace(scene.frame, sphere);
    if (!sphere?.land || !place || placeKey({ ...place, ground: parts.ground }) !== address)
      return failed({ kind: 'nothing-there', address, what: 'ground of the design' });
    const air = sphere.air;
    if (air && siteOf(view.made)?.air !== 'earth') return failed({ kind: 'part-not-in-yet', what: 'gas mixture for ' + view.name });
    const stars = scene.spheres.filter(sun => sun.temperatureK > 0 && sun.albedo === undefined)
      .map(sun => ({ id: sun.id, radiusM: sun.radiusM, positionM: sub(sun.position, sphere.position), temperatureK: sun.temperatureK }));
    return succeeded({ sphere, design: { radiusM: sphere.radiusM, stars, air: air && {
      kind: 'air-windows', address, areaM2: 1, observerAltitudeM: 0, surfacePressurePa: air.pressurePa, gravityMS2: sphere.land.gravity,
      temperatureK: air.temperatureK, gases: WORLDS.wet.gases, dustDepthV: air.dust.depth, wetSurface: !!siteOf(view.made)?.wet,
    } } });
  }
  const ages = await take('ages');
  if (!ages.ok) return ages;
  const dated = await ages.value.of(asked);
  if (!dated.ok) return dated;
  const { system, body } = dated.value;
  if (!body || !system || body.kind === 'star') return failed({ kind: 'nothing-there', address, what: 'solid ground at this date' });
  const sphere = surfaceOf(systemWithAge(system.system, system.ageGyr), body);
  return succeeded({ sphere: sphere.land ? { ...sphere, land: landAtDate(sphere.land, asked.moment) } : sphere });
}
