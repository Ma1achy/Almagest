import { BoundedMap } from '../../../../core/memory/cache';
import type { Seconds, UnitInterval } from '../../../../core/units';
import type { VolumeBoundRecord } from '../../../../engine/render/volume/march/layout';
import { passes, type Passing } from '../../../../engine/run/level/passing';

interface Turn { now: VolumeBoundRecord; before?: VolumeBoundRecord; shown: readonly VolumeBoundRecord[]; share: UnitInterval; atS?: Seconds }
export interface Turned { readonly volumes: readonly VolumeBoundRecord[]; readonly share: UnitInterval }

const BILLOWS = 2, MILLION = 1e6;
// source: OURS, both skies lie beside one another in what a chip must bind: as much as the sharpest sky alone takes, and four times that where there is room
const MOST_WORDS = 18 * MILLION, MOST_ROOMY = 4 * MOST_WORDS;
// source: OURS, a sky that has gone stays where it lies if it is small, for to take it out would send the other one anew
const LEFT_LYING = MILLION;
const wordsOf = ({ extras = [] }: VolumeBoundRecord) => extras.reduce((sum, { length }, i) => i === BILLOWS ? sum : sum + length, 0);

const noiseOf = (...skies: readonly VolumeBoundRecord[]) => [...new Set(skies.map(({ extras }) => extras?.[BILLOWS]))].reduce((sum, block) => sum + (block?.length ?? 0), 0);

// source: OURS, one sky passes into the next: each ray draws which of the two it reads, and the share of the one that comes grows over the time of every arrival
export function skyTurns(worlds = 4) {
  const turns = new BoundedMap<string, Turn>(worlds);
  const blocks = new Map<number, NonNullable<VolumeBoundRecord['extras']>[number]>();
  // source: OURS, the block of noise is the same in every sky that has it as fine, so that all of those hold the first one that came
  const withOne = (record: VolumeBoundRecord): VolumeBoundRecord => {
    const own = record.extras?.[BILLOWS];
    if (!own) return record;
    const first = blocks.get(own.length) ?? own;
    blocks.set(own.length, first);
    return first === own ? record : { ...record, extras: record.extras!.map((part, i) => i === BILLOWS ? first : part) };
  };
  const held = new WeakMap<VolumeBoundRecord, VolumeBoundRecord>();
  function one(given: VolumeBoundRecord) {
    const known = held.get(given) ?? withOne(given);
    held.set(given, known);
    return known;
  }
  return {
    of(address: string, given: VolumeBoundRecord, passing: Passing | undefined, roomy: boolean): Turned {
      const record = one(given), turn = turns.get(address);
      if (!turn) {
        turns.set(address, { now: record, shown: [record], share: 1, atS: passing?.nowS });
        return { volumes: [record], share: 1 };
      }
      if (turn.share < 1) turn.share = passes(passing, turn.share, 1, turn.atS);
      // source: OURS, a turn that is under way ends before the next one begins
      if (turn.share === 1 && turn.now !== record) {
        const before = turn.now, fits = noiseOf(before, record) + wordsOf(before) + wordsOf(record) <= (roomy ? MOST_ROOMY : MOST_WORDS);
        turn.now = record;
        turn.before = passing && fits ? before : undefined;
        turn.shown = turn.before ? [{ ...record, turn: 'comes' }, { ...before, turn: 'goes' }] : [record];
        turn.share = turn.before ? passes(passing, 0, 1, passing?.nowS) : 1;
      } else if (turn.share === 1 && turn.before && wordsOf(turn.before) > LEFT_LYING) {
        turn.before = undefined;
        turn.shown = [turn.now];
      }
      turn.atS = passing?.nowS;
      return { volumes: turn.shown, share: turn.share };
    },
  };
}
