import { failed, succeeded, type Result } from '../../core/result';
import type { BareSession } from '../../session/index';
import { usage } from '../verbs.mjs';

export interface Waits { measureHeap?: import('../../session/plug/contract').Live['measureHeap']; turn?(): Promise<void>; pending?(): readonly string[] }
export interface Late { kind: 'late'; late: string[]; seconds: number }

const nextFrame = () => new Promise<void>(done => { requestAnimationFrame(() => done()); });
export const turnOf = (waits: Waits) => (waits.turn ?? nextFrame)();

export function lateness(session: BareSession) {
  const flat = session.flat;
  if (!flat?.answer) return { busy: true, late: ['the first picture'] };
  const late = [...flat.answer.reading.late];
  if (flat.numbers.late && !late.length) late.push('picture work');
  return { busy: flat.waiting || session.changed && !session.uncapped, late };
}

// source: OURS, three turns of the program with nothing to do, so that an answer on its way between two threads is not missed
const STILL_TURNS = 3;

// source: OURS, on the test Mac a picture in SwiftShader comes about once in three seconds, one on the chip in a fortieth
const patienceMs = ({ gpu }: { gpu?: { adapter?: { info?: { architecture: string } } } }) => gpu?.adapter?.info?.architecture === 'swiftshader' ? 300_000 : 30_000;

export async function settled(session: BareSession, waits: Waits, mostMs = patienceMs(session)): Promise<Result<true, Late>> {
  const began = performance.now();
  for (let still = 0;;) {
    await turnOf(waits);
    const { busy, late } = lateness(session);
    still = busy || late.length ? 0 : still + 1;
    if (still >= STILL_TURNS) return succeeded(true);
    if (performance.now() - began >= mostMs) {
      const pending = waits.pending?.() ?? [];
      const reasons = [...late, ...pending];
      return failed({ kind: 'late', late: reasons.length ? reasons : ['the page frame'], seconds: mostMs / 1000 });
    }
  }
}

export async function settledOrFail(session: BareSession, waits: Waits, mostMs?: number) {
  const done = await settled(session, waits, mostMs);
  if (!done.ok) usage(`Still late after ${done.error.seconds} s: ${done.error.late.slice(0, 16).join(', ')}. What was asked is under way; give a longer --within, or stop to see it as it stands`);
}

export async function settledSoFar(session: BareSession, waits: Waits, mostMs?: number): Promise<{ stillLate?: string[] }> {
  const done = await settled(session, waits, mostMs);
  return done.ok ? {} : { stillLate: done.error.late.slice(0, 16) };
}
