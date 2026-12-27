import { serveSearch, type ToSearch } from './service';

const here = globalThis as unknown as { WorkerGlobalScope?: unknown; postMessage(m: unknown, transfer?: Transferable[]): void; onmessage: ((e: { data: ToSearch }) => void) | null };
if (here.WorkerGlobalScope) { const answer = serveSearch(m => {
  const p = m.page;
  here.postMessage(m, p ? [p.positions.buffer, p.values.buffer, p.rgba.buffer] : []);
}); here.onmessage = e => { answer(e.data).catch((x: unknown) => here.postMessage({ id: (e.data as { id?: number } | null)?.id ?? 0, hits: [], done: true, error: x instanceof Error ? x.message : String(x) })); }; }
