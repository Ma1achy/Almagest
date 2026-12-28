import { readFileSync } from 'node:fs';
import { firstDots } from '../../../../../src/engine/render/drawn/lines/dots';
import type { FirstSheets } from '../../../../../src/engine/render/drawn/lines/galaxy/scene';

const read = (f: string) => JSON.parse(readFileSync(new URL("../../../../../" + f, import.meta.url), 'utf8'));
export const drawn = (n: string) => read(`public/drawn/${n}.json`),
  whole = (n: string) => read(`assets/drawings/${n}.json`);
export const sheets = { strokes: drawn('strokes'), penlines: drawn('penlines'), dots: firstDots(drawn('dots')), cores: drawn('cores'), sketches: drawn('sketches') } as FirstSheets;

export function bitmapSheets() {
  return {
    dots: whole('bitmap/dots'),
    knots: { count: whole('bitmap/knots').n },
    stars: { count: whole('bitmap/stars').n },
    cores: whole('bitmap/cores'),
    strokes: whole('bitmap/strokes'),
  };
}

export function hash(xs: number[]) {
  let h = 2166136261;
  for (const v of new Uint32Array(Float32Array.from(xs).buffer)) h = Math.imul(h ^ v, 16777619) >>> 0;
  return h;
}
