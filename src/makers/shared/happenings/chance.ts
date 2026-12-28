import { childOf, draw } from '../../../core/random/chain';
import { streamId, streamOf } from '../../../core/stream';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import { SECOND, steps, window, words, type Moment } from '../../../universe/time/clock';
import { exp } from '../../../core/math/det';
import { MOST_TOLD, type Span } from './record';

export interface Source { readonly key: string; readonly seed: number; readonly ratePerS: number; placeOf(seed: number): Vector3 | undefined }
export interface Drawn { readonly id: string; readonly seed: number; readonly start: Moment; readonly place: Vector3 }

const LONGEST_CELL_S = 2 ** 60;
export function cellStepsFor(ratePerS: number): bigint {
  let lengthS = 1;
  while (lengthS * ratePerS > 1) lengthS /= 2;
  while (2 * lengthS * ratePerS <= 1 && lengthS < LONGEST_CELL_S) lengthS *= 2;
  return lengthS >= 1 ? BigInt(lengthS) * SECOND : steps(lengthS);
}

export function countOf(mean: number, share: number): number {
  let chance = exp(-mean), sum = chance, n = 0;
  while (share >= sum && chance > 0) { n++; chance *= mean / n; sum += chance; }
  return n;
}

const LOW = streamId('happenings.cell-low'), HIGH = streamId('happenings.cell-high');
const cellSeed = (seed: number, cell: bigint): number => { const [low, high] = words(cell); return streamOf(streamOf(seed, LOW, low | 0), HIGH, high | 0); };

export const expectedIn = (sources: readonly Source[], lengthS: number): number => sources.reduce((sum, s) => sum + s.ratePerS * lengthS, 0);

export function* drawnBetween(sources: readonly Source[], { from, to }: Pick<Span, 'from' | 'to'>): Generator<Drawn> {
  for (const source of sources) {
    if (!(source.ratePerS > 0)) continue;
    const length = cellStepsFor(source.ratePerS), mean = source.ratePerS * Number(length) / Number(SECOND);
    for (let cell = window(from, length).number, last = window(to, length).number; cell <= last; cell++) {
      const own = cellSeed(source.seed, cell), many = countOf(mean, draw(own, 'happenings.count'));
      for (let n = 0; n < many; n++) {
        const seed = childOf(own, 'individual', n), start = cell * length + (BigInt(Math.floor(draw(seed, 'happenings.date') * 2 ** 32)) * length >> 32n);
        if (start < from || start >= to) continue;
        const place = source.placeOf(seed);
        if (place) yield { id: `${source.key}/${cell}.${n}`, seed, start, place };
      }
    }
  }
}
export const tooManyFor = (sources: readonly Source[], lengthS: number): number | undefined => {
  const about = expectedIn(sources, lengthS);
  return about > MOST_TOLD ? about : undefined;
};
