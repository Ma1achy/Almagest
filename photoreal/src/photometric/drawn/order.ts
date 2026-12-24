import { unit } from './chance';
/**
 * Gives points an order in which any first part of them lies evenly, as the owner's dots do (their spacing index is 1.5 to 2.0 in open patches; chance gives 1.0) (nested dart throwing on a plane): round after round, a point is taken if
 * no taken one is nearer than the round's reach. `reach`: the length at each point within which one of them lies on average when all are drawn.
 * Returns ranks from 0 to 1.
 */
export function evenOrder(x: ArrayLike<number>, y: ArrayLike<number>, reach: ArrayLike<number>, seed: number): Float32Array {
  const n = x.length, rank = new Float32Array(n).fill(-1), BITS = 18, head = new Int32Array(1 << BITS), next = new Int32Array(n), taken = new Uint32Array(n); let done = 0, rest = new Uint32Array(n), left = n;
  { const key = new Float32Array(n); for (let i = 0; i < n; i++) { rest[i] = i; key[i] = unit(seed, i); } rest.sort((a, b) => key[a]! - key[b]!); }
  const slot = (l: number, i: number, j: number) => (Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(l, 83492791)) >>> (32 - BITS);
  for (let k = Math.sqrt(n) / 2; left && k > .28; k /= Math.SQRT2) {
    // A taken point waits in a grid as coarse as its own reach, so whoever is too near is in one of nine squares, for each coarseness in use.
    head.fill(-1); const used = new Set<number>(), octave = (i: number) => Math.ceil(Math.log2(k * reach[i]!));
    const enter = (i: number) => { const l = octave(i), g = 2 ** l, h = slot(l, Math.floor(x[i]! / g), Math.floor(y[i]! / g)); used.add(l); next[i] = head[h]!; head[h] = i; };
    for (let q = 0; q < done; q++) enter(taken[q]!);
    const later = new Uint32Array(left); let m = 0;
    for (let q = 0; q < left; q++) { const i = rest[q]!, r = k * reach[i]!, X = x[i]!, Y = y[i]!; let free = true;
      for (const l of used) { const g = 2 ** l, u = Math.floor(X / g), v = Math.floor(Y / g);
        for (let b = -1; b <= 1 && free; b++) for (let a = -1; a <= 1 && free; a++) for (let o = head[slot(l, u + a, v + b)]!; o >= 0; o = next[o]!) { const e = Math.min(r, k * reach[o]!), dx = x[o]! - X, dy = y[o]! - Y; if (dx * dx + dy * dy < e * e) { free = false; break; } }
        if (!free) break; }
      if (free) { rank[i] = (done + .5) / n; taken[done++] = i; enter(i); } else later[m++] = i; }
    rest = later; left = m;
  }
  for (let q = 0; q < left; q++) rank[rest[q]!] = (done++ + .5) / n;
  return rank;
}
/** Reach at each point from how many lie near it, for a plane from -half to half. */
export function reachOf(x: ArrayLike<number>, y: ArrayLike<number>, half: number, cells = 256): Float32Array {
  const g = new Float32Array(cells * cells), at = (v: number) => Math.min(cells - 1, Math.max(0, Math.floor((v / half * .5 + .5) * cells))), n = x.length, out = new Float32Array(n), s = 2 * half / cells; for (let i = 0; i < n; i++) g[at(y[i]!) * cells + at(x[i]!)]!++;
  for (let i = 0; i < n; i++) { const u = at(x[i]!), v = at(y[i]!); let c = 0, m = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const p = u + a, q = v + b; if (p < 0 || q < 0 || p >= cells || q >= cells) continue; const w = (2 - Math.abs(a)) * (2 - Math.abs(b)); c += w * g[q * cells + p]!; m += w; } out[i] = s * Math.sqrt(m / Math.max(c, .5)); } return out;
}

/** Sixteen bits of x and y woven together: points near in this number are near in the plane. */
const weave = (v: number) => { v &= 0xffff; v = (v | v << 8) & 0xff00ff; v = (v | v << 4) & 0xf0f0f0f; v = (v | v << 2) & 0x33333333; return (v | v << 1) & 0x55555555; };
export const morton = (x: number, y: number) => (weave(x) | weave(y) << 1) >>> 0;
/**
 * The quick order: points sorted along a woven curve, then ranked by their place in it with the digits read backwards, each four shuffled by chance.
 * Of any 4^k neighbours on the curve the first share taken is even, wherever they lie dense or thin. One sort, no search: a graphics card can do it.
 */
export function wovenOrder(x: ArrayLike<number>, y: ArrayLike<number>, half: number, seed: number): Float32Array {
  const n = x.length, key = new Float64Array(n), at = new Uint32Array(n), rank = new Float32Array(n), q = (v: number) => Math.min(65535, Math.max(0, Math.floor((v / half * .5 + .5) * 65536)));
  for (let i = 0; i < n; i++) { key[i] = morton(q(x[i]!), q(y[i]!)); at[i] = i; }
  at.sort((a, b) => key[a]! - key[b]!);
  for (let k = 0; k < n; k++) { let r = 0, w = .25, i = k;
    for (let d = 0; d < 9; d++) { const up = i >> 2, h = Math.floor(unit(seed + d, up) * 24); // one of the 24 orders of four
      const p = PERM[h]!; r += w * p[i & 3]!; w /= 4; i = up; }
    rank[at[k]!] = r + 4 * w * unit(seed, k); }
  return rank;
}
const PERM = [0, 1, 2, 3].flatMap(a => [0, 1, 2, 3].filter(b => b !== a).flatMap(b => [0, 1, 2, 3].filter(c => c !== a && c !== b).map(c => [a, b, c, 6 - a - b - c])));

/** Mean gap to the nearest neighbour against what chance would give: 1 by chance, 2.15 on a perfect lattice. `x`, `y` in a box `w` x `h`. */
export function evenness(x: number[], y: number[], w: number, h: number): number {
  let s = 0, n = 0; const edge = .6 * Math.sqrt(w * h / x.length); for (let i = 0; i < x.length; i++) { if (x[i]! < edge || y[i]! < edge || x[i]! > w - edge || y[i]! > h - edge) continue; let d = 1e9; for (let j = 0; j < x.length; j++) if (j !== i) d = Math.min(d, (x[i]! - x[j]!) ** 2 + (y[i]! - y[j]!) ** 2); s += Math.sqrt(d); n++; } return s / n / (.5 * Math.sqrt(w * h / x.length));
}

/**
 * Which of `n` originals each point shows, so that none stands near itself: the plane is cut in squares, sixteen kinds in a 4 x 4 pattern, each kind with its own
 * sixteenth of the originals, dealt in the points' order. The same drawing comes back three squares away at the nearest, or after n / 16 others in its square.
 */
export function faces(x: ArrayLike<number>, y: ArrayLike<number>, rank: ArrayLike<number>, square: number, n: number, seed: number): Uint16Array {
  const m = x.length, out = new Uint16Array(m), by = Uint32Array.from({ length: m }, (_, i) => i).sort((a, b) => rank[a]! - rank[b]!), dealt = new Map<number, number>(), own = Math.floor(n / 16), deck = Uint16Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(unit(seed, i) * (i + 1)), t = deck[i]!; deck[i] = deck[j]!; deck[j] = t; }
  for (const i of by) { const u = Math.floor(x[i]! / square), v = Math.floor(y[i]! / square), k = (u + 30000) * 60001 + v + 30000, c = dealt.get(k) ?? 0; dealt.set(k, c + 1); const kind = (u & 3) * 4 + (v & 3); out[i] = deck[kind * own + (c + Math.floor(unit(seed + 1, k % 1e9) * own)) % own]!; }
  return out;
}
