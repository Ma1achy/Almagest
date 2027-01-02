import { across, unit } from '../../../../../core/math/vec';
import { skyPicture } from '../../../../../engine/render/volume/air/picture';
import { failed, succeeded, type Result } from '../../../../../core/result';
import { atPlace } from '../../../../../engine/run/fields/addressed';
import { surfaceFault } from '../../../../../engine/simulate/matter/surface/fault';
import type { AnswerFault, Take } from '../../../../../universe/address/faces';
import { placeParts } from '../../../../../universe/address/place-key';
import { steps, validMoment, written, type Moment } from '../../../../../universe/time/clock';

export interface AirVerbAsk {
  readonly args: readonly string[];
  readonly flags: Readonly<Record<string, string>>;
  readonly moment: Moment;
  readonly take: Take;
  readonly live?: { turn(): Promise<void> };
}

export type AirVerbFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };

export interface AirDoctorAsk {
  readonly address: string | null;
  readonly moment: Moment;
}

export interface AirDoctorLine {
  readonly of: string;
  readonly state: 'healthy' | 'late' | 'fails';
  readonly says: string;
  readonly next?: string;
}

function dirFromLatLon(args: readonly string[]): Result<readonly [number, number, number], AirVerbFault> {
  const [lat, lon] = args.map(Number), rad = Math.PI / 180;
  if (args.length !== 2 || !(Math.abs(lat!) <= 90) || !Number.isFinite(lon!))
    return failed({ kind: 'usage', say: 'Give latitude and longitude in degrees' });
  return succeeded([Math.cos(lat! * rad) * Math.cos(lon! * rad), Math.cos(lat! * rad) * Math.sin(lon! * rad), Math.sin(lat! * rad)]);
}

export async function airAsked(ask: AirVerbAsk): Promise<Result<object, AirVerbFault>> {
  const { args: [address = '', ...coords], flags, take } = ask;
  const place = placeParts(address);
  if (!place.ok || !place.value.body) return failed({ kind: 'usage', say: 'Give the full address of a world.' });
  const dir = dirFromLatLon(coords);
  if (!dir.ok) return dir;
  const heightM = Number(flags.height ?? 0), cellM = Number(flags.distance);
  if (!(heightM >= 0 && cellM > 0 && Number.isFinite(cellM + heightM)))
    return failed({ kind: 'usage', say: 'Give a positive --distance and nonnegative --height in metres.' });
  if (flags.at !== undefined && !Number.isFinite(Number(flags.at))) return failed({ kind: 'usage', say: 'Give a date in seconds.' });
  const moment = flags.at === undefined ? ask.moment : steps(Number(flags.at));
  if (!validMoment(String(moment))) return failed({ kind: 'usage', say: 'Give a date on the universe clock.' });
  const ray = (flags.ray ?? '0,0,1').split(',').map(v => v.trim() ? Number(v) : NaN);
  const paths = Number(flags.paths ?? 0);
  if (ray.length !== 3 || !ray.every(Number.isFinite) || !Math.hypot(...ray) || !Number.isInteger(paths) || paths < 0)
    return failed({ kind: 'usage', say: 'Give --ray east,north,up and a nonnegative whole number of --paths.' });
  const frame = flags.frame?.split(',').map(Number);
  if (frame && (frame.length !== 3 || !frame.every(x => Number.isFinite(x) && x > 0)
    || !Number.isSafeInteger(frame[0]) || !Number.isSafeInteger(frame[1]) || paths))
    return failed({ kind: 'usage', say: 'Give --frame width,height,focalLength in pixels without --paths.' });
  const air = await atPlace(take, 'air', { address, moment });
  if (!air.ok) return air;
  const column = air.value.at({ direction: [...dir.value], heightM, cellM });
  if (!column.ok) return column;
  const { why, pressurePa, temperatureK, radiusM, scaleM, topM, hazeOpticalDepth, dustOpticalDepth } = column.value;
  const facts = { pressurePa, temperatureK, radiusM, scaleM, topM, hazeOpticalDepth, dustOpticalDepth }, view = column.value.open();
  if (!view.ok) return view;
  const { rays, lamps, bandsUm, sky, cells, surface, emission } = view.value;
  const result = { address, momentTicks: written(moment), ...facts, heightM, cellM, eastNorthUp: ray, lamps, bandsUm, sky, cells, surface, emission,
    ...flags.why !== undefined && { why: [...why, 'Scattering uses ' + lamps.length + ' resolved light sources and the local cloud and fog cells.'] } };
  if (frame) {
    const forward = unit([ray[0]!, ray[1]!, ray[2]!]);
    const camera = { width: frame[0]!, height: frame[1]!, focalPx: frame[2]!, forward, right: across(forward) };
    const image = await skyPicture(view.value, camera, ask.live && (() => ask.live!.turn()));
    return image.ok ? succeeded({ ...result, camera, linearRgbCdM2: [...image.value] }) : image;
  }
  const pixelRad = Math.atan2(cellM, radiusM + heightM);
  const sample = rays(Float32Array.from(ray), pixelRad, paths);
  if (!sample.ok) return sample;
  const { radianceWm2SrUm, transmission, tracedWm2SrUm } = sample.value;
  return succeeded({ ...result, pixelRad, radianceWm2SrUm: [...radianceWm2SrUm], ...transmission && { transmission: [...transmission] },
    ...tracedWm2SrUm && { paths, tracedWm2SrUm: [...tracedWm2SrUm] } });
}

export async function checkAir({ address, moment }: AirDoctorAsk, take?: Take): Promise<AirDoctorLine> {
  const of = 'Air and sky';
  if (!address || !take) return { of, state: 'late', says: 'Choose a world to check its air.' };
  const air = await atPlace(take, 'air', { address, moment });
  const result = air.ok ? air.value.at({ direction: [1, 0, 0], cellM: 100 }) : air;
  if (!result.ok) return { of, state: ['not-loaded', 'circle', 'outside-law'].includes(result.error.kind) ? 'fails' : 'late',
    says: surfaceFault(result.error), next: 'air-ray ' + address + ' 0 0 --distance 100 --why' };
  const { pressurePa, temperatureK, scaleM } = result.value;
  if (pressurePa === 0 && Number.isFinite(temperatureK) && temperatureK > 0)
    return { of, state: 'healthy', says: 'No atmosphere at zero latitude and longitude (0 Pa).' };
  if (![pressurePa, temperatureK, scaleM].every(n => Number.isFinite(n) && n > 0))
    return { of, state: 'fails', says: 'Check pressure, temperature and gravity at the equator.' };
  return { of, state: 'healthy', says: 'Air scale height at zero latitude and longitude is ' + scaleM + ' m.' };
}
