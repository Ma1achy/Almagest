import type { RendererSession } from '../../session/renderer-session';
import type { Unavailable, Result, TourResult } from './proof';
import { PROOFS, Unverified } from './proof';
import { Missing } from './missing';
import { readings } from './proof-live';
import { bends, lensGrid } from './proof-lens';
import { checkedPixels } from './proof-counters';
import { RENDERING } from './proof-paths';
import { rendering, type Save } from './proof-render';
import { Visit } from './proof-session';
import type { Picture } from './picture-data';

const lenses = {
  id: 'lenses', name: 'Lenses of the universe', debug: 'Lenses and distant galaxies',
  view: { unavailable: 'The lens scenes use a staged hole, cluster masses and light from clusters.json, and galaxies placed by chance in the cluster shader.' },
} as const;
const split = PROOFS.findIndex(p => p.id === 'lens') + 1;
export const TOUR = [...PROOFS.slice(0, split), lenses, ...PROOFS.slice(split), ...RENDERING];
type Item = typeof TOUR[number];
function unavailable(item: Item): item is Extract<Item, { view: Unavailable }> {
  return typeof item.view === 'object';
}

interface Options {
  signal?: AbortSignal;
  only?: string;
  widthPx?: number;
  note?(text: string): void;
  result?(row: TourResult): void | Promise<void>;
  grid?(picture: Picture): void;
  review?(): Promise<void>;
  save?: Save;
}

export async function runTour(session: RendererSession, canvas: HTMLCanvasElement, options: Options = {}) {
  const rows: TourResult[] = [], signal = options.signal ?? new AbortController().signal;
  const widthPx = options.widthPx ?? 256;
  let visit: Visit | undefined, title = '';
  try {
    for (const item of TOUR) {
      if (options.only && item.id !== options.only) continue;
      signal.throwIfAborted();
      const { id, name, debug } = item;
      title = name + ' · ';
      options.note?.(title + debug);
      const pictures: Parameters<Save>[] = [];
      const save: Save | undefined = options.save && (async (...args) => { pictures.push(args); });
      const sources = new Set<string>();
      let row: Result, review = false;
      try {
        if (unavailable(item)) throw new Unverified(item.view.unavailable);
        if (item.id === 'lens') {
          sources.add('Debug grid on a far plane, traced through an isothermal sphere. Separate Schwarzschild ray.');
          const grid = lensGrid(widthPx);
          row = await item.check({ lens: async () => bends() });
          options.grid?.(grid);
          pictures.push([id, debug, grid]);
        } else {
          visit ??= new Visit(session, canvas, signal, widthPx, message => options.note?.(title + message));
          visit.begin(sources);
          const before = session.renderer.gpu.nonFiniteCount;
          let shot: Picture | undefined;
          visit.capture = save && 'check' in item ? p => { shot = p; } : undefined;
          const place = await visit.open(item.view, id);
          await visit.draw();
          row = 'check' in item ? await item.check(readings(visit, place)) : await rendering(visit, item, place, save);
          visit.verify();
          row = checkedPixels(row, before, session.renderer.gpu.nonFiniteCount);
          if (shot) pictures.push([id, debug, shot]);
          review = row.status !== 'missing' && row.status !== 'not in yet';
        }
      } catch (e) {
        signal.throwIfAborted();
        const measured = e instanceof Error ? e.message : String(e);
        if (e instanceof Unverified) sources.add(measured);
        row = { id, name, measured, status: e instanceof Unverified ? 'not in yet' :
          e instanceof Missing ? ('check' in item ? 'missing' : 'cannot judge') : 'fail' };
        pictures.length = 0;
      }
      signal.throwIfAborted();
      if (options.save && row.status !== 'not in yet') for (const picture of pictures) await options.save(...picture);
      const result = { ...row, sources: [...sources] };
      rows.push(result);
      await options.result?.(result);
      if (options.only && review) await options.review?.();
    }
    return rows;
  } finally { visit?.close(); }
}
