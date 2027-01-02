import { attempt, failed, succeeded, type Result } from '../../core/result';
import { spotOf, type Spot } from '../../journey/trip/order';
import { RECIPE_VERSION, type Loan, type Recipe, type Tint } from '../../makers/shared/records/form';
import { addressKey, galaxyAddrKey, type ChangeAddress } from '../../names/change/address';
import { registeredField, type ChangeValue } from '../../names/change/record';
import type { UniverseChanges } from '../../names/change/updates';
import { HOME } from '../../universe/address/home';
import { placeKey, placeParts } from '../../universe/address/place-key';
import { catalogueAddress } from '../../universe/catalogue/address';
import type { StarSystem } from '../../universe/systems/record';
import { read as readMoment, written as writtenMoment } from '../../universe/time/clock';
import { readSight, writtenSight, type Sight } from '../../universe/time/sight';
import type { VerbFault } from '../plug/contract';
import { encodeDesign, saveDesign } from './designs';
import { STORE } from '../../core/math/geometry/cube';
import { directionAt } from '../inquiry/face/leaves';
import { applyGroundEdit, groundSampleAtDirection, groundTileStats, type GroundSampleEdit } from './ground-edit';
import { encodeRoute, saveRoute, type RouteMode } from './routes';
import { isValidItemId, SIGHT_FIELD, validateSavingField } from './schema';
import { encodeSight, saveSight } from './sight';
import type { SavingRequest } from './visit';

const use = (say: string): Result<never, VerbFault> => failed({ kind: 'usage', say });

function valueOf(raw: string): Result<ChangeValue, VerbFault> {
  if (raw === 'true' || raw === 'false') return succeeded(raw === 'true');
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(raw)) {
    const value = Number(raw);
    return Number.isFinite(value) ? succeeded(value) : use('Give a finite number');
  }
  if (!raw.startsWith('"')) return succeeded(raw);
  const read = attempt((): unknown => JSON.parse(raw), () => ({ kind: 'usage' as const, say: 'Quote the text as a JSON string' }));
  if (!read.ok) return read;
  return typeof read.value === 'string' ? succeeded(read.value) : use('Give a quoted string');
}

function galaxyKeyOf(explicit: string | undefined, current: string | null): Result<string, VerbFault> {
  if (explicit !== undefined) {
    const parts = placeParts(explicit);
    if (!parts.ok || !catalogueAddress(parts.value.galaxy).ok) return use('Give a valid catalogue galaxy place key for --address');
    return succeeded(parts.value.galaxy);
  }
  if (!current) return succeeded(placeKey({ galaxy: galaxyAddrKey(HOME) }));
  const parts = placeParts(current);
  return parts.ok && catalogueAddress(parts.value.galaxy).ok
    ? succeeded(parts.value.galaxy)
    : succeeded(placeKey({ galaxy: galaxyAddrKey(HOME) }));
}

function resolveChangeAddress(raw: string, store?: UniverseChanges, system?: StarSystem): Result<ChangeAddress, VerbFault> {
  const parts = placeParts(raw);
  if (!parts.ok) return use('Give a valid place key');
  const galaxy = catalogueAddress(parts.value.galaxy);
  if (!galaxy.ok) return use('Choose a catalogue galaxy address');
  if (!parts.value.star) return succeeded({ galaxy: galaxy.value });
  const existing = store?.entries().find(entry => {
    const s = (entry.tile ?? entry.record)?.address.star;
    return s?.in && parts.value.star!.every((v, idx) => v === s.in![idx]);
  });
  const star = existing
    ? (existing.tile ?? existing.record)!.address.star!
    : {
      seed: system?.spec.seed ?? 0,
      at: [0, 0, 0] as [number, number, number],
      light: 1,
      age: system?.spec.age ?? 4.6,
      metals: system?.spec.metals ?? 0,
      in: parts.value.star,
    };
  return succeeded({
    galaxy: galaxy.value,
    star,
    ...(parts.value.body !== undefined ? { body: parts.value.body } : {}),
    ...(parts.value.ground ? { ground: parts.value.ground } : {}),
    ...(parts.value.thing !== undefined ? { thing: parts.value.thing } : {}),
  });
}

function parseOptionalSpot(raw: string | undefined): Result<Spot | undefined, VerbFault> {
  if (raw === undefined) return succeeded(undefined);
  const parsed = spotOf(raw);
  return parsed.ok ? succeeded(parsed.value) : use(parsed.error.say);
}

function parseRecipeJson(raw: string, base: string): Result<Recipe, VerbFault> {
  const parsed = attempt((): unknown => JSON.parse(raw), () => ({ kind: 'usage' as const, say: 'Give --recipe as valid JSON' }));
  if (!parsed.ok) return parsed;
  if (!parsed.value || typeof parsed.value !== 'object' || Array.isArray(parsed.value)) return use('Give --recipe as a JSON object');
  const obj = parsed.value as Record<string, unknown>;
  let blended: Recipe['blended'];
  if (obj.blended !== undefined) {
    if (!obj.blended || typeof obj.blended !== 'object' || Array.isArray(obj.blended)) return use('Give blended as { with, share }');
    const b = obj.blended as Record<string, unknown>;
    if (typeof b.with !== 'string' || typeof b.share !== 'number' || !Number.isFinite(b.share)) return use('Give blended with design id and finite share');
    blended = { with: b.with, share: b.share };
  }
  const lent: Loan[] = [];
  if (obj.lent !== undefined) {
    if (!Array.isArray(obj.lent)) return use('Give lent as an array of { slot, from, fromSlot }');
    for (const item of obj.lent) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return use('Give each loan as { slot, from, fromSlot }');
      const l = item as Record<string, unknown>;
      if (typeof l.slot !== 'string' || typeof l.from !== 'string' || typeof l.fromSlot !== 'string') return use('Give each loan string slot, from and fromSlot');
      lent.push({ slot: l.slot, from: l.from, fromSlot: l.fromSlot });
    }
  }
  const numbers: Record<string, number | Tint> = {};
  if (obj.numbers !== undefined) {
    if (!obj.numbers || typeof obj.numbers !== 'object' || Array.isArray(obj.numbers)) return use('Give numbers as an object');
    for (const [k, v] of Object.entries(obj.numbers as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v)) numbers[k] = v;
      else if (Array.isArray(v) && v.length === 3 && v.every((n): n is number => typeof n === 'number' && Number.isFinite(n))) {
        numbers[k] = [v[0]!, v[1]!, v[2]!];
      } else return use(`Give a finite number or RGB triple for ${k}`);
    }
  }
  const choices: Record<string, string> = {};
  if (obj.choices !== undefined) {
    if (!obj.choices || typeof obj.choices !== 'object' || Array.isArray(obj.choices)) return use('Give choices as an object');
    for (const [k, v] of Object.entries(obj.choices as Record<string, unknown>)) {
      if (typeof v !== 'string') return use(`Give a string option for ${k}`);
      choices[k] = v;
    }
  }
  return succeeded({ v: RECIPE_VERSION, base, ...(blended ? { blended } : {}), lent, numbers, choices });
}

async function applySightCommand(ask: SavingRequest): Promise<Result<unknown, VerbFault>> {
  const mode = ask.args[1];
  if (!mode) return use('Use change sight everywhere|light-running|light-stopped');
  const galaxyKeyResult = galaxyKeyOf(ask.flags.address, ask.address);
  if (!galaxyKeyResult.ok) return galaxyKeyResult;
  const galaxyKey = galaxyKeyResult.value;
  let sight: Sight;
  if (mode === 'light-stopped') {
    const ticks = ask.flags.stopped ?? writtenMoment(ask.moment);
    const cell = ask.flags['stopped-cell'] ?? '0,0,0';
    const offset = ask.flags['stopped-offset'] ?? '0,0,0';
    const parsed = readSight(`light-stopped@${ticks}@${cell}@${offset}`);
    if (!parsed.ok) return use(parsed.error.message);
    sight = parsed.value;
  } else {
    const parsed = readSight(mode);
    if (!parsed.ok) return use(parsed.error.message);
    sight = parsed.value;
  }
  const encoded = encodeSight(sight);
  if (!encoded.ok) return encoded;
  if (ask.saving) {
    const galaxy = catalogueAddress(galaxyKey);
    if (!galaxy.ok) return use('Choose a catalogue galaxy address for sight');
    const saved = saveSight(ask.saving.changes, galaxy.value, sight);
    if (!saved.ok) return saved;
    ask.saving.moved();
    return succeeded({ address: galaxyKey, sight: writtenSight(saved.value) });
  }
  if (!ask.visit) return failed({ kind: 'part-not-in-yet', what: 'changing sight on this visit' });
  const written = await ask.visit.change(galaxyKey, SIGHT_FIELD, encoded.value);
  if (!written.ok) return written;
  return succeeded({ address: galaxyKey, sight: encoded.value });
}

async function applyRouteCommand(ask: SavingRequest): Promise<Result<unknown, VerbFault>> {
  const id = ask.args[1];
  const to = ask.flags.to ?? ask.args[2];
  if (!id || !isValidItemId(id) || !to) return use('Use change route ID --to PLACE [--mode coast|burn|warp --push MPS2 --duration S --depart TICKS --label NAME]');
  const mode = (ask.flags.mode ?? (ask.flags.push ? 'burn' : ask.flags.duration ? 'warp' : 'coast')) as RouteMode;
  if (mode !== 'coast' && mode !== 'burn' && mode !== 'warp') return use('Choose --mode coast, burn or warp');
  const depart = ask.flags.depart === undefined ? succeeded(ask.moment) : readMoment(ask.flags.depart);
  if (!depart.ok) return use(depart.error.message);
  const fromSpot = parseOptionalSpot(ask.flags['from-spot']);
  if (!fromSpot.ok) return fromSpot;
  const toSpot = parseOptionalSpot(ask.flags['to-spot']);
  if (!toSpot.ok) return toSpot;
  const pad = parseOptionalSpot(ask.flags.pad);
  if (!pad.ok) return pad;
  const pushMps2 = ask.flags.push === undefined ? undefined : Number(ask.flags.push);
  const durationS = ask.flags.duration === undefined ? undefined : Number(ask.flags.duration);
  const eyeHeightM = ask.flags['eye-height'] === undefined ? undefined : Number(ask.flags['eye-height']);
  const land = ask.flags.land !== undefined ? true : undefined;
  const fromKey = ask.flags.address ?? ask.address ?? placeKey({ galaxy: galaxyAddrKey(HOME) });
  const from = resolveChangeAddress(fromKey, ask.saving?.changes, ask.system);
  if (!from.ok) return from;
  const routeInput = {
    id,
    from: from.value,
    to,
    mode,
    departMoment: depart.value,
    ...(ask.flags.label ? { name: ask.flags.label } : {}),
    ...(pushMps2 !== undefined ? { pushMps2 } : {}),
    ...(durationS !== undefined ? { durationS } : {}),
    ...(eyeHeightM !== undefined ? { eyeHeightM } : {}),
    ...(land !== undefined ? { land } : {}),
    ...(fromSpot.value ? { fromSpot: fromSpot.value } : {}),
    ...(toSpot.value ? { toSpot: toSpot.value } : {}),
    ...(pad.value ? { pad: pad.value } : {}),
  };
  const encoded = encodeRoute(routeInput);
  if (!encoded.ok) return encoded;
  if (ask.saving) {
    const saved = saveRoute(ask.saving.changes, routeInput);
    if (!saved.ok) return saved;
    ask.saving.moved();
    return succeeded({ address: addressKey(saved.value.from), route: saved.value });
  }
  if (!ask.visit) return failed({ kind: 'part-not-in-yet', what: 'saving routes on this visit' });
  for (const [field, value] of Object.entries(encoded.value)) {
    const wrote = await ask.visit.change(fromKey, field, value);
    if (!wrote.ok) return wrote;
  }
  return succeeded({ address: fromKey, route: routeInput });
}

async function applyDesignCommand(ask: SavingRequest): Promise<Result<unknown, VerbFault>> {
  const id = ask.args[1];
  const base = ask.flags['design-base'] ?? ask.args[2];
  const name = ask.flags.label ?? ask.args[3];
  if (!id || !isValidItemId(id) || !base || !name) {
    return use('Use change design ID --design-base BASE --label NAME [--recipe JSON]');
  }
  const recipeResult = ask.flags.recipe
    ? parseRecipeJson(ask.flags.recipe, base)
    : succeeded<Recipe>({ v: RECIPE_VERSION, base, lent: [], numbers: {}, choices: {} });
  if (!recipeResult.ok) return recipeResult;
  const where = ask.flags.address ?? ask.address ?? placeKey({ galaxy: galaxyAddrKey(HOME) });
  const address = resolveChangeAddress(where, ask.saving?.changes, ask.system);
  if (!address.ok) return address;
  const designInput = { id, name, address: address.value, recipe: recipeResult.value };
  const encoded = encodeDesign(designInput);
  if (!encoded.ok) return encoded;
  if (ask.saving) {
    const saved = saveDesign(ask.saving.changes, designInput);
    if (!saved.ok) return saved;
    ask.saving.moved();
    return succeeded({ address: addressKey(saved.value.address), design: saved.value });
  }
  if (!ask.visit) return failed({ kind: 'part-not-in-yet', what: 'saving designs on this visit' });
  for (const [field, value] of Object.entries(encoded.value)) {
    const wrote = await ask.visit.change(where, field, value);
    if (!wrote.ok) return wrote;
  }
  return succeeded({ address: where, design: designInput });
}

// source: OURS, a hill some samples across with a round foot, so that it reads as a mountain and not as a spike
const HILL_SAMPLES = 8;

function hillAt(ask: SavingRequest): Result<unknown, VerbFault> {
  const [, , latitudeRaw, longitudeRaw, heightRaw] = ask.args;
  const [latitude, longitude, heightM] = [latitudeRaw, longitudeRaw, heightRaw].map(Number) as [number, number, number];
  if (!(Math.abs(latitude) <= 90) || !Number.isFinite(longitude) || !Number.isFinite(heightM) || !heightM) {
    return use('Use change ground at LAT LON HEIGHT_M [--level N --radius SAMPLES]');
  }
  if (!ask.saving) return failed({ kind: 'part-not-in-yet', what: 'ground tile editing on this visit' });
  const resolved = resolveChangeAddress(ask.flags.address ?? ask.address ?? '', ask.saving.changes, ask.system);
  const star = resolved.ok ? resolved.value.star : undefined, body = resolved.ok ? resolved.value.body : undefined;
  if (!resolved.ok || !star || !body) return use('Give a body address with --address or visit a body first');
  const level = Number(ask.flags.level ?? 8), radius = Number(ask.flags.radius ?? HILL_SAMPLES);
  if (!Number.isInteger(radius) || radius < 0 || radius > STORE) return use(`Give --radius as 0 to ${STORE} samples`);
  const middle = groundSampleAtDirection(directionAt(latitude, longitude), level);
  if (!middle.ok) return middle;
  const { ground, x, y } = middle.value, edits: GroundSampleEdit[] = [];
  for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
    const share = Math.hypot(dx, dy) / (radius + 1), at = { x: x + dx, y: y + dy };
    if (share < 1 && at.x >= 0 && at.y >= 0 && at.x < STORE && at.y < STORE) edits.push({ ...at, deltaM: heightM * (1 + Math.cos(Math.PI * share)) / 2 });
  }
  const scaleM = ask.flags['scale-m'] === undefined ? undefined : Number(ask.flags['scale-m']);
  const edited = applyGroundEdit(ask.saving.changes, { galaxy: resolved.value.galaxy, star, body, ground }, edits, scaleM === undefined ? undefined : { scaleM });
  if (!edited.ok) return edited;
  ask.saving.moved();
  return succeeded({ address: ask.flags.address ?? ask.address, latitudeDeg: latitude, longitudeDeg: longitude, heightM, ground, sample: { x, y }, samplesChanged: edits.length,
    tile: edited.value ? groundTileStats(edited.value) : null });
}

async function applyGroundCommand(ask: SavingRequest): Promise<Result<unknown, VerbFault>> {
  if (!ask.saving && ask.page) return ask.page('change');
  if (ask.args[1] === 'at') return hillAt(ask);
  const [, faceRaw, levelRaw, iRaw, jRaw, xRaw, yRaw, deltaRaw] = ask.args;
  const nums = [faceRaw, levelRaw, iRaw, jRaw, xRaw, yRaw, deltaRaw].map(Number);
  if (nums.some(n => !Number.isFinite(n))) {
    return use('Use change ground FACE LEVEL I J X Y DELTA_M [--address BODY --scale-m M]');
  }
  if (!ask.saving) return failed({ kind: 'part-not-in-yet', what: 'ground tile editing on this visit' });
  const [face, level, i, j, x, y, deltaM] = nums as [number, number, number, number, number, number, number];
  const target = ask.flags.address ?? ask.address ?? '';
  const resolved = resolveChangeAddress(target, ask.saving.changes, ask.system);
  if (!resolved.ok || !resolved.value.star || !resolved.value.body) {
    return use('Give a body address with --address or visit a body first');
  }
  const scaleM = ask.flags['scale-m'] === undefined ? undefined : Number(ask.flags['scale-m']);
  const edited = applyGroundEdit(
    ask.saving.changes,
    { galaxy: resolved.value.galaxy, star: resolved.value.star, body: resolved.value.body, ground: { face, level, i, j } },
    [{ x, y, deltaM }],
    scaleM !== undefined ? { scaleM } : undefined,
  );
  if (!edited.ok) return edited;
  ask.saving.moved();
  return succeeded({ address: target, ground: { face, level, i, j }, x, y, deltaM, tile: edited.value ? { scaleM: edited.value.scaleM } : null });
}

export async function changeHere(ask: SavingRequest): Promise<Result<unknown, VerbFault>> {
  const { args, flags, address, visit } = ask;
  const [field, ...words] = args;
  if (!field) return use('Give a registered field (@system.field), sight, route, design, ground, or body.field');
  if (field === 'sight') return applySightCommand(ask);
  if (field === 'route') return applyRouteCommand(ask);
  if (field === 'design') return applyDesignCommand(ask);
  if (field === 'ground') return applyGroundCommand(ask);
  if (field.startsWith('@')) {
    if (!registeredField(field) || !words.length) return use('Give a registered field and a value');
    const target = flags.address ?? address;
    if (!target) return use('Go to the place you want to change, or give --address');
    const value = valueOf(words.join(' '));
    if (!value.ok) return value;
    if (visit) {
      const changed = await visit.change(target, field, value.value);
      return changed.ok ? succeeded({ address: target, field, value: value.value }) : changed;
    }
    if (ask.saving?.change) {
      const changed = await ask.saving.change(target, field, value.value);
      return changed.ok ? succeeded({ address: target, field, value: value.value }) : changed;
    }
    if (ask.saving && field.startsWith('@saving.')) {
      const resolved = resolveChangeAddress(target, ask.saving.changes, ask.system);
      if (!resolved.ok) return resolved;
      const valid = validateSavingField({ op: 'set', address: resolved.value, field, value: value.value, since: String(ask.moment), order: 0 });
      if (!valid.ok) return valid;
      ask.saving.changes.set(resolved.value, field, value.value);
      ask.saving.moved();
      return succeeded({ address: target, field, value: value.value });
    }
    return failed({ kind: 'part-not-in-yet', what: 'changing registered fields on this visit' });
  }
  if (!words.length) return use('Give a field and a value');
  if (ask.saving?.editBody) return ask.saving.editBody(field, words.join(' '));
  if (ask.page) return ask.page('change');
  return failed({ kind: 'part-not-in-yet', what: 'editing body fields without a page visit' });
}
