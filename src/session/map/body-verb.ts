import { failed, succeeded, type Result } from '../../core/result';
import { addressed } from '../../names';
import { placeOf, toward } from '../../kinds/land/planet/maps/projection';
import type { WorldMap } from '../../kinds/land/planet/maps/record';
import { bodyFields, mapOfField } from '../../search/field/map';
import { placeParts } from '../../universe/address/place-key';
import { tileSpot } from '../../universe/address/tile-spot';
import type { VerbAsk, VerbFault } from '../plug/contract';
import { plateHistorySoon } from '../deep-field/globe';
import { bodyMaps } from './body';
import { mapSheet } from './sheet';

const use = (say: string): Result<never, VerbFault> => failed({ kind: 'usage', say });

export async function bodyMapVerb(ask: VerbAsk, list: boolean): Promise<Result<unknown, VerbFault>> {
  const { args, flags, moment, take, room } = ask;
  const name = list ? undefined : args[0];
  const raw = args[list ? 0 : 1] ?? ask.address;
  if (!raw) return use('Give a body address, or visit a body first');
  const address = addressed(raw);
  if (!address.ok) return address;
  const asked = { address: address.value, moment };
  const depthBar = flags['depth-bar'] === undefined ? undefined : Number(flags['depth-bar']);
  if (depthBar !== undefined && !(Number.isFinite(depthBar) && depthBar > 0)) return use('Give a positive depth in bar');
  const agoGyr = Number(flags.ago ?? 0);
  if (!(Number.isFinite(agoGyr) && agoGyr >= 0)) return use('Give --ago in billions of years, zero or more');
  const found = await bodyMaps(take, asked, depthBar);
  if (!found.ok) return found;
  const { body, maps, missing, coast } = found.value;
  const star = body?.kind === 'star';
  if (list) return succeeded({ address: address.value, moment, maps: [...maps.map(map => ({
    id: map.id, name: map.name, group: map.group, unit: map.unit, scale: map.scale, agesMyr: map.history?.agesMyr,
    overlays: { arrows: !!map.way, lines: !!map.courses, edges: map.edges?.names, marks: map.spots?.names },
  })), ...body ? bodyFields(star).map(({ id, name, unit, state, source }) => ({ id, name, unit, state, ...state === 'not in yet' && { source } })) : []], missing });
  if (!room) return use('Open a map reader before saving a picture');
  const picked = maps.find(map => map.id === name || map.name.toLowerCase() === name?.toLowerCase());
  const selected = picked ? succeeded(picked) : body ? await mapOfField(name ?? '', asked, ask, take, star)
    : failed({ kind: 'nothing-there', address: asked.address, what: name ?? 'map name' } as const);
  if (!selected.ok) return selected;
  const map = selected.value;
  if (map.annulus && flags.over) return use('Choose a globe map to lay an overlay on it');
  const over = flags.over && maps.find(data => data.id === flags.over && (data.way || data.courses));
  if (flags.over && !over) return failed({ kind: 'nothing-there', address: address.value, what: flags.over + ' overlay' } as const);
  let before: WorldMap | undefined;
  if (agoGyr > 0) {
    const agoMyr = agoGyr * 1000, history = map.history;
    if (!history || agoMyr > (history.agesMyr.at(-1) ?? 0)) return failed({ kind: 'part-not-in-yet', what: `${map.name} at ${agoGyr} billion years ago` } as const);
    const past = await plateHistorySoon(history.crust);
    if (!past.ok) return past;
    const land = map.landAt;
    before = { ...map, name: `${Number(agoMyr.toPrecision(6))} million years ago`, read: d => history.read(d, agoMyr),
      landAt: land && (d => land(d, agoMyr)), way: undefined, edges: undefined, spots: undefined, says: undefined };
  }
  const parts = placeParts(address.value);
  const spot = body && parts.ok && parts.value.ground && !map.annulus ? tileSpot(parts.value.ground, body.radius) : undefined;
  if (spot && !spot.ok) return spot;
  const rawSpot = flags.spot?.split(',').map(Number);
  if (rawSpot && (rawSpot.length !== 2 || !rawSpot.every(Number.isFinite) || Math.abs(rawSpot[0]!) > 90 || Math.abs(rawSpot[1]!) > 180)) {
    return use('Give --spot LAT,LON in degrees');
  }
  if (rawSpot && map.annulus) return use('Choose a globe map for latitude and longitude');
  const at = rawSpot ? toward(rawSpot[0]!, rawSpot[1]!) : spot?.value.direction;
  const coords = at && placeOf(at);
  const value = at ? map.read(at) : undefined;
  const reading = at && map.says?.(at);
  const pin = coords && { latitudeDeg: coords.lat, longitudeDeg: coords.lon,
    label: `${coords.lat.toFixed(3)}°, ${coords.lon.toFixed(3)}° · ${reading ?? (Number.isFinite(value) ? `${Number(value!.toPrecision(4))} ${map.unit}` : 'Field absent at this point')}` };
  const drawn = await mapSheet(room, map, { title: `${found.value.name} · ${map.name}`, coast: map.annulus ? undefined : coast, overlay: over || undefined, pin, before });
  if (!drawn.ok) return drawn;
  return succeeded({ address: address.value, moment, field: map.id, unit: map.unit, agoGyr, scale: map.scale, pin, ...drawn.value });
}
