import { sayLate } from '../../session/inquiry/survey/kinds';
import type { BareSession } from '../../session/index';
import { usage } from '../verbs.mjs';
import { settled, type Waits } from './settled';

export async function settledOrFail(session: BareSession, waits: Waits, mostMs?: number) {
  const done = await settled(session, waits, mostMs);
  if (!done.ok) usage(`Still late after ${done.error.seconds} s: ${sayLate(done.error.late)}. What was asked is under way; give a longer --within, or stop to see it as it stands`);
}

export async function settledSoFar(session: BareSession, waits: Waits, mostMs?: number): Promise<{ stillLate?: string[] }> {
  const done = await settled(session, waits, mostMs);
  return done.ok ? {} : { stillLate: done.error.late };
}

export async function settledView(session: BareSession, waits: Waits, mostMs?: number, readings = false) {
  if (!session.held) return settled(session, waits, mostMs);
  const { drawHeldView } = await import('./frames/held-view.dev');
  return drawHeldView(session, waits, mostMs, readings);
}
