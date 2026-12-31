import { drawsByProcessor } from '../../engine/render/gpu/processor';
import { failed, succeeded, type Result } from '../../core/result';
import type { Refusal } from '../../engine/render/gpu/recovery/faults';
import type { BareSession } from '../../session/index';

export interface Waits {
  rays?: number;
  doctorProgress?(step: { id: string; index: number; total: number; ms?: number }): void;
  measureHeap?: import('../../session/plug/contract').Live['measureHeap']; turn?(): Promise<void>; pending?(): readonly string[]; findProgress?: import('../../session/plug/contract').VerbAsk['findProgress'] }
export interface Late { kind: 'late'; late: string[]; seconds: number }

interface OnDevice { gpu?: { adapter?: { info?: { architecture: string } } } }
const onProcessor = ({ gpu }: OnDevice) => drawsByProcessor(gpu?.adapter?.info);

const nextFrame = () => new Promise<void>(done => { requestAnimationFrame(() => done()); });
export const turnOf = (waits: Waits) => (waits.turn ?? nextFrame)();

// source: OURS, the first words of a validation error name the thing refused
export const sayRefusal = ({ frames, why }: Refusal) => `the frame itself: the device has refused ${frames}, so the picture stands still. ${why.slice(0, 300)}`;

const enoughRays = (session: BareSession, waits: Waits) => waits.rays ?? (onProcessor(session) ? 1 : Infinity);

export function lateness(session: BareSession, rays = Infinity, since = 0) {
  const flat = session.flat;
  if (!flat?.answer) return { busy: true, late: ['the first picture'] };
  const late = [...flat.answer.reading.late];
  const { refusal } = session.gpu.faults;
  if (refusal) late.unshift(sayRefusal(refusal));
  // source: OURS, light that refines itself keeps the page late and changed to its last round, and a change of the eye starts the rounds again
  if (flat.numbers.lightRounds - since >= rays) return { busy: flat.choosing || flat.adapting, late };
  if (flat.numbers.late && !late.length) late.push('picture work');
  return { busy: flat.waiting || session.changed && !session.uncapped, late };
}

// source: OURS, rays gathered while matter was still on its way went through its coarser maps, and the round that was under way when it came did in part: those rounds do not count
export function countedFrom({ flat }: BareSession, since: number): number {
  if (!flat?.answer) return 0;
  const { lightRounds, lightRaysSent } = flat.numbers;
  if (!flat.answer.reading.late.length) return lightRounds < since - 1 ? 0 : since;
  return lightRaysSent > 0 ? lightRounds + 1 : 0;
}

// source: OURS, three turns of the program with nothing to do, so that an answer on its way between two threads is not missed
const STILL_TURNS = 3;

// source: OURS, on the test Mac a picture in SwiftShader comes about once in three seconds, one on the chip in a fortieth
export const patienceMs = (session: OnDevice) => onProcessor(session) ? 300_000 : 30_000;

export async function settled(session: BareSession, waits: Waits, mostMs = patienceMs(session)): Promise<Result<true, Late>> {
  const began = performance.now();
  for (let still = 0, since = 0;;) {
    await turnOf(waits);
    since = countedFrom(session, since);
    const { busy, late } = lateness(session, enoughRays(session, waits), since);
    still = busy || late.length ? 0 : still + 1;
    if (still >= STILL_TURNS) return succeeded(true);
    if (performance.now() - began >= mostMs) {
      const pending = waits.pending?.() ?? [];
      const reasons = [...late, ...pending];
      return failed({ kind: 'late', late: reasons.length ? reasons : ['the page frame'], seconds: mostMs / 1000 });
    }
  }
}

