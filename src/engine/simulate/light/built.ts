import { placedOver } from '../../../makers/land/planet-sites/land/ground/datum-radius';
import { orbitPosition } from '../../../makers/shared/light/sources/orbits';
import { failed, succeeded } from '../../../core/result';
import type { Answer, PlaceAsked, Take } from '../../../universe/address/faces';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { localToSphereDir } from '../../../makers/built/settlements/world';
import { shipEmitter, swarmEmitter, townEmitter } from '../../../makers/shared/light/adapters/emit';
import type { CandidateLightSource } from '../../../makers/shared/light/sources/records';
import { atPlace } from '../../run/fields/addressed';
import { burning } from '../worlds/light/lamp';

export async function townLights(take: Take, world: PlaceAsked): Promise<Answer<CandidateLightSource[]>> {
  const networks = await atPlace(take, 'networks', world);
  if (!networks.ok) return networks;
  const plan = networks.value.infrastructure?.('ground');
  if (!plan) return failed({ kind: 'part-not-in-yet', what: 'town lighting networks' });
  if (!plan.ok) return plan;
  const weather = await atPlace(take, 'weather', world);
  if (!weather.ok) return weather;
  const { radiusM } = plan.value.worldCiv.causes;
  const lamps: CandidateLightSource[] = [];
  for (const region of plan.value.regions) {
    for (const town of region.towns) {
      if (!town.nightLightPowerW && !town.wasteHeatPowerW) continue;
      const { site, townAddress } = town;
      const direction = localToSphereDir(region.centreDir, ...site.centre, radiusM);
      const sky = weather.value.at({ direction: [...direction], heightM: site.elevationM, cellM: 2 * site.urbanRadiusM });
      if (!sky.ok) return sky;
      const address = townEmitter({
        address: townAddress,
        areaM2: Math.PI * site.urbanRadiusM ** 2,
        population: site.populationCount,
        ambientTemperatureK: sky.value.surfaceTemperatureK,
        measured: { lampPowerW: town.nightLightPowerW * burning(sky.value.solarElevationDeg), wasteHeatW: town.wasteHeatPowerW },
        normal: direction,
      });
      lamps.push({ id: townAddress, address, emittingRadiusM: site.urbanRadiusM, positionAt: placedOver(plan.value.worldCiv.causes, [...direction], site.elevationM), surfaceNormal: direction });
    }
  }
  return succeeded(lamps);
}

interface WorkedLights {
  systemCandidates: CandidateLightSource[];
  shells: CandidateLightSource[];
}

export async function stationLights(take: Take, world: PlaceAsked): Promise<Answer<WorkedLights>> {
  const parts = placeParts(world.address);
  if (!parts.ok) return failed({ kind: 'nothing-there', address: world.address, what: 'star system' });
  const { galaxy, star } = parts.value;
  const works = await atPlace(take, 'works', { ...world, address: placeKey({ galaxy, star }) });
  if (!works.ok) return works;
  const lamps: CandidateLightSource[] = [];
  for (const { record, orbitState, activeHeatOutW } of works.value.stations) {
    if (!activeHeatOutW) continue;
    const { address, thermal } = record;
    lamps.push({
      id: address,
      positionAt: orbitState.systemPositionM,
      address: shipEmitter({
        address,
        reactorPowerW: activeHeatOutW,
        radiatorTemperatureK: thermal.radiatorTempK,
        radiatorOnly: true,
        areaM2: thermal.radiatorAreaM2,
      }),
    });
  }
  const { system, light } = works.value;
  const shells: CandidateLightSource[] = [];
  for (const star of light.stars) {
    const { starId, naturalLuminosityW, transmittedLuminosityW, thermal } = star;
    if (!thermal.length) continue;
    const host = system.bodies.find(body => body.id === starId);
    if (!host) return failed({ kind: 'nothing-there', what: 'star hosting the collectors', address: world.address });
    if (!(naturalLuminosityW > 0 && transmittedLuminosityW >= 0 && transmittedLuminosityW <= naturalLuminosityW))
      return failed({ kind: 'outside-law', law: 'Light', says: 'Check the collected and transmitted power of ' + starId });
    for (const { address, radiusM, temperatureK, powerW } of thermal) {
      if (!powerW) continue;
      if (!(temperatureK > 0 && radiusM > 0 && powerW > 0))
        return failed({ kind: 'outside-law', law: 'Light', says: 'Check collector radius, temperature and power at ' + address });
      // source: WorksLight reports all intercepted power as thermal radiation, with no reflected component.
      shells.push({
        id: address,
        surroundsId: starId,
        emittingRadiusM: radiusM,
        positionAt: orbitPosition(system, starId),
        address: swarmEmitter({
          address,
          starRadiusM: host.radius,
          starTemperatureK: star.temperatureK,
          orbitRadiusM: radiusM,
          coverageFraction: powerW / naturalLuminosityW,
          panelReflectanceVis: 0,
          panelEmissivityIr: 1,
          measured: { starTotalW: naturalLuminosityW, interceptedW: powerW, temperatureK },
        }),
      });
    }
  }
  return succeeded({ systemCandidates: lamps, shells });
}
