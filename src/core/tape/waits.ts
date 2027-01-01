import { profileMs } from './profile';

export interface Wait { readonly what: string; readonly fromMs: number; toMs?: number }

// source: OURS, far more than the steps of one arrival
const MOST = 256;
let startMs = 0, rows: Wait[] | undefined;
const open = (what: string) => rows?.find(row => row.what === what && row.toMs === undefined);

export function watchWaits(): void { startMs = profileMs(); rows = []; }

function begin(what: string): Wait | undefined {
  if (!rows || rows.length >= MOST) return;
  const row: Wait = { what, fromMs: profileMs() - startMs };
  rows.push(row);
  return row;
}

// source: OURS, what is waited for before any job is asked stands in no queue, so whoever waits says it
export function waited<T>(what: string, answer: Promise<T>): Promise<T> {
  const row = begin(what), fromMs = startMs;
  return row ? answer.finally(() => { row.toMs = profileMs() - fromMs; }) : answer;
}

export function waitsFor(what: string, still: boolean): void {
  if (!rows) return;
  const row = open(what);
  if (still && !row) begin(what);
  else if (!still && row) row.toMs = profileMs() - startMs;
}

export function tellWaits(): readonly Wait[] { return rows?.map(row => ({ ...row })) ?? []; }
