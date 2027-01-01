import { log2, two } from '../../../core/math/det';
import { madeRecord } from '../../../core/loading/maker-request';
import { BoundedMap } from '../../../core/memory/cache';
import { phase, rate, type Moment } from '../../../universe/time/clock';
import { answer, seaCore } from './core';

// source: OURS, lengths from two kilometres to three centimetres, the longest of each octave
export const OCTAVES = 16;
// source: OURS, waves over two metres are drawn as heights and may break; shorter ones as slopes alone
export const LONG_OCTAVES = 10;
const LONGEST_M = 1024, EARTH_MS2 = 9.81, SEED = 5;
// source: Donelan, Hamilton and Hui 1985 with the tail of Banner 1990, sech^2(beta angle): the waves at the peak and the swell run nearly together, the shorter ones every way
export const BROAD_BETA = 1.1, NARROW_BETA = 2.8;
// source: OURS, twelve days, after which the waves begin anew
const TURN_S = 2 ** 20;

export interface Liquid { readonly gravityMS2: number; readonly tensionM3S2: number }
export interface OctaveTiles {
  readonly rows: Float32Array<ArrayBuffer>;
  readonly held: number;
}

// source: OURS, waves of one wind are as much longer as gravity is weaker, by whole octaves so that patches keep their places
export function longestM(gravityMS2: number, octave: number): number {
  const longer = Math.min(3, Math.max(-2, Math.round(log2(EARTH_MS2 / gravityMS2))));
  return LONGEST_M * two(longer - octave);
}

export const octaveBit = (octave: number, narrow: boolean) => 1 << (narrow ? OCTAVES + octave : octave);

const made = new BoundedMap<string, Float32Array<ArrayBuffer>>(64);
function tile({ gravityMS2, tensionM3S2 }: Liquid, octave: number, narrow: boolean, at: Moment) {
  return made.getOrMake([gravityMS2, tensionM3S2, octave, narrow, at].join('/'), () => seaCore.ask(core => {
    madeRecord(core.octave(longestM(gravityMS2, octave), narrow ? NARROW_BETA : BROAD_BETA, gravityMS2, tensionM3S2,
      SEED + 2 * octave + Number(narrow), TURN_S * phase(at, rate(TURN_S)), Number(octave < LONG_OCTAVES)), 'sea waves');
    return answer(core);
  }));
}

export function octaveTiles(liquid: Liquid, asked: number, at: Moment): OctaveTiles {
  const kinds = OCTAVES + LONG_OCTAVES, tiles: (Float32Array | undefined)[] = [];
  let words = 4 * kinds;
  for (let i = 0; i < kinds; i++) {
    const texels = asked >>> i & 1 ? tile(liquid, i % OCTAVES, i >= OCTAVES, at) : undefined;
    tiles.push(texels);
    words += texels?.length ?? 0;
  }
  const rows = new Float32Array(words);
  let from = 4 * kinds;
  tiles.forEach((texels, i) => {
    rows.set([texels ? from / 4 : 0, i % OCTAVES < LONG_OCTAVES ? 4 : 1, longestM(liquid.gravityMS2, i % OCTAVES), 0], 4 * i);
    if (!texels) return;
    rows.set(texels, from);
    from += texels.length;
  });
  return { rows, held: asked };
}
