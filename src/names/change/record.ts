import { addressKey, cloneAddress, compactAddress, soundAddress, type ChangeAddress } from './address';
import type { GroundTileDiff } from '../place/ground-tile';
import { validMoment } from '../../universe/time/clock';

export type ChangeOp = 'set' | 'add' | 'remove';
export type ChangeValue = number | string | boolean;

export interface Stamp {
  since: string;
  order: number;
}

export interface ChangeRecord extends Stamp {
  op: ChangeOp;
  address: ChangeAddress;
  field: string;
  value?: ChangeValue;
}
export type ChangeItem = ChangeRecord | GroundTileDiff;
export const isTile = (x: ChangeItem): x is GroundTileDiff => 'deltas' in x;

export interface UnplacedChange {
  change: ChangeRecord;
  why: string;
}

export function changeTargetKey(address: ChangeAddress, field: string): string {
  return `${addressKey(address)}\x1f${field}`;
}

export function sameValue(a: ChangeValue | undefined, b: ChangeValue | undefined): boolean {
  if (a === b) return true;
  return typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= 1e-12 * Math.max(Math.abs(a), Math.abs(b));
}

export function cloneChange(c: ChangeRecord): ChangeRecord {
  return { op: c.op, address: cloneAddress(c.address), field: c.field, since: c.since, order: c.order, ...(c.value !== undefined ? { value: c.value } : {}) };
}

export function compactChange(c: ChangeRecord): ChangeRecord {
  return { op: c.op, address: compactAddress(c.address), field: c.field, since: c.since, order: c.order, ...(c.value !== undefined ? { value: c.value } : {}) };
}

export const soundStamp = (x: Partial<Stamp>): boolean => validMoment(x.since) && Number.isSafeInteger(x.order) && x.order! >= 0;

export const LONGEST_FIELD = 64, LONGEST_WORDS = 120;
export const registeredField = (key: string): boolean => /^@[a-z][a-z-]*\.[A-Za-z][A-Za-z0-9_.-]*$/.test(key);

export function soundChange(x: unknown): x is ChangeRecord {
  if (!x || typeof x !== 'object') return false;
  const c = x as Partial<ChangeRecord>;
  if (c.op !== 'set' && c.op !== 'add' && c.op !== 'remove') return false;
  if (!soundStamp(c)) return false;
  if (!soundAddress(c.address)) return false;
  if (typeof c.field !== 'string' || c.field.length > LONGEST_FIELD || c.field === '__proto__') return false;
  if (c.field.startsWith('@') && (!registeredField(c.field) || c.op !== 'set' || c.value === undefined)) return false;
  if (c.op === 'set' && !c.field) return false;
  if (c.value !== undefined && typeof c.value !== 'string' && typeof c.value !== 'boolean'
    && !(typeof c.value === 'number' && Number.isFinite(c.value))) return false;
  return !(typeof c.value === 'string' && c.value.length > LONGEST_WORDS);
}
