/**
 * The hidden mark's pattern: one square tile, repeated over the whole picture. It is a sum of waves that fit the tile a whole
 * number of times. Some waves are known beforehand (pilots: they show scale, turn, mirror, shift and bend); the others carry
 * coded bits, two a wave (its cosine and its sine part). Nothing here may ever change once pictures are in the world: a new
 * layout needs a new seed for its pilots, so that a reader can tell the two apart.
 */
import { shuffled, chance } from './bits';
import { polarEncode } from './read/polar';

export const TILE = 128;          // cells of the reader's grid along one tile
export const RMIN = 10, RMAX = 50;
export const PILOTS = 96;
/** Amplitude of a pilot against a data wave. */
export const PILOT_GAIN = 3.1;

export interface LayerSpace { name: 'core' | 'view' | 'edits'; n: number; copies: number }
/** Length of each layer's code word and how often it is sent in one tile. */
export const SPACE = { core: { n: 2048, copies: 2 }, view: { n: 1024, copies: 2 }, edits: { n: 1024, copies: 1 } } as const;

/** Waves (k, l) of the upper half plane: l > 0, or l = 0 and k > 0. */
export interface Layout {
  pilotK: Int16Array; pilotL: Int16Array; /** Phase of each pilot in quarter turns. */ pilotQ: Uint8Array;
  dataK: Int16Array; dataL: Int16Array;
  /** For code letter i of a layer: the places (2 x wave + part) that send it, `copies` in a row. */
  core: Uint32Array; view: Uint32Array; edits: Uint32Array;
}
let made: Layout | undefined;
export function layout(): Layout {
  if (made) return made;
  const all: [number, number][] = [];
  for (let l = 0; l <= RMAX; l++) for (let k = -RMAX; k <= RMAX; k++) {
    const r = Math.hypot(k, l);
    if (r >= RMIN && r <= RMAX && (l > 0 || k > 0)) all.push([k, l]);
  }
  // Pilots: spread evenly over angle and radius by a low-discrepancy sequence, never two side by side.
  const taken = new Set<number>(), pk: number[] = [], pl: number[] = [], pq: number[] = [];
  const next = chance(0x526f7365);
  for (let i = 0; pk.length < PILOTS; i++) {
    const a = Math.PI * ((i * 0.7548776662466927 + next() / 2 ** 32 * .15) % 1), q = (i * 0.5698402909980532 + .5) % 1;
    const r = RMIN + 1.5 + (RMAX - 7 - RMIN) * q ** .8, k = Math.round(r * Math.cos(a)), l = Math.round(r * Math.sin(a));
    if (l < 0 || l === 0 && k <= 0) continue;
    let near = false;
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) near ||= taken.has((l + y) * 1024 + k + x);
    if (near) continue;
    taken.add(l * 1024 + k); pk.push(k); pl.push(l); pq.push(next() >>> 30);
  }
  const data = all.filter(([k, l]) => !taken.has(l * 1024 + k)), places = data.length * 2;
  const mixed = shuffled(places, 0x67a1);
  let at = 0;
  const share = (n: number, copies: number) => {
    const part = mixed.slice(at, at + n * copies); at += n * copies;
    return part;
  };
  made = { pilotK: Int16Array.from(pk), pilotL: Int16Array.from(pl), pilotQ: Uint8Array.from(pq),
    dataK: Int16Array.from(data, d => d[0]), dataL: Int16Array.from(data, d => d[1]),
    core: share(2048, 2), view: share(1024, 2), edits: share(1024, 1) };
  return made;
}

/** Strength of a wave by its radius: the eye sees the short ones less, scaling and compression spare the long ones. */
export const shape = (r: number) => .8 + .4 * (r - RMIN) / (RMAX - RMIN);

/** Coded letters (0/1) of the three layers as amplitudes on every wave: real and imaginary parts, RMAX + 1 rows of 2 RMAX + 1. */
export function spectrum(words: { core: Uint8Array; view: Uint8Array; edits: Uint8Array }): { re: Float32Array; im: Float32Array } {
  const L = layout(), wide = 2 * RMAX + 1, re = new Float32Array(wide * (RMAX + 1)), im = new Float32Array(re.length);
  const at = (k: number, l: number) => l * wide + k + RMAX;
  for (let i = 0; i < PILOTS; i++) {
    const k = L.pilotK[i]!, l = L.pilotL[i]!, a = PILOT_GAIN * Math.SQRT2 * shape(Math.hypot(k, l)), q = L.pilotQ[i]!;
    re[at(k, l)] = q === 0 ? a : q === 2 ? -a : 0; im[at(k, l)] = q === 1 ? a : q === 3 ? -a : 0;
  }
  const put = (places: Uint32Array, word: Uint8Array) => places.forEach((p, i) => {
    const w = p >> 1, k = L.dataK[w]!, l = L.dataL[w]!, v = (word[i % word.length] ? -1 : 1) * shape(Math.hypot(k, l));
    (p & 1 ? im : re)[at(k, l)] = v;
  });
  put(L.core, words.core); put(L.view, words.view); put(L.edits, words.edits);
  return { re, im };
}
/** The tile drawn with `size` pixels a side, mean square 1. Wave (k, l) with value v adds Re v exp(2 pi i (k x + l y) / size), x and y at the pixels' middles. */
export function drawTile(s: { re: Float32Array; im: Float32Array }, size: number): Float32Array {
  const wide = 2 * RMAX + 1, out = new Float32Array(size * size);
  const two = 2 * size, c = Float64Array.from({ length: two }, (_, i) => Math.cos(Math.PI * i / size)), sn = Float64Array.from({ length: two }, (_, i) => Math.sin(Math.PI * i / size));
  const gr = new Float64Array(wide), gi = new Float64Array(wide);
  let sum = 0;
  for (let y = 0; y < size; y++) {
    gr.fill(0); gi.fill(0);
    for (let l = 0; l <= RMAX; l++) {
      const j = l * (2 * y + 1) % two, C = c[j]!, S = sn[j]!, o = l * wide;
      for (let k = 0; k < wide; k++) { const a = s.re[o + k]!, b = s.im[o + k]!; gr[k]! += a * C - b * S; gi[k]! += a * S + b * C; }
    }
    // Re of the sum over k, folded onto k >= 0.
    const row = out.subarray(y * size, y * size + size);
    for (let k = 0; k <= RMAX; k++) {
      const a = k ? gr[RMAX + k]! + gr[RMAX - k]! : gr[RMAX]!, b = k ? gi[RMAX + k]! - gi[RMAX - k]! : 0;
      let q = k;
      for (let x = 0; x < size; x++) { row[x]! += a * c[q]! - b * sn[q]!; q += 2 * k; if (q >= two) q -= two; }
    }
    for (let x = 0; x < size; x++) sum += row[x]! * row[x]!;
  }
  const g = 1 / Math.sqrt(sum / out.length);
  for (let i = 0; i < out.length; i++) out[i]! *= g;
  return out;
}

/** Places for letters in one tile: two on every data wave. */
export const tilePlaces = () => layout().dataK.length * 2;
export type LayerName = keyof typeof SPACE;
/** Bytes of each layer that ride in the hidden mark, checks left out. The core has two sizes; the reader tries both. */
export const ROOM = { core: [60, 84], view: [36], edits: [40] } as const;
const SCRAMBLE = { core: 0x11c0, view: 0x22c1, edits: 0x33c2 };
export const toBits = (b: Uint8Array) => Uint8Array.from({ length: b.length * 8 }, (_, i) => b[i >> 3]! >> (7 - (i & 7)) & 1);
export const toBytes = (b: Uint8Array) => { const o = new Uint8Array(b.length / 8); b.forEach((v, i) => { if (v) o[i >> 3]! |= 128 >> (i & 7); }); return o; };
/** Bits, checks already appended, mixed with a fixed stream so that an empty picture is never a code word of zeros. */
export function scramble(bits: Uint8Array, layer: LayerName): Uint8Array {
  const next = chance(SCRAMBLE[layer] + bits.length);
  return bits.map(b => b ^ next() >>> 31);
}
export const encodeLayer = (bytes: Uint8Array, layer: LayerName) => polarEncode(scramble(toBits(bytes), layer), SPACE[layer].n);
