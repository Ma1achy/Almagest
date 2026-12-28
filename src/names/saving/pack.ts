import { broken, failed, succeeded, type Result } from '../../core/result';
import type { Address, Vec3 } from '../../universe/interface';
import { isPlace, type StarPlace } from '../../universe/address/index';


export class Packer {
  private n = 0n; private m = 1n;
  put(v: number, radix: number) { if (!(Number.isInteger(v) && v >= 0 && v < radix)) broken(`${v} is not under ${radix}`, RangeError); this.n += BigInt(v) * this.m; this.m *= BigInt(radix); return this; }
  vary(v: number, chunk: number) { if (!Number.isSafeInteger(v) || v < 0) broken(`${v} cannot be packed`, RangeError); while (v >= chunk) { this.put(v % chunk + chunk, 2 * chunk); v = Math.floor(v / chunk) - 1; } return this.put(v, 2 * chunk); }
  top(v: bigint) { return this.n + v * this.m; }
}
type PackedFault = { kind: 'packed number' } | { kind: 'cell'; index: bigint }
  | { kind: 'galaxy'; packed: bigint } | { kind: 'star'; packed: bigint };

export class Unpacker {
  constructor(private n: bigint) {}
  get(radix: number) { const r = BigInt(radix), v = Number(this.n % r); this.n /= r; return v; }
  vary(chunk: number): Result<number, { kind: 'packed number' }> {
    let value = 0, scale = 1;
    for (let i = 0; i < 40; i++) {
      const digit = this.get(2 * chunk);
      value += (digit % chunk + (i ? 1 : 0)) * scale;
      if (!Number.isSafeInteger(value) || digit < 0) break;
      if (digit < chunk) return succeeded(value);
      scale *= chunk;
    }
    return failed({ kind: 'packed number' });
  }
  rest() { return this.n; }
}

const cube = (r: bigint) => r <= 0n ? 0n : (2n * r - 1n) ** 3n;
export function shellOf(c: readonly number[]): bigint {
  if (c.length !== 3 || !c.every(Number.isSafeInteger)) broken('No such cell', RangeError);
  const [x, y, z] = c as Vec3, r = Math.max(Math.abs(x), Math.abs(y), Math.abs(z)), R = BigInt(r), w = 2n * R + 1n, u = w - 2n;
  if (!r) return 0n;
  const n = cube(R), side = (v: number) => v > 0 ? 1n : 0n;
  if (Math.abs(x) === r) return n + side(x) * w * w + BigInt(y + r) * w + BigInt(z + r);
  if (Math.abs(y) === r) return n + 2n * w * w + side(y) * u * w + BigInt(x + r - 1) * w + BigInt(z + r);
  return n + 2n * w * w + 2n * u * w + side(z) * u * u + BigInt(x + r - 1) * u + BigInt(y + r - 1);
}
const inShell = (n: bigint) => n >= 0n && n <= 1n << 156n;
export function cellOf(n: bigint): Vec3 {
  if (!inShell(n)) broken('No such cell', RangeError);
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
  for (const s of sats) { const lane = Math.floor(s / SLOT) - SLOT; if (lane < 0) broken('Not a satellite', RangeError); p.put(lane % 64, 16).vary(Math.floor(lane / 64), 64).vary(s % SLOT, 2); }
  return p.top(shellOf(a.cell));
}
export function unpackGalaxy(n: bigint): Result<Address, PackedFault> {
  if (n < 0n) return failed({ kind: 'galaxy', packed: n });
  const u = new Unpacker(n), level = u.get(7) + 6, slot = u.vary(4);
  if (!slot.ok) return slot;
  const count = u.vary(2);
  if (!count.ok) return count;
  if (count.value > 8) return failed({ kind: 'galaxy', packed: n });
  const path = [slot.value];
  for (let i = 0; i < count.value; i++) {
    const j = u.get(16), k = u.vary(64), q = u.vary(2);
    if (!k.ok) return k;
    if (!q.ok) return q;
    if (k.value > 4096 || q.value >= SLOT) return failed({ kind: 'galaxy', packed: n });
    path.push((SLOT + 64 * k.value + j) * SLOT + q.value);
  }
  const index = u.rest();
  if (!inShell(index)) return failed({ kind: 'cell', index });
  return succeeded({ level, cell: cellOf(index), path });
}
export function packStar([level, x, y, z, n]: StarPlace): bigint { return new Packer().put(level, 16).vary(n, 64).top(shellOf([x, y, z])); }
export function unpackStar(packed: bigint): Result<StarPlace, PackedFault> {
  if (packed < 0n) return failed({ kind: 'star', packed });
  const u = new Unpacker(packed), level = u.get(16), n = u.vary(64);
  if (!n.ok) return n;
  const index = u.rest();
  if (!inShell(index)) return failed({ kind: 'cell', index });
  const [x, y, z] = cellOf(index);
  const place: StarPlace = [level, x, y, z, n.value];
  return isPlace(place) ? succeeded(place) : failed({ kind: 'star', packed });
}
export const SIGNS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export function digits(n: bigint): string { let s = ''; do { s = SIGNS[Number(n & 31n)]! + s; n >>= 5n; } while (n); return s; }
export function number(s: string): Result<bigint, { kind: 'sign'; sign: string }> {
  let n = 0n;
  for (const sign of s) {
    const v = SIGNS.indexOf(sign);
    if (v < 0) return failed({ kind: 'sign', sign });
    n = n << 5n | BigInt(v);
  }
  return succeeded(n);
}
