/**
 * Polar code (Arikan 2009) with list decoding (Tal and Vardy 2015) on log-likelihood ratios (Balatsoukas-Stimming 2015).
 * Which positions carry data follows the polarisation weight, sum of 2^(j/4) over the set bits j of the position.
 * A ratio above 0 speaks for a 0 bit.
 */
const orders = new Map<number, Uint32Array>();
function order(n: number): Uint32Array {
  let o = orders.get(n);
  if (!o) {
    const w = Float64Array.from({ length: n }, (_, i) => { let s = 0; for (let j = 0; i >> j; j++) if (i >> j & 1) s += 2 ** (j / 4); return s; });
    o = Uint32Array.from({ length: n }, (_, i) => i).sort((a, b) => w[b]! - w[a]! || b - a);
    orders.set(n, o);
  }
  return o;
}
function carriers(n: number, k: number): Uint8Array {
  const free = new Uint8Array(n);
  for (const i of order(n).subarray(0, k)) free[i] = 1;
  return free;
}
export function polarEncode(bits: Uint8Array, n: number): Uint8Array {
  const free = carriers(n, bits.length), u = new Uint8Array(n);
  for (let i = 0, j = 0; i < n; i++) if (free[i]) u[i] = bits[j++]!;
  for (let h = 1; h < n; h *= 2) for (let i = 0; i < n; i += 2 * h) for (let j = i; j < i + h; j++) u[j]! ^= u[j + h]!;
  return u;
}

/**
 * Up to `list` guesses at the k bits, likeliest first. `good` is asked about each in turn; the first it accepts is returned.
 */
export function polarDecode(llr: Float32Array, k: number, list: number, good: (bits: Uint8Array) => boolean): Uint8Array | null {
  const n = llr.length, m = Math.log2(n), free = carriers(n, k);
  // Layer s holds pieces of length 2^s. Each path points to one buffer a layer; buffers are shared and copied on write.
  const L = list, P = Array.from({ length: m }, (_, s) => Array.from({ length: L }, () => new Float32Array(1 << s)));
  const C = Array.from({ length: m + 1 }, (_, s) => Array.from({ length: L }, () => new Uint8Array(2 << s)));
  const pAt = Array.from({ length: m }, () => new Int32Array(L)), cAt = Array.from({ length: m + 1 }, () => new Int32Array(L));
  const pUse = Array.from({ length: m }, () => new Int32Array(L)), cUse = Array.from({ length: m + 1 }, () => new Int32Array(L));
  const u = Array.from({ length: L }, () => new Uint8Array(k)), cost = new Float64Array(L);
  let live = 1;
  for (let s = 0; s < m; s++) pUse[s]![0] = 1;
  for (let s = 0; s <= m; s++) cUse[s]![0] = 1;
  /** A buffer of its own for path l; `keep` copies what it held. */
  const own = (at: Int32Array, use: Int32Array, bufs: (Float32Array | Uint8Array)[], l: number, keep: boolean) => {
    const b = at[l]!;
    if (use[b] === 1) return b;
    let f = 0; while (use[f]) f++;
    use[b]!--; use[f] = 1; at[l] = f;
    if (keep) bufs[f]!.set(bufs[b]!);
    return f;
  };
  const cand = new Float64Array(2 * L), idx: number[] = [];
  let done = 0;
  for (let i = 0; i < n; i++) {
    // Ratios: from the highest layer that changes down to the single bit.
    let top = 0; if (i === 0) top = m - 1; else while (!(i >> top & 1)) top++;
    for (let l = 0; l < live; l++) for (let s = top; s >= 0; s--) {
      const size = 1 << s, src = s === m - 1 ? llr : P[s + 1]![pAt[s + 1]![l]!]!;
      const dst = P[s]![own(pAt[s]!, pUse[s]!, P[s]!, l, false)]!;
      if (i >> s & 1) {
        const c = C[s]![cAt[s]![l]!]!;
        for (let j = 0; j < size; j++) dst[j] = src[j + size]! + (c[j] ? -src[j]! : src[j]!);
      } else for (let j = 0; j < size; j++) {
        const a = src[j]!, b = src[j + size]!, x = a < 0 ? -a : a, y = b < 0 ? -b : b, z = x < y ? x : y;
        dst[j] = a < 0 !== b < 0 ? -z : z;
      }
    }
    const right = i & 1;
    const setBit = (l: number, bit: number) => { C[0]![own(cAt[0]!, cUse[0]!, C[0]!, l, true)]![right] = bit; };
    if (!free[i]) for (let l = 0; l < live; l++) { const r = P[0]![pAt[0]![l]!]![0]!; if (r < 0) cost[l]! -= r; setBit(l, 0); }
    else {
      idx.length = 0;
      for (let l = 0; l < live; l++) {
        const r = P[0]![pAt[0]![l]!]![0]!;
        cand[2 * l] = cost[l]! + (r < 0 ? -r : 0); cand[2 * l + 1] = cost[l]! + (r > 0 ? r : 0);
        idx.push(2 * l, 2 * l + 1);
      }
      if (idx.length > L) { idx.sort((a, b) => cand[a]! - cand[b]! || a - b); idx.length = L; }
      const keep = new Uint8Array(L);
      for (const c of idx) keep[c >> 1]! |= 1 << (c & 1);
      const holes: number[] = [];
      for (let l = 0; l < L; l++) if (l >= live) holes.push(l);
        else if (!keep[l]) { for (let s = 0; s < m; s++) pUse[s]![pAt[s]![l]!]!--; for (let s = 0; s <= m; s++) cUse[s]![cAt[s]![l]!]!--; holes.push(l); }
      const was = live;
      for (let l = 0; l < was; l++) {
        const q = keep[l]!;
        if (!q) continue;
        if (q === 3) {
          const f = holes.shift()!;
          for (let s = 0; s < m; s++) { const b = pAt[s]![l]!; pAt[s]![f] = b; pUse[s]![b]!++; }
          for (let s = 0; s <= m; s++) { const b = cAt[s]![l]!; cAt[s]![f] = b; cUse[s]![b]!++; }
          u[f]!.set(u[l]!); u[f]![done] = 1; cost[f] = cand[2 * l + 1]!;
          setBit(f, 1);
          if (f >= live) live = f + 1;
          u[l]![done] = 0; cost[l] = cand[2 * l]!; setBit(l, 0);
        } else { const bit = q === 2 ? 1 : 0; u[l]![done] = bit; cost[l] = cand[2 * l + bit]!; setBit(l, bit); }
      }
      done++;
    }
    // Sums: carried up while a pair is complete.
    if (right) for (let l = 0; l < live; l++) {
      for (let s = 0; s < m && i >> s & 1; s++) {
        const size = 1 << s, c = C[s]![cAt[s]![l]!]!, off = i >> s + 1 & 1 ? 2 * size : 0;
        const d = C[s + 1]![own(cAt[s + 1]!, cUse[s + 1]!, C[s + 1]!, l, true)]!;
        for (let j = 0; j < size; j++) { d[off + j] = c[j]! ^ c[size + j]!; d[off + size + j] = c[size + j]!; }
        if (s + 1 === m) break;
      }
    }
  }
  const rank = Array.from({ length: live }, (_, l) => l).sort((a, b) => cost[a]! - cost[b]!);
  for (const l of rank) if (good(u[l]!)) return u[l]!.slice();
  return null;
}
