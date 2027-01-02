import { broken, succeeded } from '../../../core/result';
import { airColumn, bodyLight } from '../../../makers/shared/light/adapters/system';
import { galaxyRecordOf } from '../../../makers/shared/light/resolve';
import { placeKey, placeParts, WHOLE_UNIVERSE } from '../../../universe/address/place-key';
import { elapsedGyr } from '../../../universe/time/now';
import { places } from '../../../universe/systems/orbits/orbit';
import type { Body } from '../../../universe/systems/record';
import { sayFault } from '../../../session/plug/register';
import {
  TWELVE_BANDS,
  type BandId12,
  gives,
  sayLightFault,
  takes,
  type DirectionClass,
  type SpectralBand,
  type PhysicalLightRecord,
} from '../../../makers/shared/light/index';
import { entries, log, share as unit, type Field } from '../../field.ts';
import type { FieldSite } from '../site';
import { skyLight } from '../../../makers/shared/light/sources/open';

const universeEntry = entries('universe', 'epoch', 'whole sky', 'one Planck integral', 'makers/shared/light/adapters/sky/first-light.ts');
const galaxyEntry = entries('galaxy', 'halo', 'one galaxy', 'one cached spectrum', 'makers/shared/light/adapters/sky/web.ts');
const starEntry = entries('star', 'sun', 'one star', 'one photosphere+corona integral', 'makers/shared/light/adapters/sky/stars.ts');
const planetEntry = entries('planet', 'body', 'one world', 'one day-night+magnetosphere integral', 'makers/shared/light/adapters/worlds.ts');
const groundEntry = entries('ground', 'ground', 'local column', 'one atmospheric window integral', 'makers/shared/light/adapters/air.ts');

const bandOf = (id: BandId12) => TWELVE_BANDS.find(b => b.id === id) ?? broken(`no band ${id}`);

function power(entry: ReturnType<typeof entries>, key: string, name: string, band: SpectralBand,
  record: (site: FieldSite) => PhysicalLightRecord | string | null, direction?: DirectionClass, reads: string[] = [], unit = 'W'): Field {
  const field = entry('physics', key, name, unit, site => {
    const target = record(site);
    if (!target || typeof target === 'string') return target;
    const reading = gives(target, site.time, band);
    if (!reading.ok) return sayLightFault(reading.error);
    return direction ? reading.value.byDirection[direction] : reading.value.totalWatts;
  }, reads, log);
  return { ...field, faces: ['light'], from: powerFrom(band, direction, field.shape === 'epoch') };
}

function powerFrom(band: SpectralBand, direction?: DirectionClass, sky = false): NonNullable<Field['from']> {
  return async (asked, take) => {
    const face = await take('light');
    if (!face.ok) return face;
    const light = await face.value.of(sky ? { ...asked, address: WHOLE_UNIVERSE } : asked);
    if (!light.ok) return light;
    const reading = light.value.gives(band);
    if (!reading.ok) return reading;
    const value = direction ? reading.value.byDirection[direction] : reading.value.totalWatts;
    return succeeded(() => value);
  };
}

function galaxyRecordFromSite(s: FieldSite): PhysicalLightRecord | null {
  const rec = s.record();
  return rec ? galaxyRecordOf('site:galaxy', rec) : null;
}

function bodyRecord(s: FieldSite, body?: Body) {
  const system = s.system();
  if (!body || !system) return null;
  const ageGyr = system.spec.age + elapsedGyr(s.time);
  const record = bodyLight(body.id, body, system, ageGyr, places(system, s.time));
  return record.ok ? record.value : sayFault(record.error);
}

function windowField(key: string, name: string, band: SpectralBand): Field {
  const field = groundEntry('physics', key, name, 'share', site => {
    const body = site.body(), planet = site.planet();
    if (!body || !planet) return null;
    const air = airColumn(body.id, body, planet.gases, site.point.altitudeM ?? 0, 1);
    const result = takes(air, site.time, band);
    return result.ok ? result.value.letThrough : sayLightFault(result.error);
  }, [], unit);
  return { ...field, faces: ['light'], async from(asked, take) {
    const face = await take('light');
    if (!face.ok) return face;
    const parsed = placeParts(asked.address);
    if (!parsed.ok) return { ok: false, error: { kind: 'nothing-there', address: asked.address, what: 'world' } };
    const { galaxy, star, body } = parsed.value;
    const light = await face.value.of({ ...asked, address: placeKey({ galaxy, star, body }) });
    if (!light.ok) return light;
    return succeeded(site => {
      if (!site.point.dir) return null;
      const column = light.value.at({ direction: site.point.dir, heightM: site.point.altitudeM, cellM: 1 });
      if (!column.ok) return sayFault(column.error);
      const reading = column.value.takes(band);
      return reading.ok ? reading.value.letThrough : sayFault(reading.error);
    });
  } };
}

const star = (s: FieldSite) => bodyRecord(s, s.sun());
const world = (s: FieldSite) => bodyRecord(s, s.body());

export const lightFields: readonly Field[] = [
  power(universeEntry, 'firstLightMicrowave', 'First-light microwave sky power', bandOf('microwave'),
    site => {
      const record = skyLight(site.time, site.source.how);
      return record.ok ? record.value : sayFault(record.error);
    }, undefined, [], 'W/m²'),
  ...TWELVE_BANDS.map(band => power(galaxyEntry, `power.${band.id}`, `Galaxy power (${band.label})`, band, galaxyRecordFromSite,
    undefined, ['galaxy.stars', 'galaxy.rate'])),
  power(starEntry, 'coronaSoftXray', 'Stellar soft X-ray power', bandOf('soft-xray'), star),
  power(planetEntry, 'daysideVisible', 'World dayside visible power', bandOf('visible'), world, 'dayside'),
  power(planetEntry, 'nightsideMidIr', 'World nightside mid-infrared power', bandOf('mid-ir'), world, 'nightside'),
  power(planetEntry, 'auroraRadio', 'World magnetospheric radio power', bandOf('radio'), world, 'beamed'),
  windowField('windowVisible', 'Air lets through, visible', bandOf('visible')),
  windowField('windowSoftXray', 'Air lets through, soft X-ray', bandOf('soft-xray')),
];

export const spectrumFields: readonly Field[] = TWELVE_BANDS.flatMap(band => {
  const key = 'power.' + band.id;
  const system: Field = {
    id: 'system.' + key, name: 'System power (' + band.label + ')', unit: 'W', scale: 'system', shape: 'system', family: 'physics',
    finest: 'one system', cost: 'sum of body spectra', state: 'used', range: 'sample', colour: log, reads: [],
    source: 'makers/shared/light/sources/system.ts', from: powerFrom(band),
  };
  return [
    system,
    power(starEntry, key, 'Star power (' + band.label + ')', band, star),
    power(planetEntry, key, 'World power (' + band.label + ')', band, world),
  ];
});
