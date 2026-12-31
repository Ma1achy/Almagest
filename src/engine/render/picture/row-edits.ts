import { FRAME_POINT_WORDS, WEB_POINT_FLAG, type RowEdits, type RowRun } from './contract';

const TURNS_KEPT = 64;
const UNIT_WORD = 8, FLAGS_WORD = 10, REACH_WORD = 11;
const VEC4S = FRAME_POINT_WORDS / 4;

export const editsAnew = (turn = 1): RowEdits => ({ since: turn, turn, runs: [] });

export function editsAfter(had: RowEdits, runs: readonly RowRun[]): RowEdits {
  const turn = had.turn + 1, since = Math.max(had.since, turn - TURNS_KEPT);
  return { since, turn, runs: [...had.runs.filter(run => run.turn > since), ...runs.map(run => ({ ...run, turn }))] };
}

export const editsInVec4s = ({ since, turn, runs }: RowEdits, before: number): RowEdits =>
  ({ since, turn, runs: runs.map(run => ({ turn: run.turn, first: before + run.first * VEC4S, count: run.count * VEC4S })) });

// source: OURS, web_outside in web/spectrum.wgsl passes over a point whose light reaches no distance
export function emptyPoint(data: Float32Array, words: Uint32Array, at: number): void {
  data.fill(0, at, at + FRAME_POINT_WORDS);
  data[at + UNIT_WORD] = 1;
  words[at + FLAGS_WORD] = WEB_POINT_FLAG | 1;
  data[at + REACH_WORD] = 0;
}
