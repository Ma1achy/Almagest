import { name } from '../placement/chance';
import { shares, TONES, WAYS, type Look } from './records';

export const LEVEL_LOW = -30, LEVELS = 128;
export const ANCHOR_WORDS = 8;
export const HEAD_WORDS = 36;
export const UNIFORM_WORDS = HEAD_WORDS + WAYS * TONES;

export interface Seen {
  readonly width: number;
  readonly height: number;
  readonly focalPx: number;
  readonly nearM: number;
  readonly rows: ArrayLike<number>;
  readonly eyeM: readonly [number, number, number];
  readonly address: string;
}

export const seedOf = (address: string) => {
  let seed = name(0x44726177);
  for (let i = 0; i < address.length; i++) seed = name(seed, address.charCodeAt(i));
  return seed;
};

export function anchorsOf(eyeM: Seen['eyeM'], out = new Float32Array(new ArrayBuffer(4 * ANCHOR_WORDS * LEVELS))) {
  const words = new Uint32Array(out.buffer), two = 4294967296;
  for (let k = 0; k < LEVELS; k++) {
    const size = 2 ** (LEVEL_LOW + k);
    for (let i = 0; i < 3; i++) {
      const q = eyeM[i]! / size, cell = Math.floor(q);
      words[ANCHOR_WORDS * k + i] = ((cell % two) + two) % two;
      out[ANCHOR_WORDS * k + 4 + i] = q - cell;
    }
  }
  return out;
}

export function uniformsOf(seen: Seen, look: Look, out = new Float32Array(new ArrayBuffer(4 * UNIFORM_WORDS))) {
  const { rows: r, width, height } = seen, { paper, ink, hatch, dry } = look;
  out.set([r[0]!, r[1]!, r[2]!, seen.focalPx, r[3]!, r[4]!, r[5]!, width / 2, r[6]!, r[7]!, r[8]!, height / 2]);
  new Uint32Array(out.buffer).set([seedOf(seen.address), hatch.ways, look.washes, LEVEL_LOW >>> 0], 12);
  out.set([
    ink.spacingPx, hatch.halfLengthPx, hatch.halfWidthPx, ink.alpha,
    ink.ownColour, ink.edges, dry?.tooth ?? 0, seen.nearM,
    ...paper.ink, paper.grain,
    ...paper.field, paper.vignette,
    width, height, Number(paper.blend === 'soft-light'), 0,
  ], 16);
  out.set(shares(look), HEAD_WORDS);
  return out;
}
