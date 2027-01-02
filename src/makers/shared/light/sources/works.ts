import { blackBodySurfaceWatts } from '../../../../core/physics/light/spectrum/bands';
import { failed, succeeded, unhandled, type Result } from '../../../../core/result';
import type { LightFault } from '../../../../core/physics/light/spectrum/fault';
import type { Answer, Take } from '../../../../universe/address/faces';
import { placeKey, type PlaceParts } from '../../../../universe/address/place-key';
import type { Body } from '../../../../universe/systems/record';
import type { Moment } from '../../../../universe/time/clock';
import type { WorksLight } from '../../../built/space-works/light';
import { gives } from '../face';
import type { LightOf } from '../gives';
import { buildGivesReading, type EmissionPart, type GivesReading } from '../reading';
import type { PhysicalLightRecord } from '../records';
import { isEmitterRecord, withNightCityPower } from '../adapters/emit';
import type { CandidateLightSource } from './records';

declare module '../../../../universe/address/faces' {
  interface Faces { readonly 'worked-light': Face<LightOf> }
}

export interface BuiltLight {
  readonly works: WorksLight;
  readonly nightPowerW: ReadonlyMap<string, number>;
}

export async function builtLight(take: Take, parts: PlaceParts, moment: Moment, bodies: readonly Body[]): Promise<Answer<BuiltLight>> {
  const giver = await take('works');
  if (!giver.ok) return giver;
  const address = placeKey({ galaxy: parts.galaxy, star: parts.star });
  const works = await giver.value.of({ address, moment });
  if (!works.ok) return works;
  const occupied = new Set(works.value.peoples.map(people => people.homeBodyId));
  const nightPowerW = new Map<string, number>();
  for (const body of bodies) {
    const address = placeKey({ galaxy: parts.galaxy, star: parts.star, body: body.id });
    if (!occupied.has(address)) continue;
    const towns = await take('town-impact');
    if (!towns.ok) return towns;
    const opened = await towns.value.of({ address, moment });
    if (!opened.ok) {
      const fault = opened.error;
      switch (fault.kind) {
        case 'nothing-there': continue;
        case 'not-in-yet': case 'not-loaded': case 'off': case 'circle': case 'part-not-in-yet': case 'outside-law': return failed(fault);
        default: return unhandled(fault);
      }
    }
    nightPowerW.set(body.id, opened.value.nightLightPowerW);
  }
  return succeeded({ works: works.value.light, nightPowerW });
}

export function lightedWorld(record: PhysicalLightRecord, id: string, built: BuiltLight | undefined): PhysicalLightRecord {
  const nightCityPowerW = built?.nightPowerW.get(id);
  return isEmitterRecord(record) && record.family === 'worlds-day-night' && nightCityPowerW !== undefined
    ? withNightCityPower(record, nightCityPowerW)
    : record;
}

export function workedEmission(record: PhysicalLightRecord, starId: string, built: BuiltLight | undefined): CandidateLightSource['emission'] {
  const star = built?.works.stars.find(source => source.starId === starId);
  if (!built || !star || star.naturalLuminosityW <= 0) return undefined;
  if (!star.thermal.length && !built.works.worlds.some(world => world.starId === starId)) return undefined;
  return (moment, band, receiverId): Result<GivesReading, LightFault> => {
    const factor = built.works.directShare(starId, receiverId);
    const natural = gives(record, moment, band);
    if (!natural.ok || (factor === 1 && !star.thermal.length)) return natural;
    const parts: EmissionPart[] = natural.value.parts.map(part => ({ ...part, watts: part.watts * factor }));
    for (const shell of star.thermal) {
      const { watts } = blackBodySurfaceWatts(band, shell.temperatureK, shell.radiatingAreaM2);
      parts.push({
        family: 'swarms', name: 'Collector heat from ' + shell.address, direction: 'isotropic', watts,
        mechanism: 'Thermal radiation of intercepted starlight', temperatureK: shell.temperatureK,
        basis: 'theory', source: 'Dated collector power and temperature from space works',
      });
    }
    return buildGivesReading({
      ...natural.value, parts, monochromaticWattsPerHz: natural.value.meanWattsPerHz * factor,
      darkBecause: natural.value.darkBecause ?? 'Dark, because the works intercept the starlight in this band',
    });
  };
}
