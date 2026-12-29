import { failed, succeeded, type Result } from '../../../core/result';
import { unitDir, WAY_LAYERS, type GroundSample, type WayLayer, type WayReading } from '../../../makers/built/ways/ground-sample';
import type { WayGroundPlace, Ways } from '../../../makers/built/ways/gives';
import { WAY_BASE_LIST } from '../../../makers/built/ways/record';
import { readWay, resolutionForWayM, type FoundWay, type WayEnd } from '../../../makers/built/ways/routes/search';
import type { AnswerFault, Face, Take } from '../../../universe/address/faces';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { atPlace } from '../../run/fields/addressed';

const hasWayTerrain = <T extends object>(ground: T): ground is T & WayGroundPlace =>
  'wayTerrain' in ground && typeof ground.wayTerrain === 'object' && ground.wayTerrain !== null;

export async function openWays(take: Take): Promise<Face<Ways>> {
  return { async of(asked): Promise<Result<Ways, AnswerFault>> {
    const parts = placeParts(asked.address);
    if (!parts.ok || !parts.value.body) return failed({ kind: 'nothing-there', address: asked.address, what: 'a world for the way' });
    const { galaxy, star, body } = parts.value;
    const address = placeKey({ galaxy, star, body }), place = { ...asked, address };
    const land = await atPlace(take, 'ground', place);
    if (!land.ok) return land;
    const water = await atPlace(take, 'waters', place);
    if (!water.ok) return water;
    const air = await atPlace(take, 'weather', place);
    if (!air.ok) return air;
    const { radiusM } = land.value;
    return succeeded({ async between({ from, to, mover, layer, heightM }): Promise<Result<FoundWay, AnswerFault>> {
      const who = WAY_BASE_LIST.find(base => base.id === mover);
      if (!who) return failed({ kind: 'outside-law', law: 'mover', says: `Unknown mover ${mover}` });
      const startLayer = layer ?? (who.parts.land.enabled ? 'ground' : who.parts.air.enabled ? 'air' : who.parts.water.canSwim ? 'water' : 'burrow');
      if (!WAY_LAYERS.includes(startLayer) || heightM !== undefined && !Number.isFinite(heightM))
        return failed({ kind: 'outside-law', law: 'way layer', says: 'Choose a way layer and a finite height in metres.' });
      if (![from, to].every(direction => direction.every(Number.isFinite) && Math.hypot(...direction) > 0))
        return failed({ kind: 'outside-law', law: 'way direction', says: 'Supply two nonzero directions.' });
      const point = (dir: typeof from, layer: WayLayer): WayEnd => ({
        domain: 'world', worldAddress: address, radiusM, dir: unitDir(dir), layer, offsetFromSurfaceM: heightM,
      });
      const source: WayReading<AnswerFault> = { worldAddress: address, radiusM, drift: true, sample(direction, cellM): Result<GroundSample, AnswerFault> {
        const spot = { direction, cellM };
        const ground = land.value.at(spot);
        if (!ground.ok) return ground;
        if (!hasWayTerrain(ground.value)) return failed({ kind: 'part-not-in-yet', what: 'ground and obstacles for ways' });
        const wet = water.value.at(spot);
        if (!wet.ok) return wet;
        const weather = air.value.at({ ...spot, heightM: ground.value.heightM });
        if (!weather.ok) return weather;
        const wind = air.value.windMS({ ...spot, heightM: ground.value.heightM + (heightM ?? 0) });
        if (!wind.ok) return wind;
        const { temperatureK: kelvin, pressurePa } = weather.value;
        const airDensityKgM3 = pressurePa === 0 ? 0 : 'densityKgM3' in weather.value ? weather.value.densityKgM3 : undefined;
        if (typeof airDensityKgM3 !== 'number' || !Number.isFinite(airDensityKgM3))
          return failed({ kind: 'part-not-in-yet', what: 'air density for ways' });
        const { surfacePresent, surfaceLevelM, flowVectorBodyMS } = wet.value;
        const { heightM: groundM, wayTerrain } = ground.value;
        return succeeded({ ...wayTerrain, heightM: groundM,
          waterSurfaceM: surfacePresent ? surfaceLevelM : null,
          waterDepthM: surfacePresent ? Math.max(0, surfaceLevelM - groundM) : 0,
          waterFlowMps: flowVectorBodyMS, pressurePa, kelvin, airDensityKgM3, windMS: wind.value });
      } };
      const result = readWay(who, point(from, startLayer), point(to, startLayer), asked.moment, source, {
        targetResolutionM: resolutionForWayM(from, to, radiusM),
      });
      if (result.ok) return result;
      if (result.error.kind !== 'no-way') return failed(result.error);
      return failed({ kind: 'outside-law', law: 'way', says: result.error.why });
    } });
  } };
}
