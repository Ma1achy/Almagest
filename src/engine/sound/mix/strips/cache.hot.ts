import type { SoundMixer } from '../state';
import { SAMPLE_RATE_HZ } from '../../../../makers/shared/sound/time';

export const STRIPS_PER_S = 8, STRIP = SAMPLE_RATE_HZ / STRIPS_PER_S;
// source: 8 s of sound on its way: 2.7 km in air of 20 C, 12 km in water.
export const STRIPS_HELD = 64;
export const CLOCK_WORD = 2 ** 32;

export interface Strips { readonly rows: number; readonly held: (Float32Array | null)[]; readonly low: Float64Array; readonly high: Float64Array; readonly owner: Int32Array }
export function makeStrips(rows: number): Strips {
  return { rows, held: new Array<Float32Array | null>(rows * STRIPS_HELD).fill(null), low: new Float64Array(rows * STRIPS_HELD), high: new Float64Array(rows * STRIPS_HELD), owner: new Int32Array(rows) };
}

function placeOf(strips: Strips, row: number, secLo: number, high: number, part: number): number {
  const low = secLo * STRIPS_PER_S + part, at = row * STRIPS_HELD + low % STRIPS_HELD;
  return strips.held[at] && strips.low[at] === low && strips.high[at] === high ? at : -1;
}

export function hasStrip(strips: Strips, row: number, owner: number, secLo: number, secMid: number, secHi: number, part: number): boolean {
  return strips.owner[row] === owner && placeOf(strips, row, secLo, secHi * CLOCK_WORD + secMid, part) >= 0;
}

export function layStrip(strips: Strips, row: number, owner: number, secLo: number, secMid: number, secHi: number, part: number, samples: Float32Array): void {
  if (strips.owner[row] !== owner) {
    for (let i = 0; i < STRIPS_HELD; i++) strips.held[row * STRIPS_HELD + i] = null;
    strips.owner[row] = owner;
  }
  const low = secLo * STRIPS_PER_S + part, at = row * STRIPS_HELD + low % STRIPS_HELD;
  strips.held[at] = samples;
  strips.low[at] = low;
  strips.high[at] = secHi * CLOCK_WORD + secMid;
}

export function readStrips(strips: Strips, row: number, fromLo: number, fromMid: number, fromHi: number, fromSample: number, out: Float32Array, count: number): boolean {
  let low = fromLo, high = fromHi * CLOCK_WORD + fromMid, sample = fromSample, done = 0, whole = true;
  while (done < count) {
    const seconds = Math.floor(sample / SAMPLE_RATE_HZ);
    sample -= seconds * SAMPLE_RATE_HZ;
    low += seconds;
    const carry = Math.floor(low / CLOCK_WORD);
    low -= carry * CLOCK_WORD;
    high += carry;
    const part = Math.floor(sample / STRIP), from = sample - part * STRIP;
    const at = placeOf(strips, row, low, high, part), many = Math.min(count - done, STRIP - from);
    const strip = at < 0 ? null : strips.held[at];
    if (strip) for (let i = 0; i < many; i++) out[done + i] = strip[from + i]!;
    else { whole = false; for (let i = 0; i < many; i++) out[done + i] = 0; }
    done += many;
    sample += many;
  }
  return whole;
}

export const STRIP_MAX = 2048;

export function stripsReach(mixer: SoundMixer, slot: number): boolean {
  const from = mixer.fracS - Math.max(mixer.slotDelayL[slot]!, mixer.slotDelayR[slot]!), carry = Math.floor(from);
  return readStrips(mixer.strips, mixer.slotSourceIdx[slot]!, mixer.secLo + carry, mixer.secMid, mixer.secHi, Math.floor((from - carry) * SAMPLE_RATE_HZ), mixer.voiceStrip, STRIP_MAX);
}

export function advanceMixerTime(mixer: SoundMixer, count: number): void {
  const dtS = (count * mixer.pace * mixer.rateTrim) / mixer.sampleRate;
  const nextFrac = mixer.fracS + dtS;
  const carry = Math.floor(nextFrac);
  mixer.fracS = nextFrac - carry;
  if (carry !== 0) {
    const low = mixer.secLo + carry, carryMid = Math.floor(low / CLOCK_WORD);
    const mid = mixer.secMid + carryMid, carryHi = Math.floor(mid / CLOCK_WORD);
    mixer.secLo = low - carryMid * CLOCK_WORD;
    mixer.secMid = mid - carryHi * CLOCK_WORD;
    mixer.secHi += carryHi;
  }
}
