import { attempt, failed, succeeded, type Result } from '../../../../core/result';
import { noteFault } from '../../../../core/workers/spawn';

export type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type StorageFault = { kind: 'read' | 'write' | 'remove'; key: string; cause: unknown };

function record<T>(key: string, kind: StorageFault['kind'], call: () => T): Result<T, StorageFault> {
  const result = attempt(call, cause => ({ kind, key, cause }));
  if (!result.ok) noteFault('Could not ' + kind + ' graphics recovery settings', key + ' ' + String(result.error.cause));
  return result;
}

export function readRecord<T>(store: Store | null, key: string, valid: (value: unknown) => value is T): Result<T | null, StorageFault | { kind: 'damaged'; key: string }> {
  if (!store) return succeeded(null);
  const text = record(key, 'read', () => store.getItem(key));
  if (!text.ok) return text;
  if (text.value === null) return succeeded(null);
  const data = attempt(() => JSON.parse(text.value!) as unknown, cause => ({ kind: 'json', cause } as const));
  if (data.ok && valid(data.value)) return succeeded(data.value);
  noteFault('The saved graphics recovery settings are damaged', key + (data.ok ? '' : ' ' + String(data.error.cause)));
  return failed({ kind: 'damaged', key });
}

export function read<T>(store: Store | null, key: string, valid: (value: unknown) => value is T): T | null {
  const record = readRecord(store, key, valid);
  return record.ok ? record.value : null;
}

export function write(store: Store | null, key: string, value: unknown) {
  return !!store && record(key, 'write', () => store.setItem(key, JSON.stringify(value))).ok;
}

export function keepHash(store: Store, key: string, hash: string) {
  return record(key, 'write', () => store.setItem(key, hash)).ok;
}

export function takeHash(store: Store, key: string) {
  const text = record(key, 'read', () => store.getItem(key));
  if (!text.ok || text.value === null) return null;
  return record(key, 'remove', () => store.removeItem(key)).ok ? text.value : null;
}
