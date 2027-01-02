import { attempt, failed, succeeded, type Result } from '../../core/result';
import { spotOf } from '../../journey/trip/order';
import { RECIPE_VERSION, type Loan, type Tint } from '../../makers/shared/records/form';
import { addressScope } from '../../names/change/address';
import { LONGEST_FIELD, LONGEST_WORDS, registeredField, soundChange, type ChangeRecord, type ChangeValue } from '../../names/change/record';
import type { AnswerFault } from '../../universe/address/faces';
import { placeParts } from '../../universe/address/place-key';
import { validMoment } from '../../universe/time/clock';
import { readSight } from '../../universe/time/sight';

export type SavingKind = 'sight' | 'route' | 'design';

export const SIGHT_FIELD = '@saving.sight';

export interface ParsedSavingField {
  readonly kind: SavingKind;
  readonly id?: string;
  readonly part: string;
  readonly index?: number;
}

interface PartRule {
  readonly unit: string;
  readonly says: string;
  check(value: ChangeValue): boolean;
}

const ITEM_ID = /^[A-Za-z0-9_-]{1,16}$/;
const LIST_INDEX = /^(?:0|[1-9]\d{0,3})$/;
const ROUTE_MODES = new Set(['coast', 'burn', 'warp']);
export const MAX_SAVED_NAME = 40;

const isTintValue = (value: unknown): value is Tint =>
  Array.isArray(value) && value.length === 3 && value.every(entry => typeof entry === 'number' && Number.isFinite(entry));

const isSpotValue = (value: ChangeValue): boolean => typeof value === 'string' && spotOf(value).ok;
const isNameValue = (value: ChangeValue): boolean => typeof value === 'string' && value.trim().length > 0 && value.length <= MAX_SAVED_NAME;
const isPositiveNumber = (value: ChangeValue): boolean => typeof value === 'number' && Number.isFinite(value) && value > 0;

export function parseLoanEntry(raw: ChangeValue): Result<Loan, AnswerFault> {
  const bad = failed({ kind: 'outside-law', law: '@saving.design.loan', says: 'Give a JSON triple [slot, from, fromSlot]' } as const);
  if (typeof raw !== 'string' || raw.length > LONGEST_WORDS) return bad;
  const read = attempt((): unknown => JSON.parse(raw), () => bad.error);
  if (!read.ok || !Array.isArray(read.value) || read.value.length !== 3) return bad;
  const [slot, from, fromSlot] = read.value as unknown[];
  if (typeof slot !== 'string' || !slot || typeof from !== 'string' || !from || typeof fromSlot !== 'string' || !fromSlot) return bad;
  return succeeded({ slot, from, fromSlot });
}

export function parseNumberEntry(raw: ChangeValue): Result<readonly [string, number | Tint], AnswerFault> {
  const bad = failed({ kind: 'outside-law', law: '@saving.design.num', says: 'Give a JSON pair [handle, number or tint]' } as const);
  if (typeof raw !== 'string' || raw.length > LONGEST_WORDS) return bad;
  const read = attempt((): unknown => JSON.parse(raw), () => bad.error);
  if (!read.ok || !Array.isArray(read.value) || read.value.length !== 2) return bad;
  const [handle, value] = read.value as unknown[];
  if (typeof handle !== 'string' || !handle) return bad;
  if (typeof value === 'number' && Number.isFinite(value)) return succeeded([handle, value] as const);
  return isTintValue(value) ? succeeded([handle, value] as const) : bad;
}

export function parseChoiceEntry(raw: ChangeValue): Result<readonly [string, string], AnswerFault> {
  const bad = failed({ kind: 'outside-law', law: '@saving.design.choice', says: 'Give a JSON pair [handle, option]' } as const);
  if (typeof raw !== 'string' || raw.length > LONGEST_WORDS) return bad;
  const read = attempt((): unknown => JSON.parse(raw), () => bad.error);
  if (!read.ok || !Array.isArray(read.value) || read.value.length !== 2) return bad;
  const [handle, option] = read.value as unknown[];
  if (typeof handle !== 'string' || !handle || typeof option !== 'string') return bad;
  return succeeded([handle, option] as const);
}

const SIGHT_RULE: PartRule = {
  unit: 'everywhere, light-running or light-stopped@ticks@cellMpc@offsetPc',
  says: 'Choose everywhere, light-running or light-stopped@ticks@cellMpc@offsetPc',
  check: value => typeof value === 'string' && value.length <= LONGEST_WORDS && readSight(value).ok,
};

const ROUTE_PARTS: Readonly<Record<string, PartRule>> = {
  mode: { unit: 'coast, burn or warp', says: 'Choose coast, burn or warp', check: value => typeof value === 'string' && ROUTE_MODES.has(value) },
  to: { unit: 'place key', says: 'Give a valid destination place key', check: value => typeof value === 'string' && value.length <= LONGEST_WORDS && placeParts(value).ok },
  depart: { unit: 'ticks', says: 'Give a valid departure clock tick', check: value => typeof value === 'string' && validMoment(value) },
  name: { unit: 'text', says: 'Give a route name up to 40 characters', check: isNameValue },
  pushMps2: { unit: 'm/s²', says: 'Give a positive proper acceleration in m/s²', check: isPositiveNumber },
  durationS: { unit: 's', says: 'Give a positive warp duration in seconds', check: isPositiveNumber },
  land: { unit: 'boolean', says: 'Use true or false for landing', check: value => typeof value === 'boolean' },
  eyeHeightM: { unit: 'm', says: 'Give a non-negative eye height in metres', check: value => typeof value === 'number' && Number.isFinite(value) && value >= 0 },
  fromSpot: { unit: 'deg', says: 'Give departure latitude,longitude in degrees', check: isSpotValue },
  toSpot: { unit: 'deg', says: 'Give arrival latitude,longitude in degrees', check: isSpotValue },
  pad: { unit: 'deg', says: 'Give launch pad latitude,longitude in degrees', check: isSpotValue },
};

const DESIGN_PARTS: Readonly<Record<string, PartRule>> = {
  v: { unit: 'version', says: `Use design recipe version ${RECIPE_VERSION}`, check: value => value === RECIPE_VERSION },
  base: { unit: 'design id', says: 'Give a base design identifier', check: value => typeof value === 'string' && value.trim().length > 0 && value.length <= LONGEST_FIELD },
  name: { unit: 'text', says: 'Give a variant name up to 40 characters', check: isNameValue },
  blendWith: { unit: 'design id', says: 'Give a design identifier to blend with', check: value => typeof value === 'string' && value.trim().length > 0 && value.length <= LONGEST_FIELD },
  blendShare: { unit: 'share', says: 'Use a blend share from 0 to 1', check: value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1 },
};

const DESIGN_LIST_PARTS: Readonly<Record<string, PartRule>> = {
  loan: { unit: 'slot loan', says: 'Give a JSON triple [slot, from, fromSlot]', check: value => parseLoanEntry(value).ok },
  num: { unit: 'handle number or tint', says: 'Give a JSON pair [handle, number or tint]', check: value => parseNumberEntry(value).ok },
  choice: { unit: 'handle choice', says: 'Give a JSON pair [handle, option]', check: value => parseChoiceEntry(value).ok },
};

export function isValidItemId(id: string): boolean {
  return ITEM_ID.test(id);
}

export function parseSavingField(field: string): ParsedSavingField | null {
  if (!field.startsWith('@saving.') || field.length > LONGEST_FIELD || !registeredField(field)) return null;
  const parts = field.slice('@saving.'.length).split('.');
  const [group, second, third, fourth, extra] = parts;
  if (extra !== undefined) return null;
  if (group === 'sight' && second === undefined) {
    return { kind: 'sight', part: 'sight' };
  }
  if (group === 'route' && second && ITEM_ID.test(second) && third && fourth === undefined && Object.hasOwn(ROUTE_PARTS, third)) {
    return { kind: 'route', id: second, part: third };
  }
  if (group === 'design' && second && ITEM_ID.test(second) && third) {
    if (fourth === undefined && Object.hasOwn(DESIGN_PARTS, third)) return { kind: 'design', id: second, part: third };
    if (fourth !== undefined && LIST_INDEX.test(fourth) && Object.hasOwn(DESIGN_LIST_PARTS, third)) {
      return { kind: 'design', id: second, part: third, index: Number(fourth) };
    }
  }
  return null;
}

export function validateSavingField(record: ChangeRecord): Result<void, AnswerFault> {
  const { field: key, value, address } = record;
  const parsed = parseSavingField(key);
  if (!parsed) return failed({ kind: 'part-not-in-yet', what: `change field ${key}` });
  if (!soundChange(record) || value === undefined) return failed({ kind: 'outside-law', law: key, says: 'Give a valid place and value' });
  if (parsed.kind === 'sight' && addressScope(address) !== 'galaxy') {
    return failed({ kind: 'outside-law', law: key, says: 'Choose a place of this kind: galaxy' });
  }
  const rule = parsed.kind === 'sight'
    ? SIGHT_RULE
    : parsed.kind === 'route'
      ? ROUTE_PARTS[parsed.part]
      : parsed.index === undefined ? DESIGN_PARTS[parsed.part] : DESIGN_LIST_PARTS[parsed.part];
  if (!rule || !rule.check(value)) return failed({ kind: 'outside-law', law: key, says: rule?.says ?? 'Give a valid saved value' });
  return succeeded(undefined);
}

const FIELD_SEP = '\x1f';

export function savingGroupKey(addressKeyText: string, field: string): string | null {
  const parsed = parseSavingField(field);
  if (!parsed) return null;
  const suffix = parsed.kind === 'sight' ? SIGHT_FIELD : `@saving.${parsed.kind}.${parsed.id}`;
  return `${addressKeyText}${FIELD_SEP}${suffix}`;
}
