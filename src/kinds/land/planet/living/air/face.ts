import { len, unit } from '../../../../../core/math/vec';
import { gasScaleM } from '../../../../../core/physics/matter/gas-scale';
import { byName } from '../../../../../core/random/chain';
import { failed, succeeded } from '../../../../../core/result';
import { skyLighting } from '../../../../../engine/render/light/sky/lamps';
import { airMaterial, airTopM, skyProfile } from '../../../../../engine/render/volume/air/profile';
import { vacuumView } from '../../../../../engine/render/volume/air/vacuum';
import { atPlace } from '../../../../../engine/run/fields/addressed';
import { fromBody } from '../../../../../makers/land/planet-sites/living/record';
import type { Answer, Faces, Take } from '../../../../../universe/address/faces';
import { placeKey, placeParts } from '../../../../../universe/address/place-key';
import type { AirColumn, AirField, AirView } from '../../../../../universe/systems/air/gives';
import { airCells } from './cells';
import { transport, transportProgram } from './transport';

export function airFrom(take: Take, seed: number): Faces['air'] {
  return { async of(asked): Promise<Answer<AirField>> {
    const parts = placeParts(asked.address);
    if (!parts.ok || !parts.value.body) return failed({ kind: 'nothing-there', address: asked.address, what: 'a world for air' });
    const { galaxy, star, body: bodyId } = parts.value;
    const address = placeKey({ galaxy, star, body: bodyId });
    const place = { address, moment: asked.moment };
    const planet = await atPlace(take, 'planet', place);
    if (!planet.ok) return planet;
    const { system, body, airPa, meanK } = planet.value;
    const giant = body.make === 'giant' || body.make === 'neptune';
    const light = await atPlace(take, 'light', place);
    if (!light.ok) return light;
    if (!giant && !(airPa > 0)) {
      return succeeded({ at(spot): Answer<AirColumn> {
        const length = len(spot.direction), heightM = spot.heightM ?? 0;
        if (!(length > 0 && heightM >= 0 && spot.cellM > 0 && Number.isFinite(length + heightM + spot.cellM)))
          return failed({ kind: 'outside-law', law: 'air', says: 'Give a direction, a positive cell width and a nonnegative height in metres.' });
        const point = { direction: unit(spot.direction, length), cellM: spot.cellM, heightM };
        return succeeded({
          pressurePa: 0, temperatureK: meanK, radiusM: body.radius, scaleM: 0, topM: 0, hazeOpticalDepth: 0, dustOpticalDepth: 0,
          why: ['No atmosphere (0 Pa): starlight and ground light pass unattenuated.'],
          open(): Answer<AirView> {
            const lightHere = skyLighting(light.value, point, false);
            if (!lightHere.ok) return lightHere;
            const { lamps, albedo, nightWm2SrUm } = lightHere.value;
            return succeeded(vacuumView(lamps, albedo, body.radius, heightM, nightWm2SrUm));
          },
        });
      } });
    }
    const weather = await atPlace(take, 'weather', place);
    if (!weather.ok) return weather;
    const clouds = await atPlace(take, 'clouds', place);
    if (!clouds.ok) return clouds;
    const ground = giant ? undefined : await atPlace(take, 'ground', place);
    if (ground && !ground.ok && ground.error.kind !== 'nothing-there') return ground;
    const waters = giant ? undefined : await atPlace(take, 'waters', place);
    if (waters && !waters.ok && waters.error.kind !== 'nothing-there') return waters;
    const bodySeed = byName(seed, 'body', address);
    const recipe = (ground?.ok ? ground.value.land?.planet : undefined) ?? fromBody(body, bodySeed, system.spec.age);
    const material = airMaterial(recipe);
    if (!material) return failed({ kind: 'part-not-in-yet', what: 'gas optics at this pressure and gravity' });
    const program = await transportProgram();
    if (!program.ok) return program;
    return succeeded({ at(spot): Answer<AirColumn> {
      const length = len(spot.direction), heightM = spot.heightM ?? 0;
      if (!(length > 0 && heightM >= 0 && spot.cellM > 0 && Number.isFinite(length + heightM + spot.cellM)))
        return failed({ kind: 'outside-law', law: 'air', says: 'Give a direction, a positive cell width and a nonnegative height in metres.' });
      const point = { direction: unit(spot.direction, length), cellM: spot.cellM, heightM };
      const sample = weather.value.at({ ...point, heightM: 0 }, 'sustained');
      if (!sample.ok) return sample;
      const { surfacePressurePa: pressurePa, surfaceTemperatureK: temperatureK, radiusM, sky, reasons } = sample.value;
      const air = { ...material, pressurePa, temperatureK };
      const world = { ...recipe, pressure: pressurePa, warmth: temperatureK };
      const scaleM = gasScaleM(air, world.gravity);
      const topM = airTopM(scaleM, radiusM);
      return succeeded({ pressurePa, temperatureK, radiusM, scaleM, topM, hazeOpticalDepth: air.dust.depth,
        dustOpticalDepth: sky.dust.opticalDepth, why: [...reasons, 'Gas scale height ' + scaleM + ' m at ' + pressurePa + ' Pa.'],
        open(): Answer<AirView> {
          const lightHere = skyLighting(light.value, point, (world.gases.o2 ?? 0) > 0);
          if (!lightHere.ok) return lightHere;
          const cells = airCells(clouds.value, weather.value, waters?.ok ? waters.value : undefined, point, radiusM, giant);
          if (!cells.ok) return cells;
          const { lamps, albedo, oxygenCdM2, nightWm2SrUm } = lightHere.value;
          const dust = { opticalDepth: sky.dust.opticalDepth, mixedDepthM: sample.value.wind.mixedDepthM };
          const profile = skyProfile(world, air, { ...lamps[0]!, radiusM, albedo, oxygenCdM2, dust });
          const view = transport(program.value, profile, lamps, cells.value, heightM, bodySeed, nightWm2SrUm);
          return view.ok ? succeeded({ ...view.value, volume: { ...view.value.volume, radiusM, topM } }) : view;
        },
      });
    } });
  } };
}
