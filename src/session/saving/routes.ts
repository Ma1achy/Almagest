import { failed, succeeded, unhandled, type Result } from '../../core/result';
import type { AddressedJourney, JourneyOrder } from '../../journey/ship/gives';
import { shipPushMps2, spotOf, spotText, type Spot, type TripOrder } from '../../journey/trip/order';
import { addressKey, compactAddress, soundAddress, type ChangeAddress } from '../../names/change/address';
import type { ChangeRecord, ChangeValue } from '../../names/change/record';
import type { UniverseChanges } from '../../names/change/updates';
import type { Answer, AnswerFault, Take } from '../../universe/address/faces';
import { placeParts, type PlaceKey } from '../../universe/address/place-key';
import { read, written, type Moment } from '../../universe/time/clock';
import { isValidItemId, MAX_SAVED_NAME, parseSavingField, validateSavingField } from './schema';

export type RouteMode = 'coast' | 'burn' | 'warp';

export interface SavedRoute {
  readonly id: string;
  readonly name?: string;
  readonly from: ChangeAddress;
  readonly fromSpot?: Spot;
  readonly to: PlaceKey;
  readonly toSpot?: Spot;
  readonly pad?: Spot;
  readonly mode: RouteMode;
  readonly departMoment: Moment;
  readonly pushMps2?: number;
  readonly durationS?: number;
  readonly land?: boolean;
  readonly eyeHeightM?: number;
}

export type NewSavedRoute = Omit<SavedRoute, 'id'> & { readonly id?: string };

const routeKey = (id: string, part: string) => `@saving.route.${id}.${part}`;

export function encodeRoute(route: SavedRoute): Result<Readonly<Record<string, ChangeValue>>, AnswerFault> {
  if (!isValidItemId(route.id)) return failed({ kind: 'outside-law', law: '@saving.route', says: 'Give a route id of 1 to 16 letters, digits, hyphens or underscores' });
  if (!soundAddress(route.from)) return failed({ kind: 'outside-law', law: '@saving.route', says: 'Give a valid departure address' });
  if (!placeParts(route.to).ok) return failed({ kind: 'outside-law', law: '@saving.route', says: 'Give a valid destination place key' });
  const entries: Record<string, ChangeValue> = {
    [routeKey(route.id, 'mode')]: route.mode,
    [routeKey(route.id, 'to')]: route.to,
    [routeKey(route.id, 'depart')]: written(route.departMoment),
  };
  if (route.name !== undefined) {
    const trimmed = route.name.trim().slice(0, MAX_SAVED_NAME);
    if (!trimmed) return failed({ kind: 'outside-law', law: '@saving.route', says: 'Give a non-empty route name' });
    entries[routeKey(route.id, 'name')] = trimmed;
  }
  if (route.mode === 'burn' && !(route.pushMps2 !== undefined && Number.isFinite(route.pushMps2) && route.pushMps2 > 0)) {
    return failed({ kind: 'outside-law', law: '@saving.route', says: 'A burn route requires a positive pushMps2 in m/s²' });
  }
  if (route.mode === 'warp' && !(route.durationS !== undefined && Number.isFinite(route.durationS) && route.durationS > 0)) {
    return failed({ kind: 'outside-law', law: '@saving.route', says: 'A warp route requires a positive durationS in seconds' });
  }
  if (route.pushMps2 !== undefined) entries[routeKey(route.id, 'pushMps2')] = route.pushMps2;
  if (route.durationS !== undefined) entries[routeKey(route.id, 'durationS')] = route.durationS;
  if (route.land !== undefined) entries[routeKey(route.id, 'land')] = route.land;
  if (route.eyeHeightM !== undefined) entries[routeKey(route.id, 'eyeHeightM')] = route.eyeHeightM;
  if (route.fromSpot) entries[routeKey(route.id, 'fromSpot')] = spotText(route.fromSpot);
  if (route.toSpot) entries[routeKey(route.id, 'toSpot')] = spotText(route.toSpot);
  if (route.pad) entries[routeKey(route.id, 'pad')] = spotText(route.pad);
  return succeeded(entries);
}

export function saveRoute(store: UniverseChanges, input: NewSavedRoute): Result<SavedRoute, AnswerFault> {
  const id = input.id ?? `r${store.allocateThingId().slice(1)}`;
  const route: SavedRoute = {
    ...input,
    id,
    from: compactAddress(input.from),
    ...(input.name !== undefined ? { name: input.name.trim().slice(0, MAX_SAVED_NAME) } : {}),
  };
  const encoded = encodeRoute(route);
  if (!encoded.ok) return encoded;
  const now = String(store.clock());
  for (const [field, value] of Object.entries(encoded.value)) {
    const valid = validateSavingField({ op: 'set', address: route.from, field, value, since: now, order: 0 });
    if (!valid.ok) return valid;
  }
  const prefix = `@saving.route.${id}.`;
  const existing = store.atAddress(addressKey(route.from)).records.filter(record => record.field.startsWith(prefix));
  store.transaction(() => {
    for (const old of existing) if (!Object.hasOwn(encoded.value, old.field)) store.unset(route.from, old.field);
    for (const [field, value] of Object.entries(encoded.value)) store.set(route.from, field, value);
  });
  return succeeded(route);
}

export function removeRoute(store: UniverseChanges, from: ChangeAddress, id: string): boolean {
  const prefix = `@saving.route.${id}.`;
  const matching = store.atAddress(addressKey(from)).records.filter(record => record.field.startsWith(prefix));
  if (!matching.length) return false;
  store.transaction(() => {
    for (const record of matching) store.unset(from, record.field);
  });
  return true;
}

function readSpotField(raw: ChangeValue | undefined, law: string): Result<Spot | undefined, AnswerFault> {
  if (raw === undefined) return succeeded(undefined);
  if (typeof raw !== 'string') return failed({ kind: 'outside-law', law, says: 'Give a spot as latitude,longitude in degrees' });
  const parsed = spotOf(raw);
  return parsed.ok ? succeeded(parsed.value) : failed({ kind: 'outside-law', law, says: parsed.error.say });
}

export function routesFromRecords(records: readonly ChangeRecord[], moment?: Moment): Result<readonly SavedRoute[], AnswerFault> {
  const grouped = new Map<string, { id: string; from: ChangeAddress; parts: Record<string, ChangeValue>; maxSince: Moment }>();
  for (const record of records) {
    if (record.op !== 'set' || !record.field.startsWith('@saving.route.')) continue;
    const valid = validateSavingField(record);
    if (!valid.ok) return valid;
    const parsed = parseSavingField(record.field);
    if (!parsed || parsed.kind !== 'route' || !parsed.id) continue;
    const slot = `${addressKey(record.address)}\x1f${parsed.id}`;
    const since = BigInt(record.since);
    let group = grouped.get(slot);
    if (!group) grouped.set(slot, group = { id: parsed.id, from: compactAddress(record.address), parts: {}, maxSince: since });
    if (since > group.maxSince) group.maxSince = since;
    group.parts[parsed.part] = record.value!;
  }
  const out: SavedRoute[] = [];
  for (const [, { id, from, parts, maxSince }] of [...grouped].sort(([a], [b]) => a < b ? -1 : 1)) {
    if (moment !== undefined && maxSince > moment) continue;
    const mode = parts.mode as RouteMode | undefined;
    const to = parts.to;
    const departRaw = parts.depart;
    if (!mode || typeof to !== 'string' || typeof departRaw !== 'string') {
      return failed({ kind: 'outside-law', law: `@saving.route.${id}`, says: 'Saved route is missing mode, destination or departure' });
    }
    const depart = read(departRaw);
    if (!depart.ok) return failed({ kind: 'outside-law', law: `@saving.route.${id}.depart`, says: depart.error.message });
    const fromSpot = readSpotField(parts.fromSpot, `@saving.route.${id}.fromSpot`);
    if (!fromSpot.ok) return fromSpot;
    const toSpot = readSpotField(parts.toSpot, `@saving.route.${id}.toSpot`);
    if (!toSpot.ok) return toSpot;
    const pad = readSpotField(parts.pad, `@saving.route.${id}.pad`);
    if (!pad.ok) return pad;
    const route: SavedRoute = {
      id,
      from,
      to,
      mode,
      departMoment: depart.value,
      ...(typeof parts.name === 'string' ? { name: parts.name } : {}),
      ...(typeof parts.pushMps2 === 'number' ? { pushMps2: parts.pushMps2 } : {}),
      ...(typeof parts.durationS === 'number' ? { durationS: parts.durationS } : {}),
      ...(typeof parts.land === 'boolean' ? { land: parts.land } : {}),
      ...(typeof parts.eyeHeightM === 'number' ? { eyeHeightM: parts.eyeHeightM } : {}),
      ...(fromSpot.value ? { fromSpot: fromSpot.value } : {}),
      ...(toSpot.value ? { toSpot: toSpot.value } : {}),
      ...(pad.value ? { pad: pad.value } : {}),
    };
    const checked = encodeRoute(route);
    if (!checked.ok) return checked;
    out.push(route);
  }
  return succeeded(out);
}

export function routesInStore(store: UniverseChanges, address?: string, moment?: Moment): Result<readonly SavedRoute[], AnswerFault> {
  const records = address !== undefined ? store.atAddress(address).records : store.visible().changes;
  return routesFromRecords(records, moment);
}

export async function routesInFace(take: Take, address: string, moment: Moment): Promise<Answer<readonly SavedRoute[]>> {
  const changes = await take('changes');
  if (!changes.ok) return changes;
  const answer = await changes.value.of({ address, moment });
  if (!answer.ok) return answer;
  return routesFromRecords(answer.value.records, moment);
}

export function journeyOrderOf(route: SavedRoute): JourneyOrder {
  switch (route.mode) {
    case 'coast': return { to: route.to, mode: 'coast', ...route.land !== undefined && { land: route.land }, ...route.eyeHeightM !== undefined && { eyeHeightM: route.eyeHeightM } };
    case 'burn': return { to: route.to, mode: 'burn', accelerationMps2: route.pushMps2! };
    case 'warp': return { to: route.to, mode: 'warp', durationS: route.durationS! };
    default: return unhandled(route.mode);
  }
}

export function tripOrderOf(route: SavedRoute): TripOrder {
  return {
    from: { address: addressKey(route.from), ...route.fromSpot && { spot: route.fromSpot } },
    to: { address: route.to, ...route.toSpot && { spot: route.toSpot } },
    ...route.pad && { pad: route.pad },
    pushMps2: route.pushMps2 ?? shipPushMps2(),
    departMoment: route.departMoment,
  };
}

export async function planSavedRoute(take: Take, route: SavedRoute): Promise<Answer<AddressedJourney>> {
  const journeys = await take('journeys');
  if (!journeys.ok) return journeys;
  const opened = await journeys.value.of({ address: addressKey(route.from), moment: route.departMoment });
  if (!opened.ok) return opened;
  return opened.value.plan(journeyOrderOf(route));
}
