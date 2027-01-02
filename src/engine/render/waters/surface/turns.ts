import type { Strip } from '../../things/hits/strips';
import { WORKGROUP_2D } from '../../picture/work-bounds';

// source: OURS, reckoned from 60 measured views of the page's own sea: after one stretch of every ray, passes that each give out one share over all of the water still want none or one in the middle view, .08 of the first ones in nine of ten and 1.44 in the worst
const LATER = 2;
// source: OURS, ESTIMATE, so much more than the picture before needed, for a wave that comes nearer wants more looks in each
const MORE = 0.25, LEAST_MORE = 2;
// source: OURS, ESTIMATE, a picture whose first passes are more or fewer by over a quarter is another view, and what the one before needed says nothing of it
const LIKE = 0.25;
export const CALL_WORDS = 4;

export interface Turn { readonly call: number; readonly claims: readonly number[]; readonly calls: number }
export interface Searched { readonly frame: number; readonly firsts: number; readonly over: Strip | undefined }
export interface Turns { readonly words: Uint32Array<ArrayBuffer>; readonly waters: readonly { readonly frame: number; readonly firsts: number; readonly calls: number; readonly turns: readonly Turn[] }[]; readonly left: number }
export interface Needed { readonly left: number; readonly waters: readonly { readonly frame: number; readonly firsts: number; readonly later: number }[] }

// source: OURS, later passes go in groups of one, two, four and so on, each group sent out by what the one before left, and the last pass alone, so that it counts each ray that it leaves once
function groupsOf(passes: number): number[] {
  const groups: number[] = [];
  for (let rest = passes - 1, many = 1; rest > 0; rest -= many, many *= 2) groups.push(Math.min(many, rest));
  return passes > 0 ? [...groups, 1] : [];
}

// source: OURS, what the picture before needed and a quarter more, for a pass that is recorded costs the processor even if it is not sent out; all of them where no picture says how many, or the one before had too few
export function laterPasses({ frame, firsts, over }: Searched, before: Needed | undefined): number {
  const most = over ? Math.ceil(LATER * firsts) : 0, same = before?.waters.find(water => water.frame === frame);
  if (!before || !same || before.left > 0 || Math.abs(same.firsts - firsts) > LIKE * same.firsts) return most;
  return Math.min(most, same.later + Math.max(LEAST_MORE, Math.ceil(MORE * same.later)));
}

export function planTurns(waters: readonly Searched[], before?: Needed): Turns {
  const groups = waters.map(water => groupsOf(laterPasses(water, before))), calls = groups.reduce((sum, { length }) => sum + length, 1), last = CALL_WORDS * (calls - 1);
  const words = new Uint32Array(CALL_WORDS * calls + groups.flat().reduce((sum, passes) => sum + passes, 0));
  let call = 0, claim = CALL_WORDS * calls;
  return { words, waters: waters.map(({ frame, firsts, over }, w) => {
    const first = CALL_WORDS * call, own = groups[w]!, turns = own.map((passes, g): Turn => {
      const at = CALL_WORDS * call++;
      words.set([Math.ceil((over?.wide ?? 0) / WORKGROUP_2D), Math.ceil((over?.rowCount ?? 0) / WORKGROUP_2D)], at);
      return { call: at, claims: Array.from({ length: passes }, () => claim++), calls: g < own.length - 1 ? at + CALL_WORDS : last };
    });
    return { frame, firsts, calls: first, turns };
  }), left: last + CALL_WORDS - 1 };
}

// source: OURS, a later pass was needed if a ray asked it for looks
export function neededOf({ waters, left }: Turns, counts: Uint32Array): Needed {
  return { left: counts[left]!, waters: waters.map(({ frame, firsts, turns }) => ({ frame, firsts, later: turns.flatMap(({ claims }) => claims).reduce((later, word, i) => counts[word]! > 0 ? i + 1 : later, 0) })) };
}
