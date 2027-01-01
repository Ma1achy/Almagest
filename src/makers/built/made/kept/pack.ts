export const TRIANGLE = 19;
// source: OURS, a 65535th of a run is under a millimetre for the longest; normals of a first form to 1 degree
const STEPS = 65535, WAY = 127, SHORT = 32767, BACK = 0x80000000, BACK_BYTE = 0x80, ENDS = 10;
const bytesOf = (n: number) => 4 * ENDS + 37 * n;
const evenBytes = (n: number) => 4 * Math.ceil(bytesOf(n) / 4);

interface Parts { ends: Float32Array; at: Uint16Array; skin: Uint16Array; way: Int8Array; stuff: Uint8Array }
const partsOf = (b: ArrayBuffer, from: number, n: number): Parts => {
  const at = from + 4 * ENDS;
  return { ends: new Float32Array(b, from, ENDS), at: new Uint16Array(b, at, 9 * n), skin: new Uint16Array(b, at + 18 * n, 6 * n), way: new Int8Array(b, at + 30 * n, 6 * n), stuff: new Uint8Array(b, at + 36 * n, n) };
};

export function packed(words: Uint32Array<ArrayBuffer>): ArrayBuffer {
  const n = words.length / TRIANGLE, values = new Float32Array(words.buffer, words.byteOffset, words.length), out = new ArrayBuffer(evenBytes(n)), p = partsOf(out, 0, n);
  const low = Array<number>(5).fill(Infinity), high = Array<number>(5).fill(-Infinity);
  const each = (f: (axis: number, value: number, to: (step: number) => void) => void) => {
    for (let t = 0; t < n; t++) for (let k = 0; k < 9; k++) f(k % 3, values[TRIANGLE * t + k]!, step => { p.at[9 * t + k] = step; });
    for (let t = 0; t < n; t++) for (let k = 0; k < 6; k++) f(3 + k % 2, values[TRIANGLE * t + 12 + k]!, step => { p.skin[6 * t + k] = step; });
  };
  each((axis, value) => { low[axis] = Math.min(low[axis]!, value); high[axis] = Math.max(high[axis]!, value); });
  if (n) for (let axis = 0; axis < 5; axis++) { p.ends[axis] = low[axis]!; p.ends[5 + axis] = (high[axis]! - low[axis]!) / STEPS; }
  each((axis, value, to) => { const step = p.ends[5 + axis]!; to(step ? Math.min(STEPS, Math.max(0, Math.round((value - p.ends[axis]!) / step))) : 0); });
  for (let t = 0; t < n; t++) {
    for (let c = 0; c < 3; c++) {
      const w = words[TRIANGLE * t + 9 + c]!;
      p.way[6 * t + 2 * c] = Math.round((w << 16 >> 16) / SHORT * WAY); p.way[6 * t + 2 * c + 1] = Math.round((w >> 16) / SHORT * WAY);
    }
    const stuff = words[TRIANGLE * t + 18]!;
    p.stuff[t] = stuff & 0x7f | (stuff >= BACK ? BACK_BYTE : 0);
  }
  return out;
}

export function unpacked(file: ArrayBuffer, from: number, n: number): Uint32Array<ArrayBuffer> {
  const p = partsOf(file, from, n), out = new Uint32Array(TRIANGLE * n), values = new Float32Array(out.buffer);
  const wide = (i: number) => Math.round(p.way[i]! / WAY * SHORT) & 0xffff;
  for (let t = 0; t < n; t++) {
    const o = TRIANGLE * t;
    for (let k = 0; k < 9; k++) values[o + k] = p.ends[k % 3]! + p.at[9 * t + k]! * p.ends[5 + k % 3]!;
    for (let c = 0; c < 3; c++) out[o + 9 + c] = (wide(6 * t + 2 * c + 1) << 16 | wide(6 * t + 2 * c)) >>> 0;
    for (let k = 0; k < 6; k++) values[o + 12 + k] = p.ends[3 + k % 2]! + p.skin[6 * t + k]! * p.ends[8 + k % 2]!;
    const stuff = p.stuff[t]!;
    out[o + 18] = stuff & BACK_BYTE ? (stuff & 0x7f | BACK) >>> 0 : stuff;
  }
  return out;
}
