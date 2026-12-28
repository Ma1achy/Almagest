import { broken } from '../../../../core/result';
import { base64Of } from '../../../../ui/picture/png.dev';

const byteHex = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'));
const word = new DataView(new ArrayBuffer(8));
export function floatBits(value: number) {
  word.setFloat64(0, value);
  let hex = '';
  for (let i = 0; i < word.byteLength; i++) hex += byteHex[word.getUint8(i)];
  return hex;
}

export function requireValue(value: unknown, message = 'The expected value was missing'): asserts value {
  if (!value) broken(message);
}

export function equal(actual: unknown, expected: unknown) {
  if (!Object.is(actual, expected)) broken('Expected ' + String(expected) + ', got ' + String(actual));
}

function bits(value: unknown) {
  return JSON.stringify(value, (_, v) => {
    if (typeof v === 'number') return { float64: floatBits(v) };
    if (typeof v === 'bigint') return { bigint: v.toString() };
    if (v === undefined) return { undefined: true };
    if (v instanceof ArrayBuffer) return { buffer: base64Of(new Uint8Array(v)) };
    if (ArrayBuffer.isView(v)) {
      return { type: v.constructor.name, bytes: base64Of(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) };
    }
    if (v && typeof v === 'object' && !Array.isArray(v)) equal(Object.getPrototypeOf(v), Object.prototype);
    return v;
  });
}

export function deepEqual(actual: unknown, expected: unknown) {
  if (Object.is(actual, expected)) return;
  if (!actual || !expected || typeof actual !== 'object' || typeof expected !== 'object') broken('Reopened values differ');
  equal(Object.getPrototypeOf(actual), Object.getPrototypeOf(expected));
  if (ArrayBuffer.isView(actual) || actual instanceof ArrayBuffer) {
    if (bits(actual) !== bits(expected)) broken('Reopened bytes differ');
    return;
  }
  const keys = Object.keys(actual);
  equal(keys.length, Object.keys(expected).length);
  if (Array.isArray(actual)) equal(actual.length, (expected as unknown[]).length);
  for (const key of keys) {
    requireValue(Object.hasOwn(expected, key), 'Missing ' + key);
    deepEqual(Reflect.get(actual, key), Reflect.get(expected, key));
  }
}

export function matching<T extends object>(label: string, first: T, second: T, keep: (key: string, encoded: string) => void) {
  deepEqual(Object.keys(first), Object.keys(second));
  for (const key of Object.keys(first) as (keyof T & string)[]) {
    const expected = bits(first[key]);
    requireValue(expected === bits(second[key]), label + ' differs in ' + key);
    keep(key, expected);
  }
}
