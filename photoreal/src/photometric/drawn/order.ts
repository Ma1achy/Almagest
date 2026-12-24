import { unit } from './chance';
/**
 * Gives points an order in which any first part of them lies evenly (nested dart throwing on a plane): round after round, a point is taken if
 * no taken one is nearer than the round's reach. `reach`: the length at each point within which one of them lies on average when all are drawn.
 * Returns ranks from 0 to 1.
 */
export function evenOrder(x: ArrayLike<number>, y: ArrayLike<number>, reach: ArrayLike<number>, seed: number): Float32Array {
  const n = x.length, first = new Uint32Array(n), key = new Float32Array(n), rank = new Float32Array(n).fill(-1);
  for (let i = 0; i < n; i++) { first[i] = i; key[i] = unit(seed, i); }
  first.sort((a, b) => key[a]! - key[b]!);
  let left: number[] = Array.from(first), done = 0;
  const top = Math.sqrt(n) / 2;
  for (let k = top; left.length && k > .28; k /= Math.SQRT2) {
    // Reaches differ from place to place: one grid for each octave of reach, each point entered in its own.
    const grids = new Map<number, Map<number, number[]>>(), at = (l: number, i: number, j: number) => (i + 40000) * 80001 + j + 40000 + l * 0;
    const octave = (i: number) => Math.ceil(Math.log2(k * reach[i]!));
    const enter = (i: number) => { const l = octave(i), g = 2 ** l, m = grids.get(l) ?? grids.set(l, new Map()).get(l)!, a = at(l, Math.floor(x[i]! / g), Math.floor(y[i]! / g)), c = m.get(a); if (c) c.push(i); else m.set(a, [i]); };
    for (let i = 0; i < n; i++) if (rank[i]! >= 0) enter(i);
    const rest: number[] = [];
    for (const i of left) {
      const r = k * reach[i]!; let free = true;
      for (const [l, m] of grids) { if (!free) break; const g = 2 ** l, s = Math.ceil(r / g); if (s > 6) continue;
        const u = Math.floor(x[i]! / g), v = Math.floor(y[i]! / g);
        for (let b = -s; b <= s && free; b++) for (let a = -s; a <= s && free; a++) for (const o of m.get(at(l, u + a, v + b)) ?? []) {
          const q = Math.min(r, k * reach[o]!); if ((x[o]! - x[i]!) ** 2 + (y[o]! - y[i]!) ** 2 < q * q) { free = false; break; } } }
      if (free) { rank[i] = (done++ + .5) / n; enter(i); } else rest.push(i);
    }
    left = rest;
  }
  for (const i of left) rank[i] = (done++ + .5) / n;
  return rank;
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
