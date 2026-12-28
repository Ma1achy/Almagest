import { failed, succeeded, type Result } from '../../core/result';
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

export { bad, need, getF32, putF32, getF64, putF64, getBig, putBig, getText, putText };
