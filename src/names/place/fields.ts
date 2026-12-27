import { BadRecord, type BitReader, type BitWriter } from '../picture/bits';

const bad = (why: string): never => { throw new BadRecord(why); };
const need = (ok: boolean, why: string) => { if (!ok) bad(why); };
const float = new DataView(new ArrayBuffer(8));
const putF32 = (w: BitWriter, v: number) => { float.setFloat32(0, v); w.put(float.getUint32(0), 32); }, getF32 = (r: BitReader) => { float.setUint32(0, r.get(32)); return float.getFloat32(0); };
const putF64 = (w: BitWriter, v: number) => { float.setFloat64(0, v); w.put(float.getBigUint64(0), 64); }, getF64 = (r: BitReader) => { float.setBigUint64(0, r.big(64)); return float.getFloat64(0); };
const putBig = (w: BitWriter, v: bigint, size: number) => { const n = v ? v.toString(2).length : 0; w.put(n, size).put(v, n); };
const getBig = (r: BitReader, size: number, most: number) => { const n = r.get(size); need(n <= most, 'A number is too long'); const v = r.big(n); need(!n || v >> BigInt(n - 1) === 1n, 'A number is not in its shortest form'); return v; };
const putText = (w: BitWriter, s: string) => { if (s.length > 31 || !/^[ -~]*$/.test(s)) throw new RangeError('A name is too long for a picture'); w.put(s.length, 5); for (const c of s) w.put(c.charCodeAt(0), 7); };
const getText = (r: BitReader) => { let s = ''; for (let n = r.get(5); n; n--) s += String.fromCharCode(r.get(7)); need(/^[ -~]*$/.test(s), 'Not a name'); return s; };

export { bad, need, getF32, putF32, getF64, putF64, getBig, putBig, getText, putText };
