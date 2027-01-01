import { failed, succeeded, type Result } from '../../core/result';
import { decodeLawDecimal, encodeLawDecimal, encodeLawValue, MAX_LAW_DECIMALS } from '../law-steps';
import type { Reading, BitReader, BitWriter } from '../picture/bits';

function* bad(message: string): Reading<never> { return yield { kind: 'invalid', message }; }
function* need(ok: boolean, why: string): Reading<void> { if (!ok) return yield* bad(why); }
const float = new DataView(new ArrayBuffer(8));
const putF32 = (w: BitWriter, v: number) => { float.setFloat32(0, v); w.put(float.getUint32(0), 32); };
const putF64 = (w: BitWriter, v: number) => { float.setFloat64(0, v); w.put(float.getBigUint64(0), 64); };
function* getF32(r: BitReader): Reading<number> { float.setUint32(0, yield* r.get(32)); return float.getFloat32(0); }
function* getF64(r: BitReader): Reading<number> { float.setBigUint64(0, yield* r.big(64)); return float.getFloat64(0); }
const putBig = (w: BitWriter, v: bigint, size: number) => { const n = v ? v.toString(2).length : 0; w.put(n, size).put(v, n); };
function* getBig(r: BitReader, size: number, most: number): Reading<bigint> {
  const n = yield* r.get(size);
  yield* need(n <= most, 'A number is too long');
  const v = yield* r.big(n);
  yield* need(!n || v >> BigInt(n - 1) === 1n, 'A number is not in its shortest form');
  return v;
}
export interface NameFault { kind: 'name'; message: string; name: string }
function putText(w: BitWriter, s: string): Result<void, NameFault> {
  if (s.length > 31 || !/^[ -~]*$/.test(s)) return failed({ kind: 'name', message: 'A name is too long for a picture', name: s });
  w.put(s.length, 5);
  for (const c of s) w.put(c.charCodeAt(0), 7);
  return succeeded(undefined);
}
function* getText(r: BitReader): Reading<string> {
  let text = '';
  for (let n = yield* r.get(5); n; n--) text += String.fromCharCode(yield* r.get(7));
  yield* need(/^[ -~]*$/.test(text), 'Not a name');
  return text;
}

function putLawValue(w: BitWriter, value: number): Result<void, { kind: 'place'; message: string }> {
  const encoded = encodeLawValue(value);
  if (!encoded.ok) return failed({ kind: 'place', message: encoded.error.message });
  if (encoded.value.kind === 'decimal') {
    w.put(1, 1).put(encoded.value.negative ? 1 : 0, 1).put(encoded.value.decimals, 4);
    putBig(w, BigInt(encoded.value.digits), 6);
  } else {
    w.put(0, 1);
    putF64(w, encoded.value.value);
  }
  return succeeded(undefined);
}

function* getLawValue(r: BitReader): Reading<number> {
  if (!(yield* r.flag())) {
    const value = yield* getF64(r);
    yield* need(Number.isFinite(value), 'Not a number');
    return Object.is(value, -0) ? 0 : value;
  }
  const negative = yield* r.flag();
  const decimals = yield* r.get(4);
  const digits = Number(yield* getBig(r, 6, 53));
  yield* need(decimals <= MAX_LAW_DECIMALS && Number.isSafeInteger(digits), 'Not a number');
  const value = decodeLawDecimal({ negative, decimals, digits });
  yield* need(value !== null, 'Not a number');
  return value!;
}

const MAX_SHORT_DECIMALS = 7;
const MAX_SHORT_DIGITS = 16383;

function putPositiveLawValue(w: BitWriter, value: number): Result<void, { kind: 'place'; message: string }> {
  if (!Number.isFinite(value) || value <= 0) return failed({ kind: 'place', message: 'Not a positive number' });
  const decimal = encodeLawDecimal(value);
  if (decimal && !decimal.negative && decimal.decimals <= MAX_SHORT_DECIMALS && decimal.digits > 0 && decimal.digits <= MAX_SHORT_DIGITS) {
    w.put(1, 1).put(decimal.decimals, 3).put(decimal.digits, 14);
    return succeeded(undefined);
  }
  w.put(0, 1);
  return putLawValue(w, value);
}

function* getPositiveLawValue(r: BitReader): Reading<number> {
  if (yield* r.flag()) {
    const decimals = yield* r.get(3), digits = yield* r.get(14);
    const value = decodeLawDecimal({ negative: false, decimals, digits });
    yield* need(value !== null && value > 0, 'Not a positive number');
    return value!;
  }
  const value = yield* getLawValue(r);
  yield* need(value > 0, 'Not a positive number');
  return value;
}

export {
  bad, need, getF32, putF32, getF64, putF64, getBig, putBig, getText, putText,
  putLawValue, getLawValue, putPositiveLawValue, getPositiveLawValue,
};
