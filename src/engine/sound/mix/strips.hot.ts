import { SAMPLE_RATE_HZ } from '../../../makers/shared/sound/time';

export const STRIPS_PER_S = 8, STRIP = SAMPLE_RATE_HZ / STRIPS_PER_S;
// source: 8 s of sound on its way: 2.7 km in air of 20 C, 12 km in water.
export const STRIPS_HELD = 64;
const TWO_32 = 4294967296;

export interface Strips { readonly rows: number; readonly held: (Float32Array | null)[]; readonly low: Float64Array; readonly high: Float64Array; readonly owner: Int32Array }
export function makeStrips(rows: number): Strips {
  return { rows, held: new Array<Float32Array | null>(rows * STRIPS_HELD).fill(null), low: new Float64Array(rows * STRIPS_HELD), high: new Float64Array(rows * STRIPS_HELD), owner: new Int32Array(rows) };
}

function placeOf(strips: Strips, row: number, secLo: number, secMid: number, secHi: number, part: number): number {
  const low = secLo * STRIPS_PER_S + part, at = row * STRIPS_HELD + low % STRIPS_HELD;
  return strips.held[at] && strips.low[at] === low && strips.high[at] === secHi * TWO_32 + secMid ? at : -1;
}

export function layStrip(strips: Strips, row: number, owner: number, secLo: number, secMid: number, secHi: number, part: number, samples: Float32Array): void {
  if (strips.owner[row] !== owner) {
    for (let i = 0; i < STRIPS_HELD; i++) strips.held[row * STRIPS_HELD + i] = null;
    strips.owner[row] = owner;
  }
  const low = secLo * STRIPS_PER_S + part, at = row * STRIPS_HELD + low % STRIPS_HELD;
  strips.held[at] = samples;
  strips.low[at] = low;
  strips.high[at] = secHi * TWO_32 + secMid;
}

export function readStrips(strips: Strips, row: number, fromLo: number, fromMid: number, secHi: number, fromSample: number, out: Float32Array, count: number): boolean {
  let secLo = fromLo, secMid = fromMid, sample = fromSample, done = 0, whole = true;
  while (done < count) {
    while (sample >= SAMPLE_RATE_HZ) { sample -= SAMPLE_RATE_HZ; secLo++; }
    while (sample < 0) { sample += SAMPLE_RATE_HZ; secLo--; }
    if (secLo >= TWO_32) { secLo -= TWO_32; secMid++; } else if (secLo < 0) { secLo += TWO_32; secMid--; }
    const part = Math.floor(sample / STRIP), from = sample - part * STRIP, at = placeOf(strips, row, secLo, secMid, secHi, part), many = Math.min(count - done, STRIP - from), strip = at < 0 ? null : strips.held[at];
    if (strip) for (let i = 0; i < many; i++) out[done + i] = strip[from + i]!;
    else { whole = false; for (let i = 0; i < many; i++) out[done + i] = 0; }
    done += many;
    sample += many;
  }
  return whole;
}
