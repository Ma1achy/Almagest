import { asin, atan2 } from '../../core/math/det';
import { wayBase } from '../../makers/built/ways/record';
import { attempt, failed, succeeded, type Result } from '../../core/result';
import { placeKey, placeParts, type PlaceKey } from '../../universe/address/place-key';
import { read, written, type Moment } from '../../universe/time/clock';
import { tileWay } from '../worlds/turning';

export interface Spot { readonly latRad: number; readonly lonRad: number }
export interface Stop {
  readonly address: PlaceKey;
  readonly spot?: Spot;
}
export interface TripOrder {
  readonly from: Stop;
  readonly via?: readonly Stop[];
  readonly to: Stop;
  readonly pad?: Spot;
  readonly pushMps2: number;
  readonly departMoment: Moment;
}
export type OrderFault = { readonly kind: 'usage'; readonly say: string };
const use = (say: string): Result<never, OrderFault> => failed({ kind: 'usage', say });

const RAD = Math.PI / 180;
export const shipPushMps2 = () => wayBase('ship').parts.space.pushMps2;

export function spotOf(text: string): Result<Spot, OrderFault> {
  const [lat, lon, more] = text.split(',').map(Number);
  if (more !== undefined || !(Math.abs(lat!) <= 90) || !(Math.abs(lon!) <= 180)) return use('Give a ground spot as latitude,longitude in degrees');
  return succeeded({ latRad: lat! * RAD, lonRad: lon! * RAD });
}
export const spotText = ({ latRad, lonRad }: Spot) => `${latRad / RAD},${lonRad / RAD}`;

export function stopOf(text: string): Result<Stop, OrderFault> {
  const [address = '', at, more] = text.split('@');
  const parts = placeParts(address);
  if (more !== undefined || !parts.ok) return use('Give a place key, with @latitude,longitude for a spot on the ground');
  const { ground, ...place } = parts.value;
  if (at === undefined && ground) {
    const [x, y, z] = tileWay(ground);
    return succeeded({ address: placeKey(place), spot: { latRad: asin(z), lonRad: atan2(y, x) } });
  }
  if (at === undefined) return succeeded({ address });
  const spot = spotOf(at);
  return spot.ok ? succeeded({ address, spot: spot.value }) : spot;
}
export const stopText = ({ address, spot }: Stop) => spot ? `${address}@${spotText(spot)}` : address;

export function stopsOf(texts: readonly string[]): Result<readonly Stop[], OrderFault> {
  const stops: Stop[] = [];
  for (const text of texts) {
    const stop = stopOf(text);
    if (!stop.ok) return stop;
    stops.push(stop.value);
  }
  return succeeded(stops);
}

export const saved = ({ from, via, to, pad, pushMps2, departMoment }: TripOrder): string =>
  JSON.stringify({ version: 1, from: stopText(from), ...via?.length && { via: via.map(stopText) }, to: stopText(to), ...pad && { pad: spotText(pad) }, pushMps2, depart: written(departMoment) });

export function restored(text: string): Result<TripOrder, OrderFault> {
  const parsed = attempt(() => JSON.parse(text) as Record<string, unknown> | null, cause => ({ kind: 'usage', say: 'A saved route is JSON: ' + String(cause) } as const));
  if (!parsed.ok) return parsed;
  const record = parsed.value ?? {};
  if (record.version !== 1) return use('This saved route is from another version');
  const from = stopOf(String(record.from)), to = stopOf(String(record.to)), depart = read(String(record.depart));
  const pad = record.pad === undefined ? undefined : spotOf(String(record.pad));
  const via = stopsOf(Array.isArray(record.via) ? record.via.map(String) : []);
  if (!from.ok) return from;
  if (!to.ok) return to;
  if (pad && !pad.ok) return pad;
  if (!via.ok) return via;
  const pushMps2 = Number(record.pushMps2);
  if (!depart.ok || !(pushMps2 > 0 && Number.isFinite(pushMps2))) return use('A saved route keeps a departure and a positive push');
  return succeeded({ from: from.value, ...via.value.length && { via: via.value }, to: to.value, ...pad && { pad: pad.value }, pushMps2, departMoment: depart.value });
}
