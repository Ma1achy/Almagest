import { atOnce } from '../../makers/galaxy/slices';

/**
 * What a galaxy is, in one short word: the same for two galaxies whose data are the same, however often they were copied on
 * their way from the worker. It is made from all that the galaxy holds, not from a list of settings, so none can be forgotten.
 */
const f64 = new Float64Array(1), halves = new Uint32Array(f64.buffer);
/** The names of fields come again for every record of a long list: each is read once. */
const names = new Map<string, number>();
const nameWord = (s: string): number => {
  let w = names.get(s);
  if (w === undefined) { w = 0x811c9dc5; for (let i = 0; i < s.length; i++) w = Math.imul(w ^ s.charCodeAt(i), 0x01000193); names.set(s, w = w ^ s.length << 24); }
  return w;
};
/** Entries of a long list between two pauses. */
const A_STEP = 400;

/** Two 32-bit sums over plain data: numbers by their bits, texts, lists, and records by the names of their fields. */
export const contentKey = (...values: readonly unknown[]): string => atOnce(contentKeySteps(...values));
/** The same with pauses, for work beside the picture: between the fields of a galaxy and within its long lists. */
export function* contentKeySteps(...values: readonly unknown[]): Generator<void, string> {
  let a = 0x811c9dc5, b = 0x9e3779b9;
  const word = (w: number) => { a = Math.imul(a ^ w, 0x01000193); a ^= a >>> 15; b = Math.imul(b + w | 0, 0x85ebca6b); b ^= b >>> 13; };
  const text = (s: string) => { word(s.length); for (let i = 0; i < s.length; i++) word(s.charCodeAt(i)); };
  const on = new Set<object>();
  const walk = (v: unknown): void => {
    if (typeof v === 'number') { f64[0] = v; word(1); word(halves[0]!); word(halves[1]!); return; }
    if (typeof v === 'string') { word(2); text(v); return; }
    if (typeof v === 'boolean') { word(v ? 3 : 4); return; }
    if (v === null) { word(5); return; }
    if (typeof v !== 'object') { word(6); return; }
    if (ArrayBuffer.isView(v)) {
      const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength), whole = bytes.length >> 2;
      word(7); word(bytes.length);
      const words = v.byteOffset % 4 ? new Uint32Array(bytes.slice(0, 4 * whole).buffer) : new Uint32Array(v.buffer, v.byteOffset, whole);
      for (let i = 0; i < whole; i++) word(words[i]!);
      for (let i = 4 * whole; i < bytes.length; i++) word(bytes[i]!);
      return;
    }
    // A record within itself is told by its place on the way down.
    if (on.has(v)) { word(8); word([...on].indexOf(v)); return; }
    on.add(v);
    if (Array.isArray(v)) { word(9); word(v.length); for (const x of v) walk(x); }
    else if (v instanceof Map || v instanceof Set) { word(10); word(v.size); for (const x of v) walk(x); }
    else {
      word(11);
      // Fields that are not there and fields without a value are the same to whoever reads them; methods do not travel.
      for (const k of Object.keys(v).sort()) { const x = (v as Record<string, unknown>)[k]; if (x !== undefined && typeof x !== 'function') { word(nameWord(k)); walk(x); } }
    }
    on.delete(v);
  };
  // Pauses only near the top, where they are few: a step within every record would cost more than the records.
  const slowly = function* (v: unknown, deep: number): Generator<void, void> {
    if (deep < 3 && typeof v === 'object' && v !== null && !ArrayBuffer.isView(v) && !on.has(v) && !(v instanceof Map || v instanceof Set)) {
      on.add(v);
      if (Array.isArray(v)) { word(9); word(v.length); for (let i = 0; i < v.length; i++) { if (i % A_STEP === A_STEP - 1) yield; walk(v[i]); } }
      else { word(11); for (const k of Object.keys(v).sort()) { const x = (v as Record<string, unknown>)[k]; if (x !== undefined && typeof x !== 'function') { word(nameWord(k)); yield; yield* slowly(x, deep + 1); } } }
      on.delete(v);
    } else walk(v);
  };
  for (const v of values) yield* slowly(v, 0);
  return (a >>> 0).toString(36) + '.' + (b >>> 0).toString(36);
}
