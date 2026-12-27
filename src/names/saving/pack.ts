// The address of anything, packed into whole numbers and back.
//
// A mixed-radix number: small fields first, and the one field without a limit (a lattice cell)
// last, where its length costs nothing. Cells are counted in shells round the origin, so what
// is near has a short number and there is no edge.
import type { Address, Vec3 } from '../../universe/interface';
import { isPlace, type StarPlace } from '../../universe/address/index';


export class Packer {
  private n = 0n; private m = 1n;
  put(v: number, radix: number) { if (!(Number.isInteger(v) && v >= 0 && v < radix)) throw new RangeError(`${v} is not under ${radix}`); this.n += BigInt(v) * this.m; this.m *= BigInt(radix); return this; }
  /** Any whole number, in pieces of `chunk` values: small ones cost least. */
  vary(v: number, chunk: number) { if (!Number.isSafeInteger(v) || v < 0) throw new RangeError(`${v} cannot be packed`); while (v >= chunk) { this.put(v % chunk + chunk, 2 * chunk); v = Math.floor(v / chunk) - 1; } return this.put(v, 2 * chunk); }
  top(v: bigint) { return this.n + v * this.m; }
}
export class Unpacker {
  constructor(private n: bigint) {}
  get(radix: number) { const r = BigInt(radix), v = Number(this.n % r); this.n /= r; return v; }
  vary(chunk: number) { let v = 0, m = 1; for (let i = 0; i < 40; i++) { const d = this.get(2 * chunk); v += (d % chunk + (i ? 1 : 0)) * m; if (d < chunk) { if (!Number.isSafeInteger(v)) break; return v; } m *= chunk; } throw new RangeError('Not a packed number'); }
  rest() { return this.n; }
}

const cube = (r: bigint) => r <= 0n ? 0n : (2n * r - 1n) ** 3n;
/** Cells of a cubic lattice in one row: the origin is 0, then shell by shell outwards. */
export function shellOf(c: readonly number[]): bigint {
  const [x, y, z] = c as Vec3, r = Math.max(Math.abs(x), Math.abs(y), Math.abs(z)), R = BigInt(r), w = 2n * R + 1n, u = w - 2n;
  if (!Number.isSafeInteger(r)) throw new RangeError('No such cell');
  if (!r) return 0n;
  const n = cube(R), side = (v: number) => v > 0 ? 1n : 0n;
  if (Math.abs(x) === r) return n + side(x) * w * w + BigInt(y + r) * w + BigInt(z + r);
  if (Math.abs(y) === r) return n + 2n * w * w + side(y) * u * w + BigInt(x + r - 1) * w + BigInt(z + r);
  return n + 2n * w * w + 2n * u * w + side(z) * u * u + BigInt(x + r - 1) * u + BigInt(y + r - 1);
}
export function cellOf(n: bigint): Vec3 {
  if (n < 0n || n > 1n << 156n) throw new RangeError('No such cell');
  if (!n) return [0, 0, 0];
  let R = BigInt(Math.max(1, Math.floor((Math.cbrt(Number(n)) + 1) / 2)));
  while (cube(R) > n) R--;
  while (cube(R + 1n) <= n) R++;
  const r = Number(R), w = 2n * R + 1n, u = w - 2n, end = (s: bigint) => s ? r : -r;
  let k = n - cube(R);
  if (k < 2n * w * w) return [end(k / (w * w)), Number(k / w % w) - r, Number(k % w) - r];
  k -= 2n * w * w;
  if (k < 2n * u * w) return [Number(k / w % u) - r + 1, end(k / (u * w)), Number(k % w) - r];
  k -= 2n * u * w;
  return [Number(k / u % u) - r + 1, Number(k % u) - r + 1, end(k / (u * u))];
}

/** A satellite's slot is 4096 (4096 + 64 k + j) + i in the census: when it fell in, how heavy, and which of those. */
const SLOT = 4096;
export function packGalaxy(a: Address): bigint {
  const [slot, ...sats] = a.path, p = new Packer().put(a.level - 6, 7).vary(slot!, 4).vary(sats.length, 2);
  for (const s of sats) { const lane = Math.floor(s / SLOT) - SLOT; if (lane < 0) throw new RangeError('Not a satellite'); p.put(lane % 64, 16).vary(Math.floor(lane / 64), 64).vary(s % SLOT, 2); }
  return p.top(shellOf(a.cell));
}
export function unpackGalaxy(n: bigint): Address {
  const u = new Unpacker(n), level = u.get(7) + 6, slot = u.vary(4), count = u.vary(2), path = [slot];
  if (count > 8) throw new RangeError('Not a galaxy');
  for (let i = 0; i < count; i++) { const j = u.get(16), k = u.vary(64), q = u.vary(2); if (k > 4096 || q >= SLOT) throw new RangeError('Not a galaxy'); path.push((SLOT + 64 * k + j) * SLOT + q); }
  return { level, cell: cellOf(u.rest()), path };
}
/** A star's place in its galaxy (universe/address/index.ts): level, rank, cell. */
export function packStar([level, x, y, z, n]: StarPlace): bigint { return new Packer().put(level, 16).vary(n, 64).top(shellOf([x, y, z])); }
export function unpackStar(v: bigint): StarPlace { const u = new Unpacker(v), level = u.get(16), n = u.vary(64), [x, y, z] = cellOf(u.rest()).map(v => v + 0) as Vec3, p: StarPlace = [level, x, y, z, n]; if (!isPlace(p)) throw new RangeError('Not a star'); return p; }
/** 32 signs without I, L, O and U, which are misread or make words. */
export const SIGNS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export function digits(n: bigint): string { let s = ''; do { s = SIGNS[Number(n & 31n)]! + s; n >>= 5n; } while (n); return s; }
export function number(s: string): bigint { let n = 0n; for (const c of s) { const v = SIGNS.indexOf(c); if (v < 0) throw new RangeError(`No sign ${c}`); n = n << 5n | BigInt(v); } return n; }
