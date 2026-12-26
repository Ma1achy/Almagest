import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

export function floatBits(value: number) {
  const bytes = Buffer.allocUnsafe(8);
  bytes.writeDoubleBE(value);
  return bytes.toString('hex');
}

function bits(value: unknown) {
  return JSON.stringify(value, (_, v) => {
    if (typeof v === 'number') return { float64: floatBits(v) };
    if (typeof v === 'bigint') return { bigint: v.toString() };
    if (v === undefined) return { undefined: true };
    if (v instanceof ArrayBuffer) return { buffer: Buffer.from(v).toString('base64') };
    if (ArrayBuffer.isView(v)) {
      return { type: v.constructor.name, bytes: Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString('base64') };
    }
    if (v && typeof v === 'object' && !Array.isArray(v)) assert.equal(Object.getPrototypeOf(v), Object.prototype);
    return v;
  });
}

export function compare<T extends object>(label: string, first: T, second: T) {
  assert.deepEqual(Object.keys(first), Object.keys(second));
  const hash = createHash('sha256');
  for (const key of Object.keys(first) as (keyof T & string)[]) {
    const expected = bits(first[key]);
    assert.ok(expected === bits(second[key]), label + ' differs in ' + key);
    hash.update(key).update(expected);
  }
  return hash.digest('hex');
}
