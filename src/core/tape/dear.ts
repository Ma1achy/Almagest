import { madeHere } from '../workers/page-thread';
import { piecePart } from './pieces';
import { profileMs } from './profile';

export interface DearWork { readonly what: string; readonly key: string; readonly ms: number; readonly bytes?: number }

// source: engine/run/jobs/queue.ts DEAR_MS, work worth keeping
const LEAST_MS = 20;
const MOST = 256;
let done: DearWork[] = [];

function took(what: string, key: string, ms: number) {
  madeHere(what, key, ms);
  piecePart(what, ms);
  if (ms >= LEAST_MS && done.length < MOST) done.push({ what, key, ms });
}

export function dearly<T>(what: string, key: string, make: () => T): T {
  const startMs = profileMs(), made = make();
  took(what, key, profileMs() - startMs);
  return made;
}

// source: OURS, a wait inside a piece of work, for code, for news or for another thread; its hand may do other work meanwhile
export async function dearWait<T>(what: string, key: string, wait: Promise<T>): Promise<T> {
  const startMs = profileMs(), got = await wait, ms = profileMs() - startMs;
  if (ms >= LEAST_MS && done.length < MOST) done.push({ what: WAIT + what, key, ms });
  return got;
}
export const WAIT = 'wait for ';

export function* dearSteps<T>(what: string, key: string, work: Generator<void, T>): Generator<void, T> {
  for (let ms = 0;;) {
    const startMs = profileMs(), step = work.next();
    ms += profileMs() - startMs;
    if (step.done) { took(what, key, ms); return step.value; }
    yield;
  }
}

export function tellDear(): readonly DearWork[] {
  const told = done;
  if (told.length) done = [];
  return told;
}

export const CODE = 'code';
type Fetched = Pick<PerformanceResourceTiming, 'name' | 'startTime' | 'responseEnd' | 'decodedBodySize'>;
// source: a low jump to the Moon on the chip (2 January 2027), 1.5 s of a hand went into code that no tool told of. What is measured is the way from the first file asked for to the last one there; to read and run it comes on top
export function codeIn(files: readonly Fetched[], beside = ''): DearWork | undefined {
  const scripts = files.filter(({ name }) => /\.[mc]?[jt]s(\?|$)/.test(name));
  if (!scripts.length) return;
  const fromMs = Math.min(...scripts.map(({ startTime }) => startTime)), untilMs = Math.max(...scripts.map(({ responseEnd }) => responseEnd));
  return { what: CODE, key: beside, ms: untilMs - fromMs, bytes: scripts.reduce((sum, { decodedBodySize }) => sum + decodedBodySize, 0) };
}
export function tellCode(beside?: string): DearWork | undefined {
  const told = codeIn(performance.getEntriesByType('resource') as PerformanceResourceTiming[], beside);
  performance.clearResourceTimings();
  return told;
}

export interface MadeAgain { what: string; key: string; times: number; ms: number; by: string[] }
export function madeAgain(all: readonly (DearWork & { by: string })[]): MadeAgain[] {
  const found = new Map<string, MadeAgain>();
  for (const { what, key, ms, by } of all) {
    if (what === CODE || what.startsWith(WAIT)) continue;
    const name = what + ' ' + key, had = found.get(name);
    if (had) { had.times++; had.ms += ms; had.by.push(by); }
    else found.set(name, { what, key, times: 1, ms: 0, by: [by] });
  }
  return [...found.values()].filter(({ times }) => times > 1).sort((a, b) => b.ms - a.ms);
}
