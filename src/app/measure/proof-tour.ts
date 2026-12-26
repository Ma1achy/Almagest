import type { Picture } from './picture';
import type { RendererSession } from '../../session/renderer-session';
import { Missing, PROOFS, type Result } from './proof';
import { readings } from './proof-live';
import { checkedPixels } from './proof-counters';
import { RENDERING } from './proof-paths';
import { rendering, type Save } from './proof-render';
import { Visit } from './proof-session';

export const TOUR = [...PROOFS, ...RENDERING];
interface Options {
  signal?: AbortSignal;
  only?: string;
  widthPx?: number;
  note?(text: string): void;
  result?(row: Result): void | Promise<void>;
  review?(): Promise<void>;
  save?: Save;
}
export async function runTour(session: RendererSession, canvas: HTMLCanvasElement, options: Options = {}) {
  const rows: Result[] = [], signal = options.signal ?? new AbortController().signal;
  let title = '';
  let visit: Visit;
  try {
    visit = new Visit(session, canvas, signal, options.widthPx ?? 256, message => options.note?.(title + message));
  } catch (error) {
    if (!(error instanceof Missing)) throw error;
    for (const item of TOUR) {
      if (options.only && item.id !== options.only) continue;
      const row: Result = { id: item.id, name: item.name, status: 'check' in item ? 'missing' : 'cannot judge', measured: error.message };
      rows.push(row);
      await options.result?.(row);
    }
    return rows;
  }
  try {
    for (const item of TOUR) {
      if (options.only && item.id !== options.only) continue;
      signal.throwIfAborted();
      title = item.name + ' · ';
      visit.note(item.debug);
      const before = session.renderer.gpu.nonFiniteCount;
      let row: Result;
      let shot: Picture | undefined;
      visit.capture = options.save && 'check' in item ? p => { shot = p; } : undefined;
      try {
        const place = await visit.open(item.view, item.id);
        await visit.draw();
        if ('check' in item) {
          row = await item.check(readings(visit, place));
        } else row = await rendering(visit, item, place, options.save);
      } catch (e) {
        signal.throwIfAborted();
        row = { id: item.id, name: item.name, status: e instanceof Missing ? ('check' in item ? 'missing' : 'cannot judge') : 'fail',
          measured: e instanceof Error ? e.message : String(e) };
      }
      signal.throwIfAborted();
      row = checkedPixels(row, before, session.renderer.gpu.nonFiniteCount);
      if (options.save && shot) await options.save(item.id, item.debug, shot);
      rows.push(row);
      await options.result?.(row);
      if (options.only && options.review && row.status !== 'missing') await options.review();
    }
    return rows;
  } finally { visit.close(); }
}
