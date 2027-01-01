import { madeHere } from '../workers/page-thread';
import { profileMs } from './profile';

export interface DearWork { readonly what: string; readonly key: string; readonly ms: number }

// source: engine/run/jobs/queue.ts DEAR_MS, work worth keeping
const LEAST_MS = 20;
const MOST = 256;
let done: DearWork[] = [];

export function* dearSteps<T>(what: string, key: string, work: Generator<void, T>): Generator<void, T> {
  for (let ms = 0;;) {
    const startMs = profileMs(), step = work.next();
    ms += profileMs() - startMs;
    if (step.done) {
      madeHere(what, key, ms);
      if (ms >= LEAST_MS && done.length < MOST) done.push({ what, key, ms });
      return step.value;
    }
    yield;
  }
}

export function dearly<T>(what: string, key: string, make: () => T): T {
  const startMs = profileMs(), made = make(), ms = profileMs() - startMs;
  madeHere(what, key, ms);
  if (ms >= LEAST_MS && done.length < MOST) done.push({ what, key, ms });
  return made;
}

export function tellDear(): readonly DearWork[] {
  const told = done;
  if (told.length) done = [];
  return told;
}

export interface MadeAgain { what: string; key: string; times: number; ms: number; by: string[] }
export function madeAgain(all: readonly (DearWork & { by: string })[]): MadeAgain[] {
  const found = new Map<string, MadeAgain>();
  for (const { what, key, ms, by } of all) {
    const name = what + ' ' + key, had = found.get(name);
    if (had) { had.times++; had.ms += ms; had.by.push(by); }
    else found.set(name, { what, key, times: 1, ms: 0, by: [by] });
  }
  return [...found.values()].filter(({ times }) => times > 1).sort((a, b) => b.ms - a.ms);
}
