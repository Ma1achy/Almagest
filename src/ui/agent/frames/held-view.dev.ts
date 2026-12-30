import { failed, succeeded, type Result } from '../../../core/result';
import { BareLook } from '../../../session/views/index.dev';
import type { BareSession } from '../../../session/index';
import { patienceMs, turnOf, type Late, type Waits } from '../settled';
import { rememberHold } from './data.gpu';

export async function drawHeldView(session: BareSession, waits: Waits, mostMs = patienceMs(session),
  readings = false): Promise<Result<true, Late>> {
  const flat = session.flat;
  const late = failed<Late>({ kind: 'late', late: ['the held view'], seconds: mostMs / 1000 });
  if (!flat) return late;
  if (readings) session.look ??= new BareLook(session);
  const end = performance.now() + mostMs;
  let before = flat.host.stats.frame;
  const answer = flat.answer, requests = flat.numbers.requests;
  session.drawingHeldView = true;
  flat.host.redraw();
  session.markDirty();
  try {
    do {
      await turnOf(waits);
      if (session.look?.waiting || flat.host.lightWaiting) {
        before = flat.host.stats.frame;
      } else if (flat.host.stats.frame > before && (flat.answer !== answer || !flat.choosing && flat.numbers.requests === requests)) {
        rememberHold(session, !!flat.answer?.reading.made);
        return succeeded(true);
      }
    } while (session.held && performance.now() < end);
    return late;
  } finally {
    session.drawingHeldView = false;
  }
}
