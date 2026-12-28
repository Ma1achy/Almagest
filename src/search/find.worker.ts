import { serveSearch, type ToSearch } from './service';

const here = typeof self === 'undefined' ? undefined : self as unknown as { postMessage(m: unknown, transfer?: Transferable[]): void; onmessage: ((e: { data: ToSearch }) => void) | null };
if (here && !('document' in here)) { const answer = serveSearch(m => {
  const p = m.page;
  here.postMessage(m, p ? [p.positions.buffer, p.values.buffer, p.rgba.buffer] : []);
}); here.onmessage = e => { answer(e.data).catch((x: unknown) => here.postMessage({ id: (e.data as { id?: number } | null)?.id ?? 0, hits: [], done: true, error: x instanceof Error ? x.message : String(x) })); }; }
