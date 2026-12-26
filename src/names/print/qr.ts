// QR codes (ISO/IEC 18004, model 2, versions 1 to 40), our own code from the published layout.
// tools/share/check_qr.py reads them back with an independent decoder.
import { GF256, checks } from './rs';

export type Level = 'L' | 'M' | 'Q' | 'H';
export interface Matrix { size: number; /** 1 is dark, row by row. */ dark: Uint8Array; version?: number; level?: Level }
const LEVELS: Level[] = ['L', 'M', 'Q', 'H'];
const FORMAT_BITS = { L: 1, M: 0, Q: 3, H: 2 } as const;
const PER_BLOCK: Record<Level, number[]> = {
  L: [7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  M: [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
  Q: [13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  H: [17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
};
const BLOCKS: Record<Level, number[]> = {
  L: [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  M: [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  Q: [1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
  H: [1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
};
const sizeOf = (v: number) => 17 + 4 * v;
export function alignment(v: number): number[] {
  if (v === 1) return [];
  const n = Math.floor(v / 7) + 2, step = v === 32 ? 26 : Math.ceil((sizeOf(v) - 13) / (2 * n - 2)) * 2, at = [6];
  for (let i = n - 1, p = sizeOf(v) - 7; i > 0; i--, p -= step) at.splice(1, 0, p);
  return at;
}
/** Modules left for data and checks. */
function room(v: number): number {
  let n = (16 * v + 128) * v + 64;
  if (v >= 2) { const a = Math.floor(v / 7) + 2; n -= (25 * a - 10) * a - 55; if (v >= 7) n -= 36; }
  return n;
}
export function layout(v: number, level: Level): { total: number; blocks: number; per: number; data: number } {
  const total = room(v) >> 3, blocks = BLOCKS[level][v - 1]!, per = PER_BLOCK[level][v - 1]!;
  return { total, blocks, per, data: total - blocks * per };
}

// ---- text to bits ----
export const ALNUM = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
type Mode = 'digits' | 'alnum' | 'bytes';
export interface Segment { mode: Mode; text: string }
const MODE_BITS = { digits: 1, alnum: 2, bytes: 4 } as const;
const countBits = (m: Mode, v: number) => ({ digits: [10, 12, 14], alnum: [9, 11, 13], bytes: [8, 16, 16] })[m][v < 10 ? 0 : v < 27 ? 1 : 2]!;
/** Cuts a link after the letter of its form: the address in bytes, the code in digits or capitals. */
export function segments(text: string): Segment[] {
  const m = /^([^#]*#[XNC])(.*)$/s.exec(text), parts = m ? [m[1]!, m[2]!] : [text];
  return parts.filter(Boolean).map(t => ({ text: t, mode: /^\d+$/.test(t) ? 'digits' : [...t].every(c => ALNUM.includes(c)) ? 'alnum' : 'bytes' }));
}
function bitsOf(list: Segment[], v: number): number[] | null {
  const out: number[] = [], put = (x: number, n: number) => { for (let i = n - 1; i >= 0; i--) out.push((x >> i) & 1); };
  for (const { mode, text } of list) {
    const bytes = mode === 'bytes' ? new TextEncoder().encode(text) : null, n = bytes?.length ?? text.length;
    if (n >= 2 ** countBits(mode, v)) return null;
    put(MODE_BITS[mode], 4); put(n, countBits(mode, v));
    if (bytes) for (const b of bytes) put(b, 8);
    else if (mode === 'digits') for (let i = 0; i < n; i += 3) { const t = text.slice(i, i + 3); put(Number(t), [0, 4, 7, 10][t.length]!); }
    else for (let i = 0; i < n; i += 2) { const a = ALNUM.indexOf(text[i]!); if (i + 1 < n) put(a * 45 + ALNUM.indexOf(text[i + 1]!), 11); else put(a, 6); }
  }
  return out;
}

// ---- drawing ----
export const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0, (_, y) => y % 2 === 0, x => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => x * y % 2 + x * y % 3 === 0,
  (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0];
export const formatWord = (level: Level, mask: number) => { const d = FORMAT_BITS[level] << 3 | mask; let r = d; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >> 9) * 0x537); return (d << 10 | r) ^ 0x5412; };
const versionWord = (v: number) => { let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >> 11) * 0x1f25); return v << 12 | r; };

/** Fixed modules: value, and which places are taken. */
export function frame(v: number): { size: number; dark: Uint8Array; fixed: Uint8Array } {
  const size = sizeOf(v), dark = new Uint8Array(size * size), fixed = new Uint8Array(size * size);
  const set = (x: number, y: number, on: boolean) => { if (x >= 0 && y >= 0 && x < size && y < size) { dark[y * size + x] = on ? 1 : 0; fixed[y * size + x] = 1; } };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]] as const)
    for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const d = Math.max(Math.abs(x), Math.abs(y)); set(cx + x, cy + y, d !== 2 && d !== 4); }
  const a = alignment(v), end = a.length - 1;
  a.forEach((cx, i) => a.forEach((cy, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === end) || (i === end && j === 0)) return;
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(cx + x, cy + y, Math.max(Math.abs(x), Math.abs(y)) !== 1);
  }));
  for (const [x, y] of formatPlaces(size).flat()) set(x, y, false);
  set(8, size - 8, true);
  if (v >= 7) { const w = versionWord(v); for (let i = 0; i < 18; i++) { const on = ((w >> i) & 1) === 1, p = size - 11 + i % 3, q = Math.floor(i / 3); set(p, q, on); set(q, p, on); } }
  return { size, dark, fixed };
}
/** The two copies of the format word, lowest bit first. */
export function formatPlaces(size: number): [number, number][][] {
  const a: [number, number][] = [], b: [number, number][] = [];
  for (let i = 0; i < 15; i++) {
    a.push(i < 6 ? [8, i] : i === 6 ? [8, 7] : i === 7 ? [8, 8] : i === 8 ? [7, 8] : [14 - i, 8]);
    b.push(i < 8 ? [size - 1 - i, 8] : [8, size - 15 + i]);
  }
  return [a, b];
}
/** Places of the data bits in order. */
export function* zigzag(size: number, fixed: Uint8Array): Generator<number> {
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let k = 0; k < size; k++) for (let j = 0; j < 2; j++) {
      const x = right - j, y = ((right + 1) & 2) === 0 ? size - 1 - k : k;
      if (!fixed[y * size + x]) yield y * size + x;
    }
  }
}
function badness(m: Uint8Array, n: number): number {
  let sum = 0, dark = 0;
  const lines = [(i: number, j: number) => m[i * n + j]!, (i: number, j: number) => m[j * n + i]!];
  for (const at of lines) for (let i = 0; i < n; i++) {
    let run = 0, last = -1, past = 0;
    for (let j = 0; j < n; j++) {
      const v = at(i, j);
      if (v === last) { run++; if (run === 5) sum += 3; else if (run > 5) sum++; } else { run = 1; last = v; }
      past = ((past << 1) | v) & 0x7ff;
      if (j >= 10 && (past === 0x5d0 || past === 0x05d)) sum += 40;
    }
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = m[y * n + x]!;
    dark += v;
    if (x + 1 < n && y + 1 < n && v === m[y * n + x + 1] && v === m[(y + 1) * n + x] && v === m[(y + 1) * n + x + 1]) sum += 3;
  }
  return sum + 10 * Math.floor(Math.abs(dark / (n * n) - 0.5) * 20);
}

/** The smallest code that holds the text at `level` or better. */
export function qr(text: string | Segment[], level: Level = 'M', o: { least?: number; mask?: number } = {}): Matrix {
  const list = typeof text === 'string' ? segments(text) : text;
  let v = o.least ?? 1, bits: number[] | null = null;
  for (; v <= 40; v++) { bits = bitsOf(list, v); if (bits && bits.length <= layout(v, level).data * 8) break; bits = null; }
  if (!bits) throw new RangeError('Too long for a QR code');
  for (const l of LEVELS.slice(LEVELS.indexOf(level) + 1)) if (bits.length <= layout(v, l).data * 8) level = l;
  const { total, blocks, per, data } = layout(v, level);
  for (let i = 0; i < 4 && bits.length < data * 8; i++) bits.push(0);
  while (bits.length % 8) bits.push(0);
  const words: number[] = [];
  for (let i = 0; i < bits.length; i += 8) words.push(bits.slice(i, i + 8).reduce((a, b) => a << 1 | b, 0));
  for (let pad = 0xec; words.length < data; pad ^= 0xec ^ 0x11) words.push(pad);
  const short = blocks - total % blocks, small = Math.floor(total / blocks) - per, parts: { d: number[]; c: Uint8Array }[] = [];
  for (let i = 0, k = 0; i < blocks; i++) { const d = words.slice(k, k += small + (i < short ? 0 : 1)); parts.push({ d, c: checks(GF256, d, per) }); }
  const out: number[] = [];
  for (let i = 0; i <= small; i++) for (const p of parts) if (i < p.d.length) out.push(p.d[i]!);
  for (let i = 0; i < per; i++) for (const p of parts) out.push(p.c[i]!);
  const { size, dark, fixed } = frame(v);
  let i = 0;
  const order = [...zigzag(size, fixed)];
  for (const at of order) { dark[at] = i < out.length * 8 ? (out[i >> 3]! >> (7 - (i & 7))) & 1 : 0; i++; }
  let best: Uint8Array | null = null, least = Infinity;
  for (let k = 0; k < 8; k++) {
    if (o.mask !== undefined && o.mask !== k) continue;
    const m = dark.slice(), f = formatWord(level, k);
    for (const at of order) if (MASKS[k]!(at % size, Math.floor(at / size))) m[at]! ^= 1;
    for (const copy of formatPlaces(size)) copy.forEach(([x, y], b) => { m[y * size + x] = (f >> b) & 1; });
    const bad = badness(m, size);
    if (bad < least) { best = m; least = bad; }
  }
  return { size, dark: best!, version: v, level };
}
