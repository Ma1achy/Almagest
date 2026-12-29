import { failed, succeeded, type Result } from '../../../core/result';
import { dirAsked } from '../../../search/place-asked';
import { placeParts } from '../../../universe/address/place-key';
import { steps, written } from '../../../universe/time/clock';
import type { VerbAsk, VerbFault } from '../../plug/contract';

const TRACK_SAMPLES = 25;

export async function stormAsked({ args: [address = '', latitude, longitude, id], flags, moment, take }: VerbAsk): Promise<Result<object, VerbFault>> {
  const place = placeParts(address);
  if (!place.ok || !place.value.star || !place.value.body) return failed({ kind: 'usage', say: 'Give the full address of a world' });
  if (latitude === undefined || longitude === undefined) return failed({ kind: 'usage', say: 'Give latitude and longitude in degrees' });
  const direction = dirAsked([latitude, longitude]);
  if (!direction.ok) return direction;
  const cellM = Number(flags.distance ?? 250), heightM = Number(flags.height ?? 10);
  if (!(cellM > 0 && Number.isFinite(cellM))) return failed({ kind: 'usage', say: 'Give a positive cell size in metres' });
  const atSeconds = flags.at === undefined ? undefined : Number(flags.at);
  if (atSeconds !== undefined && !Number.isFinite(atSeconds)) return failed({ kind: 'usage', say: 'Give the date on the engine clock in seconds' });
  const date = atSeconds === undefined ? moment : steps(atSeconds);
  const face = await take('weather');
  if (!face.ok) return face;
  const opened = await face.value.of({ address, moment: date });
  if (!opened.ok) return opened;
  const air = opened.value;
  if (!air.track || !air.storms) return failed({ kind: 'part-not-in-yet', what: 'storm tracks for this atmosphere' });
  const reading = air.at({ direction: [...direction.value], heightM, cellM }, 'sustained');
  if (!reading.ok) return reading;
  const storm = id === undefined ? reading.value.nearestStorm : air.storms.find(storm => storm.id === id);
  if (!storm) return failed({ kind: 'nothing-there', address, what: id ? 'this storm at this date' : 'a storm near this place' });
  const track = air.track(storm, TRACK_SAMPLES);
  if (!track.ok) return track;
  const { wind, pressureAnomalyPa, sky } = reading.value;
  return succeeded({
    id: storm.id, name: storm.name, kind: storm.kind, momentTicks: written(date), windMS: wind.velocityMS, pressureAnomalyPa,
    precipitationMmH: sky.precipitation.groundRateMmH, precipitationKind: sky.precipitation.kind,
    track: track.value.map(({ moment, ...point }) => ({ ...point, momentTicks: written(moment) })),
  });
}
