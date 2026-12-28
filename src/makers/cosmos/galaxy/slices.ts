import { profileMs } from '../../../core/tape/profile';
import { nextTurn } from '../../../core/workers/turn';
// source: 4 ms page budget, reserving half for the last step and the handoff.
export const SLICE_MS = 2;
export const breath = nextTurn;
export async function inSlices<T>(work: Generator<void, T>, ms = SLICE_MS): Promise<T> {
  for (;;) {
    const end = profileMs() + ms;
    do { const step = work.next(); if (step.done) return step.value; } while (profileMs() < end);
    await breath();
  }
}
export function atOnce<T>(work: Generator<void, T>): T { for (;;) { const step = work.next(); if (step.done) return step.value; } }
