import { galaxyRecordOf } from '../../../makers/shared/emission-reflection/resolve';
import { AU, SUN_K, SUN_M } from '../../../universe/systems/record';
import {
  TWELVE_BANDS,
  type BandId12,
  gives,
  sayLightFault,
  takes,
  type DirectionClass,
  type SpectralBand,
  type PhysicalLightRecord,
} from '../../../makers/shared/emission-reflection/index';
import { entries, log, share as unit, type Field } from '../../field.ts';
import type { FieldSite } from '../site';
import { broken } from '../../../core/result';
import type { Moment } from '../../../universe/time/clock';

const universeEntry = entries('universe', 'epoch', 'whole sky', 'one Planck integral', 'makers/shared/emission-reflection/adapters/sky/first-light.ts');
const galaxyEntry = entries('galaxy', 'halo', 'one galaxy', 'one cached spectrum', 'makers/shared/emission-reflection/adapters/sky/web.ts');
const starEntry = entries('star', 'sun', 'one star', 'one photosphere+corona integral', 'makers/shared/emission-reflection/adapters/sky/stars.ts');
const planetEntry = entries('planet', 'body', 'one world', 'one day-night+magnetosphere integral', 'makers/shared/emission-reflection/adapters/worlds.ts');
const groundEntry = entries('ground', 'ground', 'local column', 'one atmospheric window integral', 'makers/shared/emission-reflection/adapters/air.ts');

const bandOf = (id: BandId12) => TWELVE_BANDS.find(b => b.id === id) ?? broken(`no band ${id}`);

function watts(record: PhysicalLightRecord | null, moment: Moment, band: SpectralBand, direction?: DirectionClass): number | null {
  if (!record) return null;
  const res = gives(record, moment, band);
  if (!res.ok) return broken(sayLightFault(res.error));
  return direction ? res.value.byDirection[direction] : res.value.totalWatts;
}

function share(record: PhysicalLightRecord | null, band: SpectralBand): number | null {
  if (!record) return null;
  const res = takes(record, band);
  return res.ok ? res.value.letThrough : broken(sayLightFault(res.error));
}

function galaxyRecordFromSite(s: FieldSite): PhysicalLightRecord | null {
  const rec = s.record();
  return rec ? galaxyRecordOf('site:galaxy', rec) : null;
}

function starRecordFromSite(s: FieldSite): PhysicalLightRecord | null {
  const sun = s.sun();
  const sys = s.system();
  if (!sun || !sys) return null;
  return {
    kind: 'stars-and-corona',
    address: `site:star:${sun.id}`,
    seed: sun.seed ?? sys.spec.seed,
    massKg: sun.mass,
    radiusM: sun.radius,
    temperatureK: sun.temperature,
    rotationDayS: Math.max(3600, Math.abs(sun.day)),
    ageGyr: sys.spec.age,
    metalsDex: sys.spec.metals,
  };
}

function worldRecordFromSite(s: FieldSite): PhysicalLightRecord | null {
  const b = s.body();
  const sun = s.sun();
  const sys = s.system();
  if (!b || !sys) return null;
  const make = b.make === 'star' || b.make === 'hole' ? 'rock' : b.make;
  const distM = b.orbit?.a ?? AU;
  return {
    kind: 'worlds-day-night',
    address: `site:world:${b.id}`,
    seed: b.seed ?? sys.spec.seed,
    worldMake: make,
    massKg: b.mass,
    radiusM: b.radius,
    warmthK: Math.max(15, b.warmth),
    pressurePa: b.air,
    rotationDayS: Math.max(600, Math.abs(b.day)),
    ageGyr: sys.spec.age,
    starTemperatureK: sun?.temperature ?? SUN_K,
    starRadiusM: sun?.radius ?? SUN_M,
    starDistanceM: distM,
    starAgeGyr: sys.spec.age,
    tidalHeatWm2: b.tide,
  };
}

function airRecordFromSite(s: FieldSite): PhysicalLightRecord | null {
  const b = s.body(), planet = s.planet();
  if (!b || !planet) return null;
  const grav = (6.6743e-11 * b.mass) / (b.radius * b.radius);
  return {
    kind: 'air-windows',
    address: `site:air:${b.id}`,
    areaM2: 1.0,
    surfacePressurePa: b.air,
    observerAltitudeM: s.point.altitudeM ?? 0,
    gravityMS2: grav,
    temperatureK: Math.max(30, b.warmth),
    gases: planet.gases,
    wetSurface: b.make === 'sea',
  };
}

export const lightFields: readonly Field[] = [
  universeEntry('physics', 'firstLightMicrowave', 'First-light microwave sky power', 'W/m²', s => watts({ kind: 'first-light', address: 'site:cmb', areaM2: 1 }, s.time, bandOf('microwave')), [], log),
  ...TWELVE_BANDS.map(band => galaxyEntry('physics', `power.${band.id}`, `Galaxy power (${band.label})`, 'W', s => watts(galaxyRecordFromSite(s), s.time, band), ['galaxy.stars', 'galaxy.rate'], log)),
  starEntry('physics', 'coronaSoftXray', 'Stellar soft X-ray power', 'W', s => watts(starRecordFromSite(s), s.time, bandOf('soft-xray')), [], log),
  planetEntry('physics', 'daysideVisible', 'World dayside visible power', 'W', s => watts(worldRecordFromSite(s), s.time, bandOf('visible'), 'dayside'), [], log),
  planetEntry('physics', 'nightsideMidIr', 'World nightside mid-infrared power', 'W', s => watts(worldRecordFromSite(s), s.time, bandOf('mid-ir'), 'nightside'), [], log),
  planetEntry('physics', 'auroraRadio', 'World magnetospheric radio power', 'W', s => watts(worldRecordFromSite(s), s.time, bandOf('radio'), 'beamed'), [], log),
  groundEntry('physics', 'windowVisible', 'Air lets through, visible', 'share', s => share(airRecordFromSite(s), bandOf('visible')), [], unit),
  groundEntry('physics', 'windowSoftXray', 'Air lets through, soft X-ray', 'share', s => share(airRecordFromSite(s), bandOf('soft-xray')), [], unit),
];
