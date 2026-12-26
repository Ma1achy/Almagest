/**
 * Smooth grids of whole numbers in few bits: each value is told as its difference from the plane through its three neighbours, by a coder that learns how large those are where the ground is as rough as here
 * (an adaptive range coder; probabilities of 12 bits). One step of the coder stands for one yes or no; the same steps write and read.
 */
const TOP = 2 ** 24, ONE = 4096, RATE = 5, CLASSES = 20, ROUGH = 14;
const model = () => ({ size: new Uint16Array(ROUGH * CLASSES).fill(ONE / 2), sign: new Uint16Array(ROUGH).fill(ONE / 2), high: new Uint16Array(CLASSES * 4).fill(ONE / 2) });
type Step = (p: Uint16Array | null, i: number, bit: number) => number;
/** `v`: the grid, filled as it is read or known when it is written. */
function through(v: Int32Array, wide: number, step: Step): void {
  const m = model();
  for (let i = 0; i < v.length; i++) {
    const x = i % wide, w = x ? v[i - 1]! : i >= wide ? v[i - wide]! : 0, n = i >= wide ? v[i - wide]! : w, nw = x && i >= wide ? v[i - wide - 1]! : n, ne = i >= wide && x < wide - 1 ? v[i - wide + 1]! : n, guess = w + n - nw;
    const nn = i >= 2 * wide ? v[i - 2 * wide]! : n, rough = Math.min(ROUGH - 1, 32 - Math.clz32(Math.abs(ne - 2 * n + nw) + Math.abs(n - nn - (nw - (x && i >= 2 * wide ? v[i - 2 * wide - 1]! : nw))))), d = v[i]! - guess, a = Math.abs(d), c = 32 - Math.clz32(a);
    let k = 0; while (k < CLASSES - 1 && step(m.size, rough * CLASSES + k, c > k ? 1 : 0)) k++;
    if (!k) { v[i] = guess; continue; }
    let r = 1; for (let b = k - 2; b >= 0; b--) { const deep = k - 2 - b; r = 2 * r + step(deep < 2 ? m.high : null, 4 * k + (deep ? 1 + (r & 1) : 0), a >> b & 1); }
    v[i] = step(m.sign, rough, d < 0 ? 1 : 0) ? guess - r : guess + r;
  }
}
export function unpackGrid(bytes: Uint8Array, wide: number, high: number): Int32Array {
  const v = new Int32Array(wide * high); let at = 0, range = 0xffffffff, code = 0; const next = () => bytes[at++] ?? 0;
  for (let i = 0; i < 4; i++) code = (code * 256 + next()) >>> 0;
  through(v, wide, (p, i) => {
    let bit: number;
    if (!p) { range = range >>> 1; bit = code >= range ? 1 : 0; if (bit) code -= range; }
    else { const cut = (range >>> 12) * p[i]!; if (code < cut) { range = cut; p[i]! += (ONE - p[i]!) >> RATE; bit = 0; } else { code -= cut; range -= cut; p[i]! -= p[i]! >> RATE; bit = 1; } }
    while (range < TOP) { range = (range * 256) >>> 0; code = ((code * 256) >>> 0) + next(); }
    return bit;
  });
  return v;
}
/** For the tool that writes such files. */
export function packGrid(values: ArrayLike<number>, wide: number): Uint8Array {
  const out: number[] = []; let low = 0, range = 0xffffffff, cache = 0, held = 1;
  const shift = () => { if (low < 0xff000000 || low > 0xffffffff) { const carry = low > 0xffffffff ? 1 : 0; let c = cache; do { out.push(c + carry & 255); c = 255; } while (--held); cache = Math.floor(low / TOP) & 255; } held++; low = low % TOP * 256; };
  through(Int32Array.from(values), wide, (p, i, bit) => {
    if (!p) { range = range >>> 1; if (bit) low += range; }
    else { const cut = (range >>> 12) * p[i]!; if (!bit) { range = cut; p[i]! += (ONE - p[i]!) >> RATE; } else { low += cut; range -= cut; p[i]! -= p[i]! >> RATE; } }
    while (range < TOP) { range = (range * 256) >>> 0; shift(); }
    return bit;
  });
  for (let i = 0; i < 5; i++) shift();
  return Uint8Array.from(out.slice(1));
}
