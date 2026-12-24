// The white noise the whole universe is made from: bit for bit the hash of
// early-universe/web.py, which cloud/cmb shares. Never change it on one side only.
// One cell at a time here, for names and tests; whole blocks in kernels.as.ts. 64-bit whole
// numbers are kept as two halves, because the language has no fast ones.
import { log, turn } from './det';

const A_HI = 0x9e3779b9, A_LO = 0x7f4a7c15, M1_HI = 0xbf58476d, M1_LO = 0x1ce4e5b9, M2_HI = 0x94d049bb, M2_LO = 0x133111eb;
/** High half of a 32 x 32 bit product. */
function mulHigh(a: number, b: number) {
  const a0 = a & 0xffff, a1 = a >>> 16, b0 = b & 0xffff, b1 = b >>> 16, m = Math.imul(a1, b0) >>> 0, l = Math.imul(a0, b0) >>> 0;
  const t = (Math.imul(a0, b1) >>> 0) + (l >>> 16) + (m & 0xffff);
  return (Math.imul(a1, b1) + (m >>> 16) + Math.floor(t / 65536)) >>> 0;
}
let H = 0, L = 0;                    // the running hash
function times(bh: number, bl: number) { const h = (mulHigh(L, bl) + Math.imul(H, bl) + Math.imul(L, bh)) | 0; L = Math.imul(L, bl); H = h; }
function scramble() {
  let l = (L >>> 30) | (H << 2), h = H >>> 30; L ^= l; H ^= h; times(M1_HI, M1_LO);
  l = (L >>> 27) | (H << 5); h = H >>> 27; L ^= l; H ^= h; times(M2_HI, M2_LO);
  l = (L >>> 31) | (H << 1); h = H >>> 31; L ^= l; H ^= h;
}
function take(c: number) {           // one signed cell number, up to 2^53
  L ^= c | 0; H ^= Math.floor(c / 4294967296) | 0;
  const l = (L >>> 0) + A_LO; L = l | 0; H = (H + A_HI + (l > 4294967295 ? 1 : 0)) | 0;
  scramble();
}
function start(seed: number, band: number) {
  H = 0; L = seed | 0; times(A_HI, A_LO);
  const l = (L >>> 0) + band; L = l | 0; H = (H + (l > 4294967295 ? 1 : 0)) | 0;
}
/** 64-bit name of a cell in one of many families. The shared hash above adds the band and then folds in x, so cell x of one
 *  band and cell x ^ 1 of its neighbour can be one number. For noise that is harmless (those cells lie far apart); names must
 *  differ, so here the family is a number of its own that is folded in like a cell number, after the seed has been scrambled. It is never
 *  added to the seed: universe 1001 would then repeat, one family on, what universe 1 has. */
export function hashCell(seed: number, family: number, x: number, y: number, z: number) {
  start(seed, 0); scramble(); take(family); take(x); take(y); take(z);
  return { hi: H >>> 0, lo: L >>> 0 };
}

const long = { s: 0, c: 0 };

/** The exact number of one cell, for tests. */
export function oneNoise(x: number, y: number, z: number, band: number, seed: number) {
  start(seed, band); take(x); take(y); take(z);
  const u = ((H >>> 0) * 2097152 + (L >>> 11) + 0.5) / 9007199254740992;
  scramble();
  turn(((H >>> 0) * 2097152 + (L >>> 11)) / 9007199254740992, long);
  return Math.sqrt(-2 * log(u)) * long.c;
}
