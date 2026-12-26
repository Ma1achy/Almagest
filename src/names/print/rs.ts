// Reed-Solomon codes over GF(2^m), our own from the textbook method (syndromes, Berlekamp-Massey,
// Chien search, Forney). GF(256) with 0x11d serves QR codes and the printed strip, GF(32) the short code.
export class Field {
  readonly exp: Uint8Array; readonly log: Uint8Array;
  constructor(readonly size: number, poly: number) {
    this.exp = new Uint8Array(2 * size); this.log = new Uint8Array(size);
    let x = 1;
    for (let i = 0; i < size - 1; i++) { this.exp[i] = x; this.log[x] = i; x <<= 1; if (x >= size) x ^= poly; }
    for (let i = size - 1; i < 2 * size; i++) this.exp[i] = this.exp[i - (size - 1)]!;
  }
  mul(a: number, b: number): number { return a && b ? this.exp[this.log[a]! + this.log[b]!]! : 0; }
  div(a: number, b: number): number { return a ? this.exp[this.log[a]! + this.size - 1 - this.log[b]!]! : 0; }
}
export const GF256 = new Field(256, 0x11d);
export const GF32 = new Field(32, 0x25);

/** Check symbols of `data`; the generator's roots are a^0 ... a^(n-1), as in the QR standard. */
export function checks(f: Field, data: ArrayLike<number>, n: number): Uint8Array {
  let g = [1];
  for (let i = 0; i < n; i++) { const next = [...g, 0]; for (let j = 0; j < g.length; j++) next[j + 1]! ^= f.mul(g[j]!, f.exp[i]!); g = next; }
  const rest = new Uint8Array(n);
  for (let i = 0; i < data.length; i++) {
    const k = data[i]! ^ rest[0]!;
    rest.copyWithin(0, 1); rest[n - 1] = 0;
    for (let j = 0; j < n; j++) rest[j]! ^= f.mul(g[j + 1]!, k);
  }
  return rest;
}
const syndromes = (f: Field, word: ArrayLike<number>, n: number) => Array.from({ length: n }, (_, i) => { let s = 0; for (let j = 0; j < word.length; j++) s = f.mul(s, f.exp[i]!) ^ word[j]!; return s; });
export const isWhole = (f: Field, word: ArrayLike<number>, n: number) => syndromes(f, word, n).every(s => !s);

/** Mends up to n / 2 wrong symbols in place. Returns how many, or -1 when there are more. */
export function mend(f: Field, word: Uint8Array, n: number): number {
  const s = syndromes(f, word, n);
  if (s.every(x => !x)) return 0;
  let c = [1], b = [1], len = 0, m = 1, last = 1;               // polynomials with the lowest power first
  for (let i = 0; i < n; i++) {
    let d = s[i]!;
    for (let j = 1; j <= len; j++) d ^= f.mul(c[j] ?? 0, s[i - j]!);
    if (!d) { m++; continue; }
    const k = f.div(d, last), t = c.slice();
    for (let j = 0; j < b.length; j++) c[j + m] = (c[j + m] ?? 0) ^ f.mul(k, b[j]!);
    for (let j = 0; j < c.length; j++) c[j] ??= 0;
    if (2 * len <= i) { len = i + 1 - len; b = t; last = d; m = 1; } else m++;
  }
  if (2 * len > n) return -1;
  const omega = Array.from({ length: n }, (_, i) => { let v = 0; for (let j = 0; j <= i && j < c.length; j++) v ^= f.mul(c[j]!, s[i - j]!); return v; });
  const at = (p: number[], x: number) => { let v = 0; for (let i = p.length - 1; i >= 0; i--) v = f.mul(v, x) ^ p[i]!; return v; };
  const slope = c.map((v, i) => i & 1 ? v : 0).slice(1);
  let found = 0;
  const fixes: [number, number][] = [];
  for (let i = 0; i < word.length; i++) {
    const power = word.length - 1 - i, inv = f.exp[(f.size - 1 - power % (f.size - 1)) % (f.size - 1)]!;
    if (at(c, inv)) continue;
    const under = at(slope, inv);
    if (!under) return -1;
    fixes.push([i, f.mul(f.exp[power % (f.size - 1)]!, f.div(at(omega, inv), under))]);
    found++;
  }
  if (found !== len) return -1;
  for (const [i, v] of fixes) word[i]! ^= v;
  return isWhole(f, word, n) ? found : -1;
}
