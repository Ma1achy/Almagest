/** Reading steps of a making: what each held, what is wrong in it, and where two makings part first. */
import type { Step } from '../core/tape';

const isArray = (v: unknown): v is ArrayLike<number> => ArrayBuffer.isView(v) || Array.isArray(v) && v.length > 0 && v.every(x => typeof x === 'number');

/** Small enough to read: arrays by their reach, long lists by their first. */
export function summary(value: unknown, depth = 3): unknown {
  if (typeof value === 'bigint' || typeof value === 'number' && !Number.isFinite(value)) return String(value);
  if (value === null || typeof value !== 'object') return value;
  if (isArray(value) && value.length > 8) {
    let min = Infinity, max = -Infinity, nonFinite = 0;
    for (let i = 0; i < value.length; i++) {
      const v = value[i]!;
      if (!Number.isFinite(v)) nonFinite++;
      else { min = Math.min(min, v); max = Math.max(max, v); }
    }
    return { length: value.length, min, max, ...nonFinite && { nonFinite } };
  }
  if (depth <= 0) return Array.isArray(value) ? { length: value.length } : { keys: Object.keys(value).length };
  if (Array.isArray(value)) return value.length > 8 ? { length: value.length, first: value.slice(0, 4).map(v => summary(v, depth - 1)) } : value.map(v => summary(v, depth - 1));
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, summary(v, depth - 1)]));
}

/** The first place where two values differ, or null. */
export function parts(a: unknown, b: unknown, path = ''): { path: string; a: unknown; b: unknown } | null {
  if (Object.is(a, b)) return null;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return { path, a: summary(a, 1), b: summary(b, 1) };
  const x = a as Record<string, unknown>, y = b as Record<string, unknown>;
  for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) {
    const found = parts(x[k], y[k], path ? path + '.' + k : k);
    if (found) return found;
  }
  return null;
}

/** The first step at which two makings part, or null when they never do. Times are not compared. */
export function firstParting(a: readonly Step[], b: readonly Step[]) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i], y = b[i];
    if (!x || !y || x.name !== y.name) return { index: i, step: x?.name ?? y!.name, what: 'steps', path: 'name', a: x?.name ?? null, b: y?.name ?? null };
    for (const what of ['causes', 'draws', 'output'] as const) {
      const found = parts(x[what], y[what]);
      if (found) return { index: i, step: x.name, what, ...found };
    }
  }
  return null;
}

/** Numbers that are none. Chance from outside the seed shows when one thing is made twice. */
export function faultsOf(steps: readonly Step[]) {
  const faults: { step: string; fault: string }[] = [];
  const bad = (v: unknown, path: string): string | null => {
    if (typeof v === 'number') return Number.isNaN(v) ? path : null;
    if (v === null || typeof v !== 'object') return null;
    for (const k of Object.keys(v)) {
      const found = bad((v as Record<string, unknown>)[k], path ? path + '.' + k : k);
      if (found !== null) return found;
    }
    return null;
  };
  for (const s of steps) {
    const at = bad(s.output, '');
    if (at !== null) faults.push({ step: s.name, fault: 'not a number at ' + (at || 'the output') });
  }
  return faults;
}

/** Addresses read more than once within a step. Harmless where one use reads twice; a fault where two uses share one number. */
export const againOf = (steps: readonly Step[]) => steps.flatMap(s => Object.entries(s.draws).flatMap(([stream, d]) => d.again.map(address => ({ step: s.name, stream, address }))));
