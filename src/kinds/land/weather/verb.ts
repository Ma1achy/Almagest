import { dirAsked } from '../../../core/math/geometry/direction';
import { failed, succeeded, type Result } from '../../../core/result';
import { atPlace } from '../../../engine/run/fields/addressed';
import { surfaceFault } from '../../../engine/simulate/matter/surface/fault';
import type { ParticleSpot, Strike } from '../../../makers/shared/particles/gives';
import type { Answer, AnswerFault, PlaceAsked, Take } from '../../../universe/address/faces';
import { holds, placeKey, placeParts } from '../../../universe/address/place-key';
import { gravity, type Body } from '../../../universe/systems/record';
import { steps, validMoment, written, type Moment } from '../../../universe/time/clock';
import { daylight } from './columns/daylight';
import { cloudAt, overSurface } from './probe';

type WeatherVerbFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };
interface WeatherVerbAsk {
  readonly args: readonly string[];
  readonly flags: Readonly<Record<string, string>>;
  readonly moment: Moment;
  readonly address: string | null;
  readonly bodies?: readonly Body[];
  readonly take: Take;
}
interface WeatherDoctorAsk {
  readonly address: string | null;
  readonly moment: Moment;
}
interface WeatherDoctorLine {
  readonly of: string;
  readonly state: 'healthy' | 'late' | 'fails';
  readonly says: string;
  readonly next?: string;
}

const missing = (what: string): Answer<never> => failed({ kind: 'part-not-in-yet', what });

async function grain(take: Take, asked: PlaceAsked, point: ParticleSpot, strike?: Strike) {
  const particles = await atPlace(take, 'particles', asked);
  if (!particles.ok) return particles;
  if (!particles.value.at) return missing('particle readings');
  const contact = await atPlace(take, 'contact', asked);
  if (strike && !contact.ok) return contact;
  const found = particles.value.at({ ...point, contact }, point.cellM, strike);
  if (!found.ok) return found;
  const { sources, ...facts } = found.value;
  return succeeded({ ...facts, sources: sources.map(s => ({
    address: s.address, design: s.designId, ratePerS: s.peakRatePerS * s.activeRateShare, originM: s.originM, anchor: s.anchor,
  })) });
}

const told = <T>(reading: Answer<T>) => reading.ok ? reading.value : { fault: reading.error, says: surfaceFault(reading.error) };

export async function columnAsked(ask: WeatherVerbAsk): Promise<Result<object, WeatherVerbFault>> {
  const { args: [address = '', ...coords], flags, take } = ask;
  const parts = placeParts(address);
  if (!parts.ok || !parts.value.body) return failed({ kind: 'usage', say: 'Give the full address of a world.' });
  const direction = dirAsked(coords);
  if (!direction.ok) return direction;
  const cellM = Number(flags.distance), heightM = Number(flags.height ?? 0);
  if (!(cellM > 0 && heightM >= 0 && Number.isFinite(heightM + cellM))) return failed({ kind: 'usage', say: 'Give --distance in metres and a nonnegative --height above the surface.' });
  if (flags.at !== undefined && !Number.isFinite(Number(flags.at))) return failed({ kind: 'usage', say: 'Give a date in seconds.' });
  const moment = flags.at === undefined ? ask.moment : steps(Number(flags.at));
  if (!validMoment(String(moment))) return failed({ kind: 'usage', say: 'Give a date on the universe clock.' });
  const asked = { address, moment };
  let strike: Strike | undefined;
  if (flags.strike !== undefined) {
    const path = flags.strike.split(',').map(x => x.trim() ? Number(x) : NaN);
    if (path.length !== 8 || !path.every(Number.isFinite) || path[6]! < 0 || path[7]! <= 0)
      return failed({ kind: 'usage', say: 'Give --strike X,Y,Z,DX,DY,DZ,radius,duration in metres and seconds.' });
    strike = { fromM: [path[0]!, path[1]!, path[2]!], wayM: [path[3]!, path[4]!, path[5]!], radiusM: path[6]!, durationS: path[7]!, moment };
  }
  const { galaxy, star, body } = parts.value;
  const visited = ask.address && holds(placeKey({ galaxy, star }), ask.address) ? ask.bodies?.find(b => b.id === body) : undefined;
  const crust = await atPlace(take, 'crust', asked);
  const recipe = crust.ok ? crust.value.surface : undefined;
  const point = { direction: [...direction.value] as [number, number, number], heightM, cellM,
    radiusM: visited?.radius ?? recipe?.radiusM, gravityMS2: visited ? gravity(visited) : recipe?.land.gravity };
  const air = await atPlace(take, 'weather', asked);
  const location = { address, momentTicks: written(moment), heightM, cellM };
  if (!air.ok) {
    const dust = await grain(take, asked, point, strike);
    if (!dust.ok) return dust;
    return succeeded({ ...location, weather: told(air), particles: dust.value });
  }
  const reading = air.value.at(point, 'sustained', 'lightning');
  if (!reading.ok) return reading;
  const { sky, reasons, wind, strokes } = reading.value;
  const active = strokes?.map(({ moment, ...stroke }) => ({ ...stroke, momentTicks: written(moment) }));
  point.radiusM = reading.value.radiusM;
  const giant = reading.value.giant;
  const water = await atPlace(take, 'waters', asked);
  const spot = giant ? succeeded(point) : water.ok ? overSurface(water.value, point) : water;
  const clouds = await atPlace(take, 'clouds', asked);
  const volume = !spot.ok ? spot : !clouds.ok ? clouds : cloudAt(clouds.value, spot.value, giant);
  const light = clouds.ok ? daylight(clouds.value, point) : clouds;
  const why = [...reasons];
  if (light.ok) why.push('Optical depth ' + light.value.opticalDepth + ' through ' + cellM + ' m. Direct and diffuse light include cloud shadows.');
  if (flags.why !== undefined && light.ok) {
    if (light.value.fogDepthM !== undefined && light.value.fogDepthM !== sky.fog.depthM)
      why.push(`Fog depth changes from ${sky.fog.depthM} m to ${light.value.fogDepthM} m over the local ground.`);
    why.push(`Light used ${light.value.samples} medium samples. First scattering and diffuse returns are given in nanomaggies per steradian.`);
    const { cloudForms } = await import('../../../makers/land/weather/sky/forms');
    for (const { baseM, topM, widthM, flow, cause } of cloudForms(reading.value)) {
      if (heightM < baseM || heightM > topM) continue;
      why.push(`${cause} spans ${baseM}–${topM} m. Cells ${widthM} m wide rise at ${flow.riseMS} m/s. Wind changes by ${flow.shearEastMS} m/s east and ${flow.shearNorthMS} m/s north.`);
    }
    if (clouds.ok && clouds.value.volume && point.radiusM) {
      const spanM = Math.max(cellM * 16, 4000);
      const rM = point.radiusM + heightM;
      const cM: [number, number, number] = [point.direction[0] * rM, point.direction[1] * rM, point.direction[2] * rM];
      const box = {
        leastM: [cM[0] - spanM, cM[1] - spanM, cM[2] - spanM] as [number, number, number],
        mostM: [cM[0] + spanM, cM[1] + spanM, cM[2] + spanM] as [number, number, number],
        radiusM: point.radiusM, giant,
      };
      const { visibleBands } = await import('../../../engine/render/matter/surface/answers');
      const vol = clouds.value.volume(box, cM, visibleBands, cellM);
      if (vol.ok && vol.value) {
        const hdr = vol.value.extras?.[0];
        const nClusters = Math.round(hdr?.[13] ?? 0);
        const nSheets = Math.round(hdr?.[15] ?? 0);
        const nPuffs = vol.value.extras?.[2] ? Math.floor(vol.value.extras[2].length / 8) : 0;
        const g = vol.value.lightGrid;
        why.push(`Volume march bound holds ${nClusters} puff clusters (${nPuffs} puffs), ${nSheets} sheets/roofs, ${vol.value.lamps.length} lamps, light grid ${g ? `${g.nx}×${g.ny}×${g.nz}` : 'none'}.`);
      }
    }
  }
  const particles = spot.ok ? await grain(take, asked, spot.value, strike) : spot;
  return succeeded({ ...location, ...flags.why !== undefined && { why }, windMS: wind.velocityMS,
    fog: sky.fog, dust: sky.dust, sheets: sky.sheets, heaps: sky.heaps, storm: sky.storm, precipitation: sky.precipitation,
    lightning: { flashRatePerKm2H: sky.storm.flashRatePerKm2H, active,
      events: told(missing('spectral power of dated lightning strokes')) },
    light: told(light), cloud: told(volume), particles: told(particles) });
}

export async function checkColumn({ address, moment }: WeatherDoctorAsk, take?: Take): Promise<WeatherDoctorLine> {
  const of = 'Clouds and particles';
  const place = address && placeParts(address);
  if (!address || !place || !place.ok || !place.value.body || !take) return { of, state: 'late', says: 'Select a world to check its atmosphere.' };
  for (const name of ['clouds', 'particles', 'contact', 'light'] as const) {
    const answer = await atPlace(take, name, { address, moment });
    if (!answer.ok) return { of, state: answer.error.kind === 'circle' || answer.error.kind === 'not-loaded' ? 'fails' : 'late',
      says: surfaceFault(answer.error), next: 'cloud-column ' + address + ' 0 0 --distance 100 --why' };
    if ('column' in answer.value) {
      const beam = daylight(answer.value, { direction: [1, 0, 0], cellM: 100 });
      if (!beam.ok) return { of, state: 'late', says: surfaceFault(beam.error) };
      if (!(beam.value.transmission >= 0 && beam.value.transmission <= beam.value.totalTransmission && beam.value.totalTransmission <= 1))
        return { of, state: 'fails', says: 'Keep the direct beam within the total transmitted light.' };
    }
  }
  return { of, state: 'healthy', says: 'Cloud transmission, light, particles and contact checked.' };
}
